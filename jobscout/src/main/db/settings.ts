import type { Database } from 'better-sqlite3';
import { DEFAULT_SETTINGS, settingsSchema, type Settings } from '@shared/schemas';

export class SettingsRepo {
  constructor(private readonly db: Database) {}

  private read(key: string): unknown {
    const value = this.db.prepare('SELECT value FROM settings WHERE key = ?').pluck().get(key) as
      string | undefined;
    return value === undefined ? undefined : JSON.parse(value);
  }

  private write(key: string, value: unknown): void {
    this.db
      .prepare(
        'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value',
      )
      .run(key, JSON.stringify(value));
  }

  /** Settings added in later versions fall back to their default. */
  get(): Settings {
    const stored = this.read('settings');
    const parsed = settingsSchema.safeParse({ ...DEFAULT_SETTINGS, ...(stored as object | undefined) });
    return parsed.success ? parsed.data : DEFAULT_SETTINGS;
  }

  save(settings: Settings): Settings {
    this.write('settings', settings);
    return settings;
  }

  /** True once per scoring version, after which stored scores are out of date. */
  scoringVersionChanged(version: number): boolean {
    if (this.read('scoringVersion') === version) return false;
    this.write('scoringVersion', version);
    return true;
  }
}
