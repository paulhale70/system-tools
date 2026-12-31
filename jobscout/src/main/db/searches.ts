import type { Database } from 'better-sqlite3';
import { savedSearchSchema, type SavedSearch, type SearchQuery } from '@shared/schemas';
import type { SourceOutcome } from '@shared/types';

interface Row {
  id: number;
  name: string;
  query: string;
  createdAt: string;
  lastRunAt: string | null;
}
const SELECT = 'SELECT id, name, query, created_at AS createdAt, last_run_at AS lastRunAt FROM searches';
const toSearch = (r: Row): SavedSearch => savedSearchSchema.parse({ ...r, query: JSON.parse(r.query) });

export class SearchesRepo {
  constructor(private readonly db: Database) {}

  list(): SavedSearch[] {
    return (this.db.prepare(`${SELECT} ORDER BY name`).all() as Row[]).map(toSearch);
  }

  get(id: number): SavedSearch | null {
    const row = this.db.prepare(`${SELECT} WHERE id = ?`).get(id) as Row | undefined;
    return row ? toSearch(row) : null;
  }

  /** Saving under an existing name replaces that search's filters. */
  save(name: string, query: SearchQuery, now = new Date().toISOString()): SavedSearch {
    this.db
      .prepare(
        `INSERT INTO searches (name, query, created_at) VALUES (?, ?, ?)
         ON CONFLICT (name) DO UPDATE SET query = excluded.query`,
      )
      .run(name, JSON.stringify(query), now);
    return toSearch(this.db.prepare(`${SELECT} WHERE name = ?`).get(name) as Row);
  }

  delete(id: number): void {
    this.db.prepare('DELETE FROM searches WHERE id = ?').run(id);
  }

  recordRun(searchId: number | null, outcomes: SourceOutcome[], now = new Date().toISOString()): void {
    this.db.transaction(() => {
      if (searchId !== null)
        this.db.prepare('UPDATE searches SET last_run_at = ? WHERE id = ?').run(now, searchId);
      const insert = this.db.prepare(
        'INSERT INTO search_runs (search_id, source, at, found, added, error) VALUES (?, ?, ?, ?, ?, ?)',
      );
      for (const o of outcomes)
        if (o.error?.kind !== 'not_configured')
          insert.run(searchId, o.source, now, o.found, o.added, o.error?.message ?? null);
    })();
  }
}
