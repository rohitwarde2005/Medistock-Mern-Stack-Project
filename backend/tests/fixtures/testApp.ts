import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { JsonRepository } from '../../src/repositories/jsonStore.js';
import { resetLoginThrottle } from '../../src/services/authService.js';

export async function createTestHarness() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'medistock-test-'));
  const dbPath = path.join(tmpDir, 'db.json');
  const repo = new JsonRepository(dbPath);
  await connectDatabase(repo);
  resetLoginThrottle();
  const app = createApp();

  return {
    app,
    repo,
    async reset() {
      resetLoginThrottle();
      await repo.resetForTests();
    },
    async cleanup() {
      await disconnectDatabase();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    },
  };
}
