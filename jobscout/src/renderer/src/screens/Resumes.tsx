import { useState } from 'react';
import type { Resume } from '@shared/types';
import { api, ask, useStore } from '../store';

interface Draft {
  id: number | null;
  name: string;
  text: string;
}
const BLANK: Draft = { id: null, name: '', text: '' };

export function Resumes() {
  const { resumes, attempt, loadResumes, say } = useStore();
  const [draft, setDraft] = useState<Draft>(() => resumes.find((r) => r.isDefault) ?? BLANK);
  const original = resumes.find((r) => r.id === draft.id);
  const dirty = draft.name !== (original?.name ?? '') || draft.text !== (original?.text ?? '');

  const open = (next: Draft) => {
    if (dirty && !window.confirm('Discard your changes to this resume?')) return;
    setDraft({ id: next.id, name: next.name, text: next.text });
  };
  const save = () =>
    attempt(async () => {
      const saved = await ask(api.resumes.save({ id: draft.id, name: draft.name, text: draft.text }));
      setDraft(saved);
      await loadResumes();
      say(`Saved ${saved.name}.${saved.isDefault ? ' Scores are up to date.' : ''}`);
    });
  const makeDefault = (r: Resume) =>
    attempt(async () => {
      await ask(api.resumes.setDefault({ id: r.id }));
      await loadResumes();
      say(`Listings are now scored against ${r.name}.`);
    });
  const remove = (r: Resume) => {
    if (!window.confirm(`Delete ${r.name}? This cannot be undone.`)) return;
    void attempt(async () => {
      await ask(api.resumes.delete({ id: r.id }));
      if (draft.id === r.id) setDraft(BLANK);
      await loadResumes();
    });
  };

  return (
    <div className="two">
      <section aria-label="Your resumes">
        <h2>Your resumes</h2>
        <ul className="rlist">
          {resumes.map((r) => (
            <li key={r.id} className={r.id === draft.id ? 'sel' : ''}>
              <button
                className="rowlink"
                aria-current={r.id === draft.id || undefined}
                onClick={() => open(r)}
              >
                {r.name}
              </button>
              {r.isDefault && <span className="badge st-applied">Default</span>}
              <div className="bar">
                {!r.isDefault && (
                  <button
                    className="small"
                    aria-label={`Make ${r.name} the default`}
                    onClick={() => void makeDefault(r)}
                  >
                    Make default
                  </button>
                )}
                <button className="small" aria-label={`Delete ${r.name}`} onClick={() => remove(r)}>
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
        {resumes.length === 0 && <p className="note">Add your resume to score listings against it.</p>}
        <button onClick={() => open(BLANK)}>New resume</button>
        <p className="note">Your resume stays on this computer. Only the scoring code reads it.</p>
      </section>
      <section aria-label="Edit resume">
        <h2>{draft.id === null ? 'New resume' : 'Edit resume'}</h2>
        <div className="field">
          <label htmlFor="r-name">Name</label>
          <input
            id="r-name"
            maxLength={120}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
        </div>
        <div className="field">
          <label htmlFor="r-text">Resume as plain text</label>
          <textarea
            id="r-text"
            rows={20}
            value={draft.text}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
          />
        </div>
        <div className="bar">
          <button
            className="primary"
            disabled={!dirty || !draft.name.trim() || !draft.text.trim()}
            onClick={() => void save()}
          >
            Save resume
          </button>
          <label className="filebtn">
            Load a text file
            <input
              type="file"
              accept=".txt,.md,text/plain"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (file)
                  void attempt(async () => {
                    const text = await file.text();
                    if (text.includes('\u0000'))
                      throw new Error('That is not a plain text file. Save your resume as .txt first.');
                    setDraft((d) => ({ ...d, text, name: d.name || file.name.replace(/\.[^.]+$/, '') }));
                  });
              }}
            />
          </label>
        </div>
      </section>
    </div>
  );
}
