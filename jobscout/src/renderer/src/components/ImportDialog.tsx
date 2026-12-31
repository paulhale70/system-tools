import { useState } from 'react';
import type { ImportResult } from '@shared/api';
import type { ManualJob } from '@shared/schemas';
import { REMOTE_LABELS, REMOTE_TYPES, type RemoteType } from '@shared/types';
import { plural } from '../format';
import { api, ask, useStore } from '../store';
import { Dialog } from './Dialog';

const EMPTY: ManualJob = {
  title: '',
  company: '',
  location: '',
  remoteType: 'unknown',
  salaryMin: null,
  salaryMax: null,
  url: '',
  description: '',
};
const amount = (text: string) => (text === '' ? null : Math.max(0, Math.round(Number(text))));

export function ImportDialog({ onClose }: { onClose: () => void }) {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState('');
  const [csvResult, setCsvResult] = useState<ImportResult | null>(null);
  const { changed, say, select } = useStore();
  const update = (change: Partial<ManualJob>) => setForm((f) => ({ ...f, ...change }));

  const fail = (e: unknown) => setError(e instanceof Error ? e.message : 'Something went wrong.');

  const addOne = async () => {
    setError('');
    try {
      const result = await ask(api.jobs.importText(form));
      changed();
      select(result.id);
      say(result.added ? `Added ${form.title}.` : `You already had ${form.title}. Merged the two.`);
      onClose();
    } catch (e) {
      fail(e);
    }
  };

  const addFile = async (file: File) => {
    setError('');
    setCsvResult(null);
    try {
      setCsvResult(await ask(api.jobs.importCsv({ csv: await file.text() })));
      changed();
    } catch (e) {
      fail(e);
    }
  };

  return (
    <Dialog title="Add listings" onClose={onClose}>
      <p className="note">
        For sites without a public API, such as Indeed, Dice, ZipRecruiter and LinkedIn: copy the listing in
        your browser and paste it here.
      </p>
      {error && (
        <p className="lwarn" role="alert">
          {error}
        </p>
      )}
      <form
        className="importform"
        onSubmit={(e) => {
          e.preventDefault();
          void addOne();
        }}
      >
        <div className="field wide">
          <label htmlFor="im-desc">Listing text</label>
          <textarea
            id="im-desc"
            rows={7}
            value={form.description}
            onChange={(e) => {
              const description = e.target.value;
              const first =
                description
                  .split('\n')
                  .find((l) => l.trim())
                  ?.trim() ?? '';
              // Pasted listings usually start with the title.
              const guess = form.description === '' && form.title === '' && first.length <= 120;
              update(guess && description.includes('\n') ? { description, title: first } : { description });
            }}
          />
        </div>
        <Text label="Title" value={form.title} onChange={(title) => update({ title })} required />
        <Text label="Company" value={form.company} onChange={(company) => update({ company })} required />
        <Text label="Location" value={form.location} onChange={(location) => update({ location })} />
        <div className="field">
          <label htmlFor="im-remote">Workplace</label>
          <select
            id="im-remote"
            value={form.remoteType}
            onChange={(e) => update({ remoteType: e.target.value as RemoteType })}
          >
            {REMOTE_TYPES.map((r) => (
              <option key={r} value={r}>
                {r === 'unknown' ? 'Work it out from the text' : REMOTE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
        <Text
          label="Lowest yearly salary"
          type="number"
          value={form.salaryMin?.toString() ?? ''}
          onChange={(v) => update({ salaryMin: amount(v) })}
        />
        <Text
          label="Highest yearly salary"
          type="number"
          value={form.salaryMax?.toString() ?? ''}
          onChange={(v) => update({ salaryMax: amount(v) })}
        />
        <div className="wide">
          <Text label="Web address" value={form.url} onChange={(url) => update({ url })} />
        </div>
        <div className="bar wide">
          <button className="primary" type="submit">
            Add listing
          </button>
        </div>
      </form>

      <h3>Or load a CSV file</h3>
      <p className="note">
        The first row names the columns. Title and company are required; location, remote, salary_min,
        salary_max, posted_at, url and description are optional.
      </p>
      <input
        type="file"
        accept=".csv,text/csv"
        aria-label="CSV file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void addFile(file);
          e.target.value = '';
        }}
      />
      {csvResult && (
        <div role="status">
          <p>
            Added {plural(csvResult.added, 'listing')}.
            {csvResult.merged > 0 && ` ${csvResult.merged} matched listings you already had.`}
          </p>
          {csvResult.problems.length > 0 && (
            <ul className="lwarn problems">
              {csvResult.problems.slice(0, 20).map((p) => (
                <li key={p}>{p}</li>
              ))}
              {csvResult.problems.length > 20 && <li>And {csvResult.problems.length - 20} more.</li>}
            </ul>
          )}
        </div>
      )}
    </Dialog>
  );
}

interface TextProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'number';
  required?: boolean;
}
function Text({ label, value, onChange, type = 'text', required = false }: TextProps) {
  return (
    <div className="field">
      <label>
        <span>{label}</span>
        <input
          type={type}
          min={0}
          value={value}
          required={required}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
    </div>
  );
}
