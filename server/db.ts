import fs from 'node:fs';
import path from 'node:path';
import { createSeedDatabase, type MedistockDatabase } from './seedData.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'medistock-db.json');

let cachedDb: MedistockDatabase | null = null;

export function getDb(): MedistockDatabase {
  if (cachedDb) return cachedDb;
  try {
    if (fs.existsSync(DB_PATH)) {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      cachedDb = JSON.parse(raw) as MedistockDatabase;
      return cachedDb;
    }
  } catch {
    // Fallback to clean seed if file is unreadable
  }
  cachedDb = createSeedDatabase();
  saveDb(cachedDb);
  return cachedDb;
}

export function saveDb(db: MedistockDatabase): void {
  cachedDb = db;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function resetDb(): MedistockDatabase {
  const fresh = createSeedDatabase();
  saveDb(fresh);
  return fresh;
}
