import { useEffect, useRef, useState } from 'react';
import type { ScoredTerm, TermKind } from '@shared/scoring';
import {
  REMOTE_LABELS,
  SOURCE_LABELS,
  STATUSES,
  STATUS_LABELS,
  type JobDetail,
  type Status,
} from '@shared/types';
import { dateTime, day, isOverdue, salary } from '../format';
import { api, ask, useStore } from '../store';
import { Score } from './Score';

const KIND_LABELS: Record<TermKind, string> = {
  title: 'Title words, 3 points each',
  skill: 'Skills, 2 points each',
  word: 'Other words, ¼ point each',
};

/** One listing: actions, how its score came about, the description, and the user's notes. */
export function JobPanel({ id }: { id: number }) {
  const { version, noteRequest, advance, setStatus, attempt, changed } = useStore();
  const [job, setJob] = useState<JobDetail | null>(null);
  const [note, setNote] = useState('');
  const noteBox = useRef<HTMLTextAreaElement>(null);
  const seenRequest = useRef(noteRequest);

  useEffect(() => {
    let current = true;
    void attempt(async () => {
      const detail = await ask(api.jobs.get({ id }));
      if (current) setJob(detail);
    });
    return () => {
      current = false;
    };
  }, [id, version, attempt]);

  useEffect(() => {
    if (noteRequest === seenRequest.current) return;
    seenRequest.current = noteRequest;
    noteBox.current?.focus();
  }, [noteRequest]);

  if (!job || job.id !== id) return <p className="note">Loading…</p>;

  const act = (action: () => Promise<unknown>) =>
    attempt(async () => {
      await action();
      changed();
    });
  const addNote = async () => {
    if (note.trim() && (await act(() => ask(api.jobs.addNote({ id, body: note }))))) setNote('');
  };
  const overdue = isOverdue(job);

  return (
    <article className="job" aria-label={job.title}>
      <div className="jobhead">
        <h2>{job.title}</h2>
        <Score value={job.score} />
      </div>
      <p className="meta">
        <b>{job.company}</b>
        <br />
        {job.location || 'Location not stated'} · {REMOTE_LABELS[job.remoteType]} · {salary(job)}
        <br />
        {job.postedAt ? `Posted ${day(job.postedAt)}` : `First seen ${day(job.firstSeenAt)}`} · From{' '}
        {job.sources.map((s) => SOURCE_LABELS[s]).join(' and ')}
      </p>

      <div className="bar">
        <button className="primary" disabled={job.status !== 'new'} onClick={() => void advance('saved')}>
          {job.status === 'new' ? 'Save' : 'Saved'}
        </button>
        <button disabled={!['new', 'saved'].includes(job.status)} onClick={() => void advance('applied')}>
          Mark applied
        </button>
        <button disabled={!job.url} onClick={() => void attempt(() => ask(api.jobs.openUrl({ id })))}>
          Open listing
        </button>
      </div>
      <div className="bar">
        <label className="inline">
          Status
          <select value={job.status} onChange={(e) => void setStatus(id, e.target.value as Status)}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="inline">
          Next action
          <input
            type="date"
            value={job.nextActionDate ?? ''}
            onChange={(e) => {
              const date = e.target.value || null;
              void act(() => ask(api.jobs.setNextAction({ id, date })));
            }}
          />
        </label>
        {overdue && <span className="badge late">Overdue</span>}
      </div>

      {job.niceToHave.length > 0 && (
        <p className="meta">
          <b>Nice to have:</b>{' '}
          {job.niceToHave.some((t) => t.found)
            ? job.niceToHave
                .filter((t) => t.found)
                .map((t) => t.term)
                .join(', ')
            : 'none mentioned'}
        </p>
      )}

      <Breakdown job={job} />

      <h3>Description</h3>
      <div className="desc">{job.description || 'No description.'}</div>

      <h3>Notes</h3>
      <div className="field">
        <label htmlFor={`note-${id}`}>Add a note</label>
        <textarea
          id={`note-${id}`}
          ref={noteBox}
          rows={3}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <div className="bar">
          <button className="small" disabled={!note.trim()} onClick={() => void addNote()}>
            Add note
          </button>
        </div>
      </div>
      <ul className="notes">
        {job.notes.map((n) => (
          <li key={n.id}>
            <p>{n.body}</p>
            <span className="note">{dateTime(n.createdAt)}</span>{' '}
            <button
              className="link"
              aria-label={`Delete note from ${dateTime(n.createdAt)}`}
              onClick={() => {
                if (window.confirm('Delete this note?'))
                  void act(() => ask(api.jobs.deleteNote({ noteId: n.id })));
              }}
            >
              Delete
            </button>
          </li>
        ))}
      </ul>

      <details>
        <summary>Status history</summary>
        <ul className="history">
          {job.history.map((h, i) => (
            <li key={i}>
              {STATUS_LABELS[h.status]} <span className="note">{dateTime(h.at)}</span>
            </li>
          ))}
        </ul>
      </details>
    </article>
  );
}

const points = (terms: ScoredTerm[]) => terms.reduce((sum, t) => sum + t.weight, 0);

function Breakdown({ job }: { job: JobDetail }) {
  if (job.score === null)
    return <p className="lwarn">Add a resume on the Resumes screen to see how well this listing matches.</p>;
  const matched = points(job.matched);
  const total = matched + points(job.missing);
  return (
    <section className="breakdown" aria-label="Score breakdown">
      <h3>Why {job.score}?</h3>
      <p className="note">
        Your resume covers {matched} of this listing&apos;s {total} points. {matched} ÷ {total} = {job.score}
        %.
      </p>
      <Terms title="In your resume" terms={job.matched} />
      <Terms title="Missing from your resume" terms={job.missing} missing />
    </section>
  );
}

function Terms({ title, terms, missing = false }: { title: string; terms: ScoredTerm[]; missing?: boolean }) {
  const row = (kind: TermKind) => {
    const list = terms.filter((t) => t.kind === kind);
    if (list.length === 0) return null;
    return (
      <div key={kind}>
        <span className="note">{KIND_LABELS[kind]}</span>
        <ul className={missing ? 'terms missing' : 'terms'}>
          {list.map((t) => (
            <li key={t.term}>{t.term}</li>
          ))}
        </ul>
      </div>
    );
  };
  const words = terms.filter((t) => t.kind === 'word').length;
  return (
    <div className="termset" role="group" aria-label={title}>
      <h4>
        {title} <span className="note">{points(terms)} points</span>
      </h4>
      {terms.length === 0 && <p className="note">None.</p>}
      {row('title')}
      {row('skill')}
      {words > 0 && (
        <details>
          <summary>Other words ({words})</summary>
          {row('word')}
        </details>
      )}
    </div>
  );
}
