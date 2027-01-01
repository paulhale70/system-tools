import { useEffect, useRef, useState } from 'react';
import { queryFromProfile, type SavedSearch, type SearchQuery, type SortKey } from '@shared/schemas';
import {
  LIVE_SOURCES,
  REMOTE_LABELS,
  REMOTE_TYPES,
  SOURCE_LABELS,
  STATUS_LABELS,
  type JobSummary,
  type SourceOutcome,
} from '@shared/types';
import { ImportDialog } from '../components/ImportDialog';
import { JobPanel } from '../components/JobPanel';
import { Score } from '../components/Score';
import { TagInput } from '../components/TagInput';
import { dateTime, day, plural, salary } from '../format';
import { api, ask, useStore } from '../store';
import { KEYWORD_INPUT } from '../useShortcuts';

export function Search() {
  const { filters, selectedId, select } = useStore();
  const [importing, setImporting] = useState(false);
  if (!filters) return null;
  return (
    <div className={selectedId === null ? 'search3' : 'search3 open'}>
      <Filters filters={filters} onImport={() => setImporting(true)} />
      <Results />
      {selectedId !== null && (
        <section className="detail" aria-label="Listing">
          <div className="closebar">
            <button className="small" onClick={() => select(null)}>
              Close
            </button>
          </div>
          <JobPanel key={selectedId} id={selectedId} />
        </section>
      )}
      {importing && <ImportDialog onClose={() => setImporting(false)} />}
    </div>
  );
}

const toggle = <T,>(list: T[], item: T, on: boolean) =>
  on ? [...list, item] : list.filter((x) => x !== item);

