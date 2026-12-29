import { z } from 'zod';
import dotenv from 'dotenv';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export function resolveMonorepoRoot(startDir: string = process.cwd()): string {
  const envRoot = process.env.PINPILOT_ROOT?.trim();
  if (envRoot && fs.existsSync(envRoot)) {
    return path.resolve(envRoot);
  }
  let current = path.resolve(startDir);
  for (let i = 0; i < 8; i++) {
    if (
      fs.existsSync(path.join(current, '.pinpilot-root')) ||
      fs.existsSync(path.join(current, 'pnpm-workspace.yaml')) ||
      fs.existsSync(path.join(current, 'turbo.json'))
    ) {
      return current;
    }
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return path.resolve(startDir);
}

export function resolveRootEnvPath(): string {
  return path.join(resolveMonorepoRoot(), '.env');
}

export function resolveUploadsDir(): string {
  const envUploads = process.env.UPLOADS_DIR?.trim();
  if (envUploads) {
    return path.resolve(envUploads);
  }
  return path.join(resolveMonorepoRoot(), 'apps', 'api', 'public', 'uploads');
}

export function loadRootEnv(override = false): string {
  const rootEnvPath = resolveRootEnvPath();
  if (fs.existsSync(rootEnvPath)) {
    dotenv.config({ path: rootEnvPath, override });
  } else {
    dotenv.config({ path: path.resolve(process.cwd(), '.env'), override });
  }
  return rootEnvPath;
}

// Load .env from monorepo root if available regardless of package cwd
loadRootEnv();

const envBoolean = z.union([z.boolean(), z.enum(['true', 'false'])])
  .transform(value => value === true || value === 'true');

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  WEB_PORT: z.coerce.number().default(3000),
  APP_URL: z.string().default('http://localhost:3000'),
  API_URL: z.string().default('http://localhost:4000'),

  DATABASE_URL: z.string().default('postgresql://pinpilot:pinpilot_secret_password@localhost:5432/pinpilot?schema=public'),
  REDIS_URL: z.string().default('redis://localhost:6379'),

  SESSION_SECRET: z.string().optional(),
  TOKEN_ENCRYPTION_KEY: z.string().optional(),

  PINTEREST_APP_ID: z.string().optional().default(''),
  PINTEREST_APP_SECRET: z.string().optional().default(''),
  PINTEREST_REDIRECT_URI: z.string().default('http://localhost:4000/api/v1/integrations/pinterest/callback'),

  OPENAI_API_KEY: z.string().optional().default(''),
  GEMINI_API_KEY: z.string().optional().default(''),
  GROQ_API_KEY: z.string().optional().default(''),
  OPENROUTER_API_KEY: z.string().optional().default(''),
  CEREBRAS_API_KEY: z.string().optional().default(''),
  DEFAULT_TEXT_PROVIDER: z.string().default('auto'),
  DEFAULT_IMAGE_PROVIDER: z.string().default('openai'),

  GOOGLE_CLIENT_ID: z.string().optional().default(''),
  GOOGLE_CLIENT_SECRET: z.string().optional().default(''),
  GOOGLE_REDIRECT_URI: z.string().default('http://localhost:4000/api/v1/integrations/google/callback'),

  ASSET_SYNC_ENABLED: envBoolean.default(false),
  R2_UPLOAD_ENABLED: envBoolean.default(false),
  R2_ACCOUNT_ID: z.string().optional().default(''),
  R2_ACCESS_KEY_ID: z.string().optional().default(''),
  R2_SECRET_ACCESS_KEY: z.string().optional().default(''),
  R2_BUCKET: z.string().default('pinpilot-assets'),
  R2_ENDPOINT: z.string().optional().default(''),
  R2_PUBLIC_URL: z.string().default('http://localhost:4000/uploads'),

  DRY_RUN_DEFAULT: envBoolean.default(true),
  ENABLE_AUTO_APPROVAL: envBoolean.default(false),
  MONTHLY_AI_BUDGET_USD: z.coerce.number().default(50.0),
});

export type EnvConfig = z.infer<typeof EnvSchema>;

export function getValidatedEnv(): EnvConfig {
  const result = EnvSchema.safeParse(process.env);
  if (!result.success) {
    const fields = result.error.issues.map(issue => issue.path.join('.'));
    throw new Error('Invalid environment settings: ' + fields.join(', '));
  }
  return result.data;
}

export const env = getValidatedEnv();

/**
 * Resolves a BullMQ/ioredis-compatible connection object from REDIS_URL or REDIS_HOST/REDIS_PORT.
 * Defaults host to 127.0.0.1 to prevent Windows IPv6 ::1 connection stalls against IPv4 Redis servers.
 */
