import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { JsonRepository } from './jsonStore.js';
import { MongoRepository } from './mongoStore.js';
import type { IRepository } from './types.js';

let activeRepo: IRepository | null = null;

export async function initRepository(customRepo?: IRepository): Promise<IRepository> {
  if (customRepo) {
    await customRepo.init();
    activeRepo = customRepo;
    return activeRepo;
  }

  if (env.mongoUri) {
    try {
      const mongo = new MongoRepository(env.mongoUri);
      await mongo.init();
      activeRepo = mongo;
      logger.info('database_connected', { driver: 'mongodb' });
      return activeRepo;
    } catch (err) {
      logger.warn('mongodb_connection_failed_falling_back_to_json', {
        error: err instanceof Error ? err.message : 'unknown',
      });
    }
  }

  const json = new JsonRepository(env.jsonDbPath);
  await json.init();
  activeRepo = json;
  logger.info('database_connected', { driver: 'json', path: env.jsonDbPath });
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