function Filters({ filters, onImport }: { filters: SearchQuery; onImport: () => void }) {
  const { setFilters, search, searching, settings } = useStore();
  return (
    <section className="filters" aria-label="Filters">
      <TagInput
        label="Keywords"
        inputId={KEYWORD_INPUT}
        values={filters.keywords}
        onChange={(keywords) => setFilters({ keywords })}
      />
      <TagInput
        label="Locations"
        values={filters.locations}
        onChange={(locations) => setFilters({ locations })}
        hint="Add “metro area” to include nearby cities, or use “Remote (US)”."
      />
      <fieldset>
        <legend>Workplace</legend>
        {REMOTE_TYPES.map((r) => (
          <label className="check" key={r}>
            <input
              type="checkbox"
              checked={filters.remoteTypes.includes(r)}
              onChange={(e) => setFilters({ remoteTypes: toggle(filters.remoteTypes, r, e.target.checked) })}
            />
            {REMOTE_LABELS[r]}
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor="posted">Posted</label>
        <select
          id="posted"
          value={filters.postedWithinDays ?? ''}
          onChange={(e) => setFilters({ postedWithinDays: e.target.value ? Number(e.target.value) : null })}
        >
          <option value="">Any time</option>
          <option value="1">Last 24 hours</option>
          <option value="3">Last 3 days</option>
          <option value="7">Last 7 days</option>
          <option value="14">Last 14 days</option>
          <option value="30">Last 30 days</option>
        </select>
      </div>
      <fieldset>
        <legend>Yearly salary</legend>
        <div className="pair">
          <Money
            label="At least"
            value={filters.salaryMin}
            onChange={(salaryMin) => setFilters({ salaryMin })}
          />
          <Money
            label="At most"
            value={filters.salaryMax}
            onChange={(salaryMax) => setFilters({ salaryMax })}
          />
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={filters.includeUnknownSalary}
            onChange={(e) => setFilters({ includeUnknownSalary: e.target.checked })}
          />
          Include listings that give none
        </label>
      </fieldset>
      <fieldset>
        <legend>Search online with</legend>
        {LIVE_SOURCES.map((s) => (
          <label className="check" key={s}>
            <input
              type="checkbox"
              checked={filters.sources.includes(s)}
              onChange={(e) => setFilters({ sources: toggle(filters.sources, s, e.target.checked) })}
            />
            {SOURCE_LABELS[s]}
          </label>
        ))}
      </fieldset>
      <div className="stack">
        <button
          className="primary"
          disabled={searching || filters.sources.length === 0}
          onClick={() => void search()}
        >
          {searching ? 'Searching…' : 'Search online'}
        </button>
        <button onClick={onImport}>Add listings by hand…</button>
        <button onClick={() => settings && setFilters(queryFromProfile(settings.profile))}>
          Reset to my profile
        </button>
      </div>
      <SavedSearches filters={filters} />
    </section>
  );
}

function Money({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  return (
    <label className="money">
      <span>{label}</span>
      <input
        type="number"
        min={0}
        max={10_000_000}
        step={5000}
        value={value ?? ''}
        onChange={(e) => {
          const n = Math.round(Number(e.target.value));
          onChange(e.target.value === '' || n < 0 ? null : Math.min(n, 10_000_000));
        }}
      />
    </label>
  );
}

function SavedSearches({ filters }: { filters: SearchQuery }) {
  const { version, attempt, runSaved, searching, say } = useStore();
  const [list, setList] = useState<SavedSearch[]>([]);
  const [name, setName] = useState('');
  const load = () => attempt(async () => setList(await ask(api.searches.list())));

  useEffect(() => {
    void attempt(async () => setList(await ask(api.searches.list())));
  }, [version, attempt]);

  const save = () =>
    attempt(async () => {
      await ask(api.searches.save({ name, query: filters }));
      say(`Saved the search ${name.trim()}.`);
      setName('');
      await load();
    });

  return (
    <div className="saved">
      <h3>Saved searches</h3>
      <form
        className="addrow"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input
          aria-label="Name for this search"
          placeholder="Name these filters"
          maxLength={120}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button className="small" type="submit" disabled={!name.trim()}>
          Save search
        </button>
      </form>
      <ul>
        {list.map((s) => (
          <li key={s.id}>
            <span>
              <b>{s.name}</b>
              <span className="note">
                {s.lastRunAt ? `Last run ${dateTime(s.lastRunAt)}` : 'Not run yet'}
              </span>
            </span>
            <label className="check">
              <input
                type="checkbox"
                checked={s.enabled}
                onChange={(e) => {
                  const enabled = e.target.checked;
                  setList(list.map((other) => (other.id === s.id ? { ...other, enabled } : other)));
                  // Reading the list again puts the box back if this failed.
                  void attempt(() => ask(api.searches.setEnabled({ id: s.id, enabled }))).then(load);
                }}
              />
              Include in the daily run<span className="sr">: {s.name}</span>
            </label>
            <span className="bar">
              <button
                className="small"
                disabled={searching}
                aria-label={`Run ${s.name}`}
                onClick={() => void runSaved(s.id, s.query)}
              >
                Run
              </button>
              <button
                className="small"
                aria-label={`Delete ${s.name}`}
                onClick={() => {
                  if (window.confirm(`Delete the saved search ${s.name}?`))
                    void attempt(async () => {
                      await ask(api.searches.delete({ id: s.id }));
                      await load();
                    });
                }}
              >
                Delete
              </button>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const COLUMNS: { key: string; label: string; sort?: SortKey }[] = [
  { key: 'score', label: 'Score', sort: 'score' },
  { key: 'title', label: 'Title' },
  { key: 'company', label: 'Company', sort: 'company' },
  { key: 'location', label: 'Location' },
  { key: 'salary', label: 'Salary', sort: 'salary' },
  { key: 'date', label: 'Posted', sort: 'date' },
  { key: 'status', label: 'Status' },
];

function Results() {
  const { page, sort, descending, setSort, selectedId, select, outcomes, searching } = useStore();
  const body = useRef<HTMLTableSectionElement>(null);

  // j and k move the selection; focus follows it so screen readers announce the listing.
  useEffect(() => {
    if (selectedId === null) return;
    const button = body.current?.querySelector<HTMLButtonElement>(`[data-job="${selectedId}"]`);
    if (
      button &&
      (document.activeElement === document.body || body.current?.contains(document.activeElement))
    )
      button.focus({ preventScroll: true });
    button?.closest('tr')?.scrollIntoView({ block: 'nearest' });
  }, [selectedId]);

  return (
    <section className="results" aria-label="Results">
      <Outcomes outcomes={outcomes} />
      <p className="count" role="status">
        {searching
          ? 'Searching online. Results appear here as soon as they arrive.'
          : page && (
              <>
                {plural(page.total, 'listing')}
                {page.total > page.jobs.length && `, showing the first ${page.jobs.length}`}
                {page.hidden > 0 && `, ${page.hidden} hidden by your must-have and exclude terms`}
              </>
            )}
      </p>
      {page?.jobs.length === 0 && !searching && (
        <div className="empty">
          <h2>Nothing matches these filters</h2>
          <p>
            Remove a filter, search online, or add a listing by hand. Settings has sample data to try the app
            with.
          </p>
        </div>
      )}
      {page && page.jobs.length > 0 && (
        <table>
          <thead>
            <tr>
              {COLUMNS.map((c) => (
                <th
                  key={c.key}
                  className={c.key}
                  aria-sort={
                    c.sort && c.sort === sort ? (descending ? 'descending' : 'ascending') : undefined
                  }
                >
                  {c.sort ? (
                    <button className="sort" onClick={() => setSort(c.sort as SortKey)}>
                      {c.label}
                      <span aria-hidden="true">{c.sort === sort ? (descending ? ' ↓' : ' ↑') : ''}</span>
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody ref={body}>
            {page.jobs.map((job) => (
              <Row key={job.id} job={job} selected={job.id === selectedId} onSelect={() => select(job.id)} />
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Row({ job, selected, onSelect }: { job: JobSummary; selected: boolean; onSelect: () => void }) {
  return (
    <tr className={selected ? 'sel' : ''} aria-current={selected || undefined} onClick={onSelect}>
      <td className="score">
        <Score value={job.score} />
      </td>
      <td className="title">
        <button className="rowlink" data-job={job.id}>
          {job.title}
        </button>
      </td>
      <td className="company">{job.company}</td>
      <td className="location">
        {job.location || 'Not stated'}
        {job.remoteType !== 'unknown' && !/remote/i.test(job.location) && (
          <span className="note">{REMOTE_LABELS[job.remoteType]}</span>
        )}
      </td>
      <td className="salary">{salary(job)}</td>
      <td className="date">{job.postedAt ? day(job.postedAt) : 'Not stated'}</td>
      <td className="status">
        <span className={`badge st-${job.status}`}>{STATUS_LABELS[job.status]}</span>
      </td>
    </tr>
  );
}

function Outcomes({ outcomes }: { outcomes: SourceOutcome[] }) {
  if (outcomes.length === 0) return null;
  const setView = useStore.getState().setView;
  return (
    <div role="status">
      <ul className="outcomes" aria-label="Source results">
        {outcomes.map((o) => (
          <li key={o.source} className={o.error ? 'lwarn' : ''}>
            <b>{SOURCE_LABELS[o.source]}:</b>{' '}
            {o.error ? o.error.message : `found ${plural(o.found, 'listing')}, ${o.added} new.`}
            {o.error && o.found > 0 && ` Kept the ${o.found} it found first.`}
            {(o.error?.kind === 'not_configured' || o.error?.kind === 'auth') && (
              <button className="link" onClick={() => setView('settings')}>
                Open Settings
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
