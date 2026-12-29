import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { PinStorage } from '../packages/config/src/pin-storage.js';

describe('Pin save drive', () => {
  let temp: string, config: string, original: string;
  const store = () => new PinStorage(config, original, letter => path.join(temp, letter));
  beforeEach(() => {
    temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-drive-'));
    config = path.join(temp, 'data', 'pin-storage.json');
    original = path.join(temp, 'uploads');
    for (const folder of [original, path.join(temp, 'D'), path.join(temp, 'E')]) fs.mkdirSync(folder);
    vi.stubEnv('MIN_FREE_DISK_MB', '1');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    if (path.dirname(temp) === path.resolve(os.tmpdir()) && path.basename(temp).startsWith('pin-drive-'))
      fs.rmSync(temp, { recursive: true, force: true });
  });

  it('persists across instances and keeps old, new, mobile and regenerated URLs readable', () => {
    expect(store().writeRoot()).toBe(original);
    const save = (root: string, name: string) => {
      const dir = path.join(root, 'creatives', 'batch-1');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, name + '.png'), name);
      return '/uploads/creatives/batch-1/' + name + '.png';
    };
    const old = save(original, 'old');
    store().select('D');
    const d = store().writeRoot();
    expect(d.startsWith(path.join(temp, 'D', 'PinPilot-Pins') + path.sep)).toBe(true);
    const pins = ['new', 'new-thumb', 'new-mobile'].map(name => save(d, name));
    store().select('E');
    const e = store().writeRoot();
    const regen = save(e, 'new-regen-345');
    store().select('default');
    expect(store().writeRoot()).toBe(original);
    expect(store().readRoot(old)).toBe(original);
    for (const pin of pins) expect(store().readRoot(pin)).toBe(d);
    expect(store().readRoot(regen)).toBe(e);
    store().select('D');
    expect(store().writeRoot()).toBe(d);
  });

  it('keeps the last selection on invalid, absent or full target', () => {
    store().select('D');
    const before = store().writeRoot();
    for (const value of ['F', 'd', 'D:', '../', 'D:/other', '//server/share', '']) {
      expect(() => store().select(value)).toThrow();
    }
    vi.stubEnv('MIN_FREE_DISK_MB', '10000000000');
    expect(() => store().select('E')).toThrow(/free space/);
    expect(store().writeRoot()).toBe(before);
  });

  it('stops writes on a disconnected drive and permits an explicit reset', () => {
    store().select('D');
    fs.renameSync(path.join(temp, 'D'), path.join(temp, 'removed'));
    expect(() => store().writeRoot()).toThrow();
    store().select('default');
    expect(store().writeRoot()).toBe(original);
  });

  it('rejects a wrong marker and excludes unrelated files and path traversal from lookup', () => {
    store().select('D');
    const d = store().writeRoot();
    fs.writeFileSync(path.join(d, 'private.png'), 'private');
    for (const key of ['private.png', 'creatives/../private.png', 'creatives/batch/.env', '.pinpilot']) {
      expect(store().readRoot('/uploads/' + key)).toBe(original);
    }
    fs.writeFileSync(path.join(d, '.pinpilot'), 'invalid');
    expect(() => store().writeRoot()).toThrow(/Wrong/);
  });
});
