import { copyFileSync, existsSync } from 'node:fs';
import Database from 'better-sqlite3';
import { MIGRATIONS, migrate } from './migrations';

/** Opens the database, creating or upgrading it. An existing file is copied aside before an upgrade. */
export function openDatabase(file: string): Database.Database {
  const existed = file !== ':memory:' && existsSync(file);
  const db = new Database(file);
  try {
    db.pragma('foreign_keys = ON');
    const version = db.pragma('user_version', { simple: true }) as number;
    if (existed && version > 0 && version < MIGRATIONS.length) copyFileSync(file, `${file}.v${version}.bak`);
    migrate(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