export function getRedisConnectionOptions(): {
  host: string;
  port: number;
  password?: string;
  maxRetriesPerRequest: null;
} {
  const explicitHost = process.env.REDIS_HOST?.trim();
  const explicitPort = process.env.REDIS_PORT?.trim();
  const rawUrl = process.env.REDIS_URL?.trim();

  if (!explicitHost && rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      const parsedHost = parsed.hostname === 'localhost' ? '127.0.0.1' : parsed.hostname;
      return {
        host: parsedHost || '127.0.0.1',
        port: parsed.port ? parseInt(parsed.port, 10) : 6379,
        ...(parsed.password ? { password: decodeURIComponent(parsed.password) } : {}),
        maxRetriesPerRequest: null,
      };
    } catch {
      // Fall back to explicit host/port defaults below
    }
  }

  return {
    host: !explicitHost || explicitHost === 'localhost' ? '127.0.0.1' : explicitHost,
    port: parseInt(explicitPort || '6379', 10),
    ...(process.env.REDIS_PASSWORD ? { password: process.env.REDIS_PASSWORD } : {}),
    maxRetriesPerRequest: null,
  };
}

// Redis can survive a restart with an older value. An explicit local opt-in
// and the current saved setting must agree before a provider request.
export async function allowsLiveDelivery(): Promise<boolean> {
  if (usesRetiredSecrets(process.env.SESSION_SECRET, process.env.TOKEN_ENCRYPTION_KEY)) return false;
  if (process.env.PINTEREST_DRY_RUN !== 'false' || process.env.DRY_RUN_DEFAULT !== 'false') return false;
  try {
    const saved = dotenv.parse(await fs.promises.readFile(resolveRootEnvPath()));
    return !usesRetiredSecrets(saved.SESSION_SECRET, saved.TOKEN_ENCRYPTION_KEY) &&
      saved.DRY_RUN_DEFAULT === 'false' &&
      (saved.PINTEREST_DRY_RUN === undefined || saved.PINTEREST_DRY_RUN === 'false');
  } catch {
    return false;
  }
}

// Fingerprints of the previous public template. Never silently replace old
// encryption keys. Existing records must be migrated while the old key is available.
const retiredExamples = new Set(["49ad5b2e0ad7648ab89bef07a656096f1ea8ebdf6480892a39a0d8a931f6ef9a","a8ae6e6ee929abea3afcfc5258c8ccd6f85273e0d4626d26c7279f3250f77c8e"]);
export function usesRetiredSecrets(session?: string, token?: string) {
  return [session, token].some(k => k && retiredExamples.has(createHash('sha256').update(k).digest('hex')));
}

export function assertRuntimeSecrets() {
  const config = getValidatedEnv();
  if (config.NODE_ENV === 'test') return;
  const session = config.SESSION_SECRET;
  const token = config.TOKEN_ENCRYPTION_KEY;
  if (usesRetiredSecrets(session, token)) {
    if (config.NODE_ENV === 'production' || !['127.0.0.1', 'localhost', '::1'].includes(process.env.API_BIND_HOST || '127.0.0.1')) {
      throw new Error('Replace old example secrets through a verified offline migration before production or LAN use.');
    }
    console.warn('Local recovery only. Template secrets detected. Live publishing disabled.');
  }
  if (!session || session.length < 32 || !token || token.length < 32 || token === session ||
      (token.length === 64 && !/^[a-f0-9]{64}$/i.test(token)) ||
      [session, token].some(k => /change[-_ ]?me|replace[-_ ]?me|development|placeholder|^(.{1,8})\1+$/i.test(k))) {
    throw new Error('Configure separate private SESSION_SECRET and TOKEN_ENCRYPTION_KEY values. Preserve existing encryption keys for data recovery.');
  }
}

export function readPrivateSettings() {
  const file = resolveRootEnvPath();
  return fs.existsSync(file) ? dotenv.parse(fs.readFileSync(file)) : {};
}

// Serialize writes from the two settings controllers. Replace only after a complete write.
let saveQueue = Promise.resolve();
export function saveRootSettings(entries: Record<string, string>) {
  const save = saveQueue.then(async () => {
    const file = resolveRootEnvPath();
    const temp = file + '.' + process.pid + '.tmp';
    let body = await fs.promises.readFile(file, 'utf8').catch(err => {
      if (err.code === 'ENOENT') return '';
      throw err;
    });
    for (const [key, value] of Object.entries(entries)) {
      if (!/^[A-Z][A-Z0-9_]*$/.test(key) || /[\r\n\0]/.test(value)) throw new Error('Invalid setting');
      const line = key + '=' + (/[#\s]/.test(value) ? JSON.stringify(value) : value);
      if (dotenv.parse(line)[key] !== value) throw new Error('Invalid setting');
      const match = new RegExp('^[ \t]*(?:export[ \t]+)?' + key + '[ \t]*=.*$', 'gm');
      body = match.test(body) ? body.replace(match, () => line) : body + '\n' + line + '\n';
    }
    await fs.promises.writeFile(temp, body, { mode: 0o600, flag: 'wx' });
    try { await fs.promises.rename(temp, file); }
    finally { await fs.promises.unlink(temp).catch(() => {}); }
  });
  saveQueue = save.catch(() => {});
  return save;
}
