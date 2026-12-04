import dotenv from 'dotenv';

dotenv.config();

export interface EnvConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  mongoUri: string;
  jwtSecret: string;
  jwtExpiresInSeconds: number;
  corsOrigins: string[];
  enableBackgroundJobs: boolean;
  logLevel: string;
}

const rawNodeEnv = process.env.NODE_ENV;
const nodeEnv: EnvConfig['nodeEnv'] =
  rawNodeEnv === 'production' || rawNodeEnv === 'test' ? rawNodeEnv : 'development';

const jwtSecretFromEnv = (process.env.JWT_SECRET || '').trim();
if (nodeEnv !== 'test' && (!jwtSecretFromEnv || jwtSecretFromEnv.length < 16)) {
  throw new Error('JWT_SECRET environment variable (min 16 chars) is required.');
}

const mongoUriFromEnv = (process.env.MONGODB_URI || '').trim();
if (nodeEnv !== 'test' && !mongoUriFromEnv) {
  throw new Error('MONGODB_URI environment variable is required to connect to MongoDB Atlas.');
}

export const env: EnvConfig = {
  nodeEnv,
  port: Number(process.env.PORT || 5000),
  mongoUri: mongoUriFromEnv,
  jwtSecret: jwtSecretFromEnv || 'medistock-test-only-jwt-secret-key',
  jwtExpiresInSeconds: Math.max(300, Number(process.env.JWT_EXPIRES_IN_SECONDS || 43200)),
  corsOrigins: (
    process.env.CORS_ORIGIN ||
    'https://medistock-mern-stack.vercel.app,http://localhost:5173,http://localhost:3000'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  enableBackgroundJobs:
    process.env.ENABLE_BACKGROUND_JOBS !== undefined
      ? process.env.ENABLE_BACKGROUND_JOBS === 'true'
      : nodeEnv !== 'test',
  logLevel: (process.env.LOG_LEVEL || 'info').toLowerCase(),
};
