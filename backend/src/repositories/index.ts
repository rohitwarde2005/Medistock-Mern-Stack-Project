import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { MongoRepository } from './mongoStore.js';
import type { IRepository } from './types.js';

let activeRepo: IRepository | null = null;

export async function initRepository(customRepo?: IRepository): Promise<IRepository> {
  if (customRepo) {
    await customRepo.init();
    activeRepo = customRepo;
    return activeRepo;
  }

  if (!env.mongoUri) {
    throw new Error('MONGODB_URI environment variable is required to connect to MongoDB Atlas.');
  }

  const mongo = new MongoRepository(env.mongoUri);
  await mongo.init();
  activeRepo = mongo;
  logger.info('database_connected', { driver: 'mongodb' });
  return activeRepo;
}

export function getRepo(): IRepository {
  if (!activeRepo) {
    throw new Error('Repository not initialized. Call initRepository() first.');
  }
  return activeRepo;
}

export async function closeRepository(): Promise<void> {
  if (activeRepo) {
    await activeRepo.close();
    activeRepo = null;
  }
}
