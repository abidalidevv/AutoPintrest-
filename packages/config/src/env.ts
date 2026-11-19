import { z } from 'zod';
import dotenv from 'dotenv';
import path from 'path';

// Load .env from root if available
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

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
  DEFAULT_TEXT_PROVIDER: z.string().default('gemini'),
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
