import { z } from 'zod';
import dotenv from 'dotenv';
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

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  WEB_PORT: z.coerce.number().default(3000),
  APP_URL: z.string().default('http://localhost:3000'),
  API_URL: z.string().default('http://localhost:4000'),

  DATABASE_URL: z.string().default('postgresql://pinpilot:pinpilot_secret_password@localhost:5432/pinpilot?schema=public'),
  REDIS_URL: z.string().default('redis://localhost:6379'),

  SESSION_SECRET: z.string().default('dev_session_secret_change_in_production_min_32_chars'),
  TOKEN_ENCRYPTION_KEY: z.string().default('0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'),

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

  R2_ACCOUNT_ID: z.string().optional().default(''),
  R2_ACCESS_KEY_ID: z.string().optional().default(''),
  R2_SECRET_ACCESS_KEY: z.string().optional().default(''),
  R2_BUCKET: z.string().default('pinpilot-assets'),
  R2_ENDPOINT: z.string().optional().default(''),
  R2_PUBLIC_URL: z.string().default('http://localhost:4000/uploads'),

  DRY_RUN_DEFAULT: z.coerce.boolean().default(true),
  ENABLE_AUTO_APPROVAL: z.coerce.boolean().default(false),
  MONTHLY_AI_BUDGET_USD: z.coerce.number().default(50.0),
});

export type EnvConfig = z.infer<typeof EnvSchema>;

export function getValidatedEnv(): EnvConfig {
  const result = EnvSchema.safeParse(process.env);
  if (!result.success) {
    console.error('Environment validation error:', result.error.format());
    return EnvSchema.parse({});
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
