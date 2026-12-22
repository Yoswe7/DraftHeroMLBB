import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getHeroDisplay } from '../../data/heroes.js';
import { HeroBadge } from '../../components/HeroBadge.jsx';

function PickTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg border border-border-subtle bg-surface-raised px-3 py-2 text-xs shadow-lg shadow-black/50">
      <div className="font-semibold text-slate-100">{row.name}</div>
      <div className="mt-0.5 text-muted tabular-nums">
        {row.games} {row.games === 1 ? 'game' : 'games'} · {row.wins}W / {row.games - row.wins}L
      </div>
    </div>
  );
}

function WinRateTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-lg border border-border-subtle bg-surface-raised px-3 py-2 text-xs shadow-lg shadow-black/50">
      <div className="font-semibold text-slate-100">{row.name}</div>
      <div className="mt-0.5 text-muted tabular-nums">
        <span className="font-semibold text-slate-100">{row.winRatePct}%</span> WR ({row.wins}/
        {row.games})
      </div>
    </div>
  );
}

function BanList({ title, items, emptyText }) {
  return (
    <section className="rounded-xl border border-border-subtle bg-surface p-4">
      <h3 className="text-sm font-bold text-slate-100">{title}</h3>
      {items.length === 0 ? (
        <p className="mt-2 text-xs text-muted">{emptyText}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {items.slice(0, 6).map((item) => {
            const hero = getHeroDisplay(item.heroId);
            return (
              <li
                key={item.heroId}
                className="flex items-center justify-between gap-2 rounded-lg border border-border-subtle bg-surface-raised/60 px-2.5 py-2"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <HeroBadge heroId={item.heroId} size="sm" />
                  <span className="truncate text-sm font-medium text-slate-100">{hero.name}</span>
                </div>
                <span className="shrink-0 text-xs font-semibold text-slate-200 tabular-nums">
                  {item.count} {item.count === 1 ? 'ban' : 'bans'}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function AnalyticsTab({ team, summary }) {
  const topPickedData = useMemo(
    () =>
      summary.topHeroes.slice(0, 8).map((row) => ({
        heroId: row.heroId,
        name: getHeroDisplay(row.heroId).name,
        games: row.games,
        wins: row.wins,
      })),
    [summary.topHeroes],
  );

  const winRateData = useMemo(
    () =>
      summary.topHeroes
        .filter((row) => row.games >= 1 && row.winRate != null)
        .sort((a, b) => b.winRate - a.winRate || b.games - a.games)
        .slice(0, 8)
        .map((row) => ({
          heroId: row.heroId,
          name: getHeroDisplay(row.heroId).name,
          games: row.games,
          wins: row.wins,
          winRatePct: Math.round(row.winRate * 100),
        })),
    [summary.topHeroes],
  );

  const matchWinRate =
    summary.matchCount > 0 ? `${Math.round((summary.wins / summary.matchCount) * 100)}%` : '—';
  const totalHeroGames = summary.topHeroes.reduce((sum, row) => sum + row.games, 0);

  if (totalHeroGames === 0 && summary.matchCount === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border-subtle bg-surface p-8 text-center">
        <p className="text-sm font-semibold text-slate-100">No analytics data yet</p>
        <p className="mt-1 text-xs text-muted">
          Add manual hero stats on the Roster tab or log matches on the Matches tab to unlock charts
          for {team.name}.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border-subtle bg-surface p-3.5">
          <div className="text-xs font-medium text-muted">Logged Matches</div>
          <div className="mt-1 text-2xl font-bold text-slate-50 tabular-nums">
            {summary.matchCount}
          </div>
        </div>
        <div className="rounded-xl border border-border-subtle bg-surface p-3.5">
          <div className="text-xs font-medium text-muted">Match Record</div>
          <div className="mt-1 text-2xl font-bold tabular-nums">
            <span className="text-win">{summary.wins}W</span>
            <span className="mx-1 text-muted/60">-</span>
            <span className="text-loss">{summary.losses}L</span>
          </div>
        </div>
        <div className="rounded-xl border border-border-subtle bg-surface p-3.5">
          <div className="text-xs font-medium text-muted">Match Win Rate</div>
          <div className="mt-1 text-2xl font-bold text-accent tabular-nums">{matchWinRate}</div>
        </div>
        <div className="rounded-xl border border-border-subtle bg-surface p-3.5">
          <div className="text-xs font-medium text-muted">Tracked Hero Games</div>
          <div className="mt-1 text-2xl font-bold text-slate-50 tabular-nums">{totalHeroGames}</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-border-subtle bg-surface p-4">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-100">Top Picked Heroes</h3>
            <p className="text-xs text-muted">Combined manual baseline + match log games</p>
          </div>
          {topPickedData.length === 0 ? (
            <p className="py-12 text-center text-xs text-muted">No hero games recorded yet.</p>
          ) : (
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={topPickedData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                >
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    axisLine={{ stroke: '#24324d' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={96}
                    tick={{ fill: '#e2e8f0', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                    content={<PickTooltip />}
                  />
                  <Bar dataKey="games" radius={[0, 4, 4, 0]} maxBarSize={24} fill="#22d3ee" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>

        <section className="rounded-xl border border-border-subtle bg-surface p-4">
          <div className="mb-3">
            <h3 className="text-sm font-bold text-slate-100">Hero Win Rate</h3>
            <p className="text-xs text-muted">Heroes with ≥ 1 tracked game (hover for W/G)</p>
          </div>
          {winRateData.length === 0 ? (
            <p className="py-12 text-center text-xs text-muted">No hero games recorded yet.</p>
          ) : (
            <div className="h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                <BarChart
                  data={winRateData}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
                >
                  <XAxis
                    type="number"
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    tick={{ fill: '#94a3b8', fontSize: 11 }}
                    axisLine={{ stroke: '#24324d' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={96}
                    tick={{ fill: '#e2e8f0', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                    content={<WinRateTooltip />}
                  />
                  <Bar dataKey="winRatePct" radius={[0, 4, 4, 0]} maxBarSize={24}>
                    {winRateData.map((row) => (
                      <Cell
                        key={row.heroId}
                        fill={
                          row.winRatePct >= 60
                            ? '#34d399'
                            : row.winRatePct < 45
                              ? '#f87171'
                              : '#fbbf24'
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <BanList
          title={`Most Banned Against ${team.name}`}
          items={summary.topOpponentBans}
          emptyText="No opponent bans logged yet."
        />
        <BanList
          title={`Most Banned By ${team.name}`}
          items={summary.topScoutedBans}
          emptyText="No bans by this team logged yet."
        />
      </div>
    </div>
  );
}

export default AnalyticsTab;
