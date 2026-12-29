import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { resolveMonorepoRoot, resolveUploadsDir } from './env.js';

const drive = z.string().regex(/^[C-Z]$/);
const manifest = z.object({
  active: z.union([drive, z.literal('default')]),
  locations: z.array(z.object({ drive, id: z.string().uuid() })).max(24),
});
type State = z.infer<typeof manifest>;
type Location = State['locations'][number];

function windowsVolume(letter: string) {
  if (process.platform !== 'win32') throw Error('Drive selection requires Windows.');
  return drive.parse(letter) + ':\\';
}

function freeBytes(dir: string) {
  const stats = fs.statfsSync(dir);
  return stats.bavail * stats.bsize;
}

function checkWritable(dir: string) {
  const probe = path.join(dir, '.write-' + randomUUID());
  const fd = fs.openSync(probe, 'wx', 0o600);
  try { fs.writeSync(fd, 'ok'); }
  finally { fs.closeSync(fd); fs.unlinkSync(probe); }
  const reserve = Number(process.env.MIN_FREE_DISK_MB ?? 50);
  if (freeBytes(dir) < Math.max(1, Number.isFinite(reserve) ? reserve : 50) * 1024 ** 2)
    throw Error('Not enough free space.');
}

// A drive letter is the only input from Settings. Never serve a user-supplied directory.
export class PinStorage {
  constructor(
    private readonly config = path.join(resolveMonorepoRoot(), 'data', 'pin-storage.json'),
    private readonly original = resolveUploadsDir(),
    private readonly volume = windowsVolume,
  ) {}

  private read(): State {
    try {
      return manifest.parse(JSON.parse(fs.readFileSync(this.config, 'utf8')));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return { active: 'default', locations: [] };
      throw Error('Pin storage configuration is unreadable.');
    }
  }

  private root(loc: Location) {
    return path.join(this.volume(loc.drive), 'PinPilot-Pins', loc.id);
  }

  private verified(loc: Location) {
    const root = this.root(loc);
    for (const dir of [path.dirname(root), root, path.join(root, 'creatives')]) {
      if (!fs.lstatSync(dir).isDirectory()) throw Error('Pin storage is missing or linked.');
    }
    if (fs.readFileSync(path.join(root, '.pinpilot'), 'utf8') !== loc.id)
      throw Error('Wrong Pin storage volume.');
    return root;
  }

  // Read once per job. A missing active disk must never redirect a batch onto C.
  writeRoot() {
    const state = this.read();
    if (state.active === 'default') return this.original;
    const loc = state.locations.find(l => l.drive === state.active);
    if (!loc) throw Error('Unknown Pin storage drive.');
    return this.verified(loc);
  }

  select(value: string) {
    const state = this.read();
    if (value === 'default') {
      fs.mkdirSync(this.original, { recursive: true });
      checkWritable(this.original);
    } else {
      const letter = drive.parse(value);
      let loc = state.locations.find(l => l.drive === letter);
      if (!loc) {
        loc = { drive: letter, id: randomUUID() };
        const root = this.root(loc);
        const parent = path.dirname(root);
        if (!fs.existsSync(parent)) fs.mkdirSync(parent);
        if (!fs.lstatSync(parent).isDirectory()) throw Error('Invalid media directory.');
        fs.mkdirSync(root);
        fs.mkdirSync(path.join(root, 'creatives'));
        fs.writeFileSync(path.join(root, '.pinpilot'), loc.id, { flag: 'wx' });
        state.locations.push(loc);
      }
      checkWritable(this.verified(loc));
    }
    state.active = value;
    fs.mkdirSync(path.dirname(this.config), { recursive: true });
    const tmp = this.config + '.' + randomUUID();
    fs.writeFileSync(tmp, JSON.stringify(state), { flag: 'wx', mode: 0o600 });
    try { fs.renameSync(tmp, this.config); }
    finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
  }

  async status() {
    const state = this.read();
    const options: { drive: string; folder: string; free: number | null }[] = [];
    let available: number | null = null;
    try { available = freeBytes(this.original); } catch { /* May not exist on first start */ }
    options.push({ drive: 'default', folder: this.original, free: available });
    const letters = process.platform === 'win32' ? 'CDEFGHIJKLMNOPQRSTUVWXYZ'.split('') : [];
    const entries = await Promise.all(letters.map(async letter => {
      const loc = state.locations.find(l => l.drive === letter);
      const folder = loc ? this.root(loc) : path.join(this.volume(letter), 'PinPilot-Pins');
      try {
        const stats = await fs.promises.statfs(loc ? this.verified(loc) : this.volume(letter));
        return { drive: letter, folder, free: stats.bavail * stats.bsize };
      } catch { return loc ? { drive: letter, folder, free: null } : null; }
    }));
    for (const entry of entries) if (entry) options.push(entry);
    return { active: state.active, options };
  }

  // Look up only an individual generated PNG. Never expose another volume as a static server.
  readRoot(source: string) {
    const key = /^\/uploads\/creatives\/([a-zA-Z0-9_-]+)\/([a-zA-Z0-9_-]+\.png)$/.exec(source);
    if (!key || fs.existsSync(path.join(this.original, source.slice(9)))) return this.original;
    for (const loc of this.read().locations) {
      try {
        const root = this.verified(loc);
        const batch = path.join(root, 'creatives', key[1]);
        if (fs.lstatSync(batch).isDirectory() && fs.lstatSync(path.join(batch, key[2])).isFile()) return root;
      } catch { /* A previously selected drive may be offline. */ }
    }
    return this.original;
  }
}

export function resolvePinReadRoot(source: string, original = resolveUploadsDir()) {
  return new PinStorage(undefined, original).readRoot(source);
}
