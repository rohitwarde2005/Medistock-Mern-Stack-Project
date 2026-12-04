import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config();

export interface EnvConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  mongoUri: string | null;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  corsOrigins: string[];
  jsonDbPath: string;
  enableBackgroundJobs: boolean;
  logLevel: string;
}

const rawNodeEnv = process.env.NODE_ENV;
const nodeEnv: EnvConfig['nodeEnv'] =
  rawNodeEnv === 'production' || rawNodeEnv === 'test' ? rawNodeEnv : 'development';

const jwtSecretFromEnv = (process.env.JWT_SECRET || '').trim();
let resolvedJwtSecret = jwtSecretFromEnv;

if (!resolvedJwtSecret || (nodeEnv === 'production' && resolvedJwtSecret.length < 16)) {
  if (nodeEnv === 'production') {
    console.warn(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: 'warn',
        message:
          'JWT_SECRET missing or shorter than 16 chars in production; generated ephemeral secret for this process. Set JWT_SECRET in your environment for persistent sessions across restarts.',
      })
    );
    resolvedJwtSecret = crypto.randomBytes(32).toString('hex');
  } else {
    resolvedJwtSecret = jwtSecretFromEnv || 'medistock-dev-only-jwt-secret-change-me';
  }
}

const defaultJsonPath = path.resolve(process.cwd(), '../data/medistock-db.json');

export const env: EnvConfig = {
  nodeEnv,
  port: Number(process.env.PORT || 5000),
  mongoUri: (process.env.MONGODB_URI || '').trim() || null,
  jwtSecret: resolvedJwtSecret,
  jwtExpiresInSeconds: Math.max(300, Number(process.env.JWT_EXPIRES_IN_SECONDS || 43200)),
  corsOrigins: (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:3000')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  jsonDbPath: process.env.JSON_DB_PATH
    ? path.resolve(process.cwd(), process.env.JSON_DB_PATH)
    : defaultJsonPath,
  enableBackgroundJobs:
    process.env.ENABLE_BACKGROUND_JOBS !== undefined
      ? process.env.ENABLE_BACKGROUND_JOBS === 'true'
      : nodeEnv !== 'test',
  logLevel: (process.env.LOG_LEVEL || 'info').toLowerCase(),
};
