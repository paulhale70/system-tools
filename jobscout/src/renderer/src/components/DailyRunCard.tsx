import { useEffect, useState } from 'react';
import type { DailyRun, DailyStatus } from '@shared/types';
import { dateTime, plural } from '../format';
import { api, ask, useStore } from '../store';

const STATUS: Record<DailyRun['status'], { label: string; badge: string }> = {
  running: { label: 'Running', badge: 'badge' },
  ok: { label: 'Succeeded', badge: 'badge st-applied' },
  partial: { label: 'A source failed', badge: 'badge late' },
  failed: { label: 'Failed', badge: 'badge late' },
};
const STARTED_BY = { schedule: 'JobScout', command: 'Daily command', manual: 'Run now' };

const next = ({ blocked, time }: DailyStatus): string =>
  ({
    off: 'Automatic daily runs are turned off in Settings.',
    no_searches: 'To start daily runs, save a search on the Search screen and include it in the daily run.',
    no_keys: 'To start daily runs, add an API key in Settings.',
    ready: `Runs every day at ${new Date(`2000-01-01T${time}`).toLocaleTimeString(undefined, { timeStyle: 'short' })} while JobScout is open.`,
  })[blocked ?? 'ready'];

export function DailyRunCard() {
  const { version, attempt } = useStore();
  const [status, setStatus] = useState<DailyStatus | null>(null);
  const [starting, setStarting] = useState(false);
  useEffect(() => {
    void attempt(async () => setStatus(await ask(api.daily.status())));
  }, [version, attempt]);
  if (!status) return null;

  const last = status.runs[0];
  const running = starting || last?.status === 'running';
  const runNow = async () => {
    setStarting(true);
    // The result, good or bad, appears below through the jobs-changed event.
    await attempt(async () => ask(api.daily.run()));
    setStarting(false);
  };
  return (
    <section className="daily" aria-label="Daily run">
      <h2>Daily run</h2>
      <p className="note">{next(status)}</p>
      <div role="status">
        {last ? (
          <>
            <p>
              <span className={STATUS[last.status].badge}>{STATUS[last.status].label}</span>{' '}
              <b>{dateTime(last.startedAt)}</b>
              {last.endedAt &&
                `: found ${plural(last.found, 'listing')}, ${last.added} new, ${plural(last.duplicates, 'duplicate')}.`}
            </p>
            {last.file && <p className="path note">{last.file}</p>}
            {last.problems.map((p) => (
              <p key={p.message} className={p.kind === 'not_configured' ? 'note' : 'lwarn'}>
                {p.message}
              </p>
            ))}
          </>
        ) : (
          <p>No daily run yet.</p>
        )}
      </div>
      <div className="bar">
        <button disabled={running} onClick={() => void runNow()}>
          {running ? 'Running…' : 'Run now'}
        </button>
        <button
          className="link"
          title={status.folder}
          onClick={() => void attempt(async () => ask(api.daily.openFolder()))}
        >
          Open the export folder
        </button>
      </div>
      {status.runs.length > 1 && (
        <details>
          <summary>Recent daily runs</summary>
          <table>
            <thead>
              <tr>
                <th>Started</th>
                <th>Ended</th>
                <th>Started by</th>
                <th>Result</th>
                <th className="num">Found</th>
                <th className="num">New</th>
                <th className="num">Duplicates</th>
                <th>Problems</th>
              </tr>
            </thead>
            <tbody>
              {status.runs.map((r) => (
                <tr key={r.id}>
                  <td>{dateTime(r.startedAt)}</td>
                  <td>{r.endedAt ? dateTime(r.endedAt) : 'Not yet'}</td>
                  <td>{STARTED_BY[r.trigger]}</td>
                  <td>{STATUS[r.status].label}</td>
                  <td className="num">{r.found}</td>
                  <td className="num">{r.added}</td>
                  <td className="num">{r.duplicates}</td>
                  <td>{r.problems.map((p) => p.message).join(' ') || 'None'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}
