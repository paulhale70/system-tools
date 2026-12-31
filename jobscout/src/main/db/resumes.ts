import type { Database } from 'better-sqlite3';
import { resumeTermKeys, scoreJob } from '@shared/scoring';
import type { Resume } from '@shared/types';

type Row = Omit<Resume, 'isDefault'> & { isDefault: number };
const toResume = (r: Row): Resume => ({ ...r, isDefault: r.isDefault === 1 });
const COLUMNS = 'id, name, text, is_default AS isDefault';

/** Resumes and the scores computed from them. Resume text is read here and by the interface, and goes nowhere else. */
export class ResumesRepo {
  constructor(private readonly db: Database) {}

  list(): Resume[] {
    return (
      this.db.prepare(`SELECT ${COLUMNS} FROM resumes ORDER BY is_default DESC, name`).all() as Row[]
    ).map(toResume);
  }

  getDefault(): Resume | null {
    const row = this.db.prepare(`SELECT ${COLUMNS} FROM resumes WHERE is_default = 1`).get() as
      Row | undefined;
    return row ? toResume(row) : null;
  }

  /** The first resume becomes the default. Changing a resume discards its scores. */
  save(input: { id: number | null; name: string; text: string }): Resume {
    return this.db.transaction(() => {
      let id = input.id;
      if (id === null) {
        const isDefault = this.getDefault() ? 0 : 1;
        id = Number(
          this.db
            .prepare('INSERT INTO resumes (name, text, is_default) VALUES (?, ?, ?)')
            .run(input.name, input.text, isDefault).lastInsertRowid,
        );
      } else {
        const { changes } = this.db
          .prepare('UPDATE resumes SET name = ?, text = ? WHERE id = ?')
          .run(input.name, input.text, id);
        if (changes === 0) throw new Error('That resume no longer exists.');
        this.db.prepare('DELETE FROM scores WHERE resume_id = ?').run(id);
      }
      this.scoreMissing();
      return toResume(this.db.prepare(`SELECT ${COLUMNS} FROM resumes WHERE id = ?`).get(id) as Row);
    })();
  }

  setDefault(id: number): void {
    this.db.transaction(() => {
      if (!this.db.prepare('SELECT 1 FROM resumes WHERE id = ?').get(id))
        throw new Error('That resume no longer exists.');
      this.db.prepare('UPDATE resumes SET is_default = 0 WHERE is_default = 1').run();
      this.db.prepare('UPDATE resumes SET is_default = 1 WHERE id = ?').run(id);
      this.scoreMissing();
    })();
  }

  delete(id: number): void {
    this.db.transaction(() => {
      this.db.prepare('DELETE FROM resumes WHERE id = ?').run(id);
      if (!this.getDefault())
        this.db.prepare('UPDATE resumes SET is_default = 1 WHERE id = (SELECT min(id) FROM resumes)').run();
      this.scoreMissing();
    })();
  }

  /** Scores the given jobs again, for example after a merge brought a longer description. */
  rescore(jobIds: number[]): void {
    this.db.transaction(() => {
      const drop = this.db.prepare('DELETE FROM scores WHERE job_id = ?');
      for (const id of jobIds) drop.run(id);
      this.scoreMissing();
    })();
  }

  clearScores(): void {
    this.db.prepare('DELETE FROM scores').run();
  }

  /** Computes every score the default resume lacks. */
  scoreMissing(now = new Date().toISOString()): void {
    const resume = this.getDefault();
    if (!resume) return;
    const jobs = this.db
      .prepare(
        `SELECT id, title, description FROM jobs
         WHERE id NOT IN (SELECT job_id FROM scores WHERE resume_id = ?)`,
      )
      .all(resume.id) as { id: number; title: string; description: string }[];
    if (jobs.length === 0) return;
    const keys = resumeTermKeys(resume.text);
    const insert = this.db.prepare(
      `INSERT INTO scores (job_id, resume_id, score, matched_terms, missing_terms, computed_at) VALUES (?, ?, ?, ?, ?, ?)`,
    );
    this.db.transaction(() => {
      for (const job of jobs) {
        const r = scoreJob(job, keys);
        insert.run(job.id, resume.id, r.score, JSON.stringify(r.matched), JSON.stringify(r.missing), now);
      }
    })();
  }
}
