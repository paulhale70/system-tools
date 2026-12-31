import { useEffect, useState, type DragEvent } from 'react';
import { STATUSES, STATUS_LABELS, type JobSummary, type Status } from '@shared/types';
import { Dialog } from '../components/Dialog';
import { JobPanel } from '../components/JobPanel';
import { Score } from '../components/Score';
import { calendarDay, isOverdue } from '../format';
import { api, ask, useStore } from '../store';

const DRAG_TYPE = 'application/x-jobscout-job';

export function Tracker() {
  const { version, attempt, setStatus, selectedId, select, say } = useStore();
  const [board, setBoard] = useState<{ jobs: JobSummary[]; newTotal: number } | null>(null);
  const [over, setOver] = useState<Status | null>(null);

  useEffect(() => {
    let current = true;
    void attempt(async () => {
      const data = await ask(api.jobs.board());
      if (current) setBoard(data);
    });
    return () => {
      current = false;
    };
  }, [version, attempt]);

  if (!board) return null;
  const open = board.jobs.find((j) => j.id === selectedId);

  const move = async (job: JobSummary, status: Status) => {
    if (job.status === status) return;
    await setStatus(job.id, status);
    say(`Moved ${job.title} to ${STATUS_LABELS[status]}.`);
  };

  /** Browsers want both dragenter and dragover accepted; with only one, a quick drop can be refused. */
  const accept = (e: DragEvent, status: Status) => {
    if (!e.dataTransfer.types.includes(DRAG_TYPE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    setOver(status);
  };

  return (
    <>
      <p className="note">
        Drag a card to another column, or use the menu on the card. Select a title for notes and details.
      </p>
      <div className="board">
        {STATUSES.map((status) => {
          const jobs = board.jobs.filter((j) => j.status === status);
          const total = status === 'new' ? board.newTotal : jobs.length;
          return (
            <section
              key={status}
              className={over === status ? 'column over' : 'column'}
              aria-label={STATUS_LABELS[status]}
              onDragEnter={(e) => accept(e, status)}
              onDragOver={(e) => accept(e, status)}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setOver(null);
                const id = Number(e.dataTransfer.getData(DRAG_TYPE));
                const job = board.jobs.find((j) => j.id === id);
                if (job) void move(job, status);
              }}
            >
              <h2>
                {STATUS_LABELS[status]} <span className="count">{total}</span>
              </h2>
              {jobs.map((job) => (
                <Card
                  key={job.id}
                  job={job}
                  onOpen={() => select(job.id)}
                  onMove={(s) => void move(job, s)}
                />
              ))}
              {total > jobs.length && (
                <p className="note">
                  Best {jobs.length} of {total}. Search shows the rest.
                </p>
              )}
              {jobs.length === 0 && <p className="note">Nothing here.</p>}
            </section>
          );
        })}
      </div>
      {open && (
        <Dialog title="Listing" onClose={() => select(null)}>
          <JobPanel key={open.id} id={open.id} />
        </Dialog>
      )}
    </>
  );
}

function Card({ job, onOpen, onMove }: { job: JobSummary; onOpen: () => void; onMove: (s: Status) => void }) {
  const overdue = isOverdue(job);
  return (
    <article
      className={overdue ? 'card overdue' : 'card'}
      aria-label={job.title}
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData(DRAG_TYPE, String(job.id));
        e.dataTransfer.effectAllowed = 'move';
      }}
    >
      <div className="cardtop">
        <button className="rowlink" onClick={onOpen}>
          {job.title}
        </button>
        <Score value={job.score} />
      </div>
      <p className="meta">{job.company}</p>
      {job.nextActionDate && (
        <p className={overdue ? 'due late' : 'due'}>
          {overdue ? 'Overdue: ' : 'Next action: '}
          {calendarDay(job.nextActionDate)}
        </p>
      )}
      <select
        value={job.status}
        aria-label={`Move ${job.title} to`}
        onChange={(e) => onMove(e.target.value as Status)}
      >
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {STATUS_LABELS[s]}
          </option>
        ))}
      </select>
    </article>
  );
}
