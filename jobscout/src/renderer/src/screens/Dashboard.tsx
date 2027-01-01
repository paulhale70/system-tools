import { useEffect, useState, type ReactNode } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { CountRow, DashboardData } from '@shared/types';
import { DailyRunCard } from '../components/DailyRunCard';
import { dateTime } from '../format';
import { api, ask, useStore } from '../store';

const TICK = { fill: 'var(--muted)', fontSize: 12.5 };
const TOOLTIP = {
  contentStyle: {
    background: 'var(--card)',
    border: '1px solid var(--line)',
    borderRadius: 8,
    color: 'var(--ink)',
  },
  itemStyle: { color: 'var(--ink)' },
  cursor: { fill: 'var(--card2)' },
};

export function Dashboard() {
  const { version, attempt } = useStore();
  const [data, setData] = useState<DashboardData | null>(null);
  useEffect(() => {
    void attempt(async () => setData(await ask(api.dashboard.get())));
  }, [version, attempt]);
  if (!data) return null;
  return (
    <>
      <div className="strip">
        <Stat label="Total jobs" value={data.totalJobs} />
        <Stat label="New this week" value={data.newThisWeek} />
        <Stat label="Applied this week" value={data.appliedThisWeek} />
        <Stat label="Interviewing now" value={data.interviewing} />
      </div>
      <p className="note">Weeks start on Monday.</p>
      <DailyRunCard />
      <div className="charts">
        <ChartCard
          title="Applications by week"
          sub="Last 12 weeks"
          rows={data.applicationsByWeek}
          unit="Applications"
        >
          <Columns rows={data.applicationsByWeek} unit="Applications" />
        </ChartCard>
        <ChartCard
          title="Pipeline funnel"
          sub="Listings that reached each stage"
          rows={data.funnel}
          unit="Listings"
        >
          <Bars rows={data.funnel} unit="Listings" />
        </ChartCard>
        <ChartCard
          title="Top matched keywords"
          sub="Skills and title words your default resume shares with the most listings"
          rows={data.topKeywords}
          unit="Listings"
        >
          <Bars rows={data.topKeywords} unit="Listings" />
        </ChartCard>
        <ChartCard
          title="Listings by source"
          sub="A listing found by two sources counts for both"
          rows={data.sources}
          unit="Listings"
        >
          <Bars rows={data.sources} unit="Listings" />
        </ChartCard>
      </div>
      <section>
        <h2>Recent online searches</h2>
        {data.recentRuns.length === 0 ? (
          <p className="note">None yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>When</th>
                <th>Search</th>
                <th>Source</th>
                <th className="num">Found</th>
                <th className="num">New</th>
                <th>Problem</th>
              </tr>
            </thead>
            <tbody>
              {data.recentRuns.map((r, i) => (
                <tr key={i}>
                  <td>{dateTime(r.at)}</td>
                  <td>{r.name}</td>
                  <td>{r.source}</td>
                  <td className="num">{r.found}</td>
                  <td className="num">{r.added}</td>
                  <td>{r.error ?? 'None'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}

const Stat = ({ label, value }: { label: string; value: number }) => (
  <div className="stat">
    <b>{value.toLocaleString()}</b>
    <span>{label}</span>
  </div>
);

interface CardProps {
  title: string;
  sub: string;
  rows: CountRow[];
  unit: string;
  children: ReactNode;
}
function ChartCard({ title, sub, rows, unit, children }: CardProps) {
  const empty = rows.every((r) => r.count === 0);
  return (
    <section className="chart" aria-label={title}>
      <h2>{title}</h2>
      <p className="note">{sub}</p>
      {empty ? <p className="blank">Nothing to show yet.</p> : <div aria-hidden="true">{children}</div>}
      {!empty && (
        <details>
          <summary>Show as a table</summary>
          <table>
            <thead>
              <tr>
                <th>{title}</th>
                <th className="num">{unit}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.label}>
                  <td>{r.label}</td>
                  <td className="num">{r.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </details>
      )}
    </section>
  );
}

/** Counts are whole numbers, so the axis must not offer halves. */
const Columns = ({ rows, unit }: { rows: CountRow[]; unit: string }) => (
  <ResponsiveContainer width="100%" height={220}>
    <BarChart data={rows} margin={{ top: 8, right: 4, bottom: 0, left: -28 }} accessibilityLayer={false}>
      <CartesianGrid vertical={false} stroke="var(--line)" />
      <XAxis
        dataKey="label"
        tick={TICK}
        tickLine={false}
        axisLine={{ stroke: 'var(--line)' }}
        minTickGap={12}
      />
      <YAxis allowDecimals={false} tick={TICK} tickLine={false} axisLine={false} />
      <Tooltip {...TOOLTIP} labelFormatter={(label) => `Week of ${label}`} />
      <Bar
        dataKey="count"
        name={unit}
        fill="var(--accent)"
        maxBarSize={24}
        radius={[4, 4, 0, 0]}
        isAnimationActive={false}
      />
    </BarChart>
  </ResponsiveContainer>
);

const Bars = ({ rows, unit }: { rows: CountRow[]; unit: string }) => (
  <ResponsiveContainer width="100%" height={rows.length * 32 + 12}>
    <BarChart
      data={rows}
      layout="vertical"
      margin={{ top: 4, right: 36, bottom: 4, left: 0 }}
      accessibilityLayer={false}
    >
      <XAxis type="number" hide allowDecimals={false} />
      <YAxis
        type="category"
        dataKey="label"
        width={130}
        tick={{ ...TICK, fill: 'var(--ink)' }}
        tickLine={false}
        axisLine={{ stroke: 'var(--line)' }}
        interval={0}
      />
      <Tooltip {...TOOLTIP} />
      <Bar
        dataKey="count"
        name={unit}
        fill="var(--accent)"
        maxBarSize={18}
        radius={[0, 4, 4, 0]}
        isAnimationActive={false}
      >
        <LabelList dataKey="count" position="right" fill="var(--ink)" fontSize={12.5} />
      </Bar>
    </BarChart>
  </ResponsiveContainer>
);
