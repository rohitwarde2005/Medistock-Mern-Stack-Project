import { closeRepository, getRepo, initRepository } from '../repositories/index.js';
import type { IRepository } from '../repositories/types.js';

export async function connectDatabase(customRepo?: IRepository): Promise<IRepository> {
  return initRepository(customRepo);
}

export async function disconnectDatabase(): Promise<void> {
  await closeRepository();
}

export async function isDatabaseHealthy(): Promise<boolean> {
  try {
    return await getRepo().healthCheck();
  } catch {
    return false;
  }
}
