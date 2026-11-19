import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ChartColumn, Crown, Gauge, Scale, Sigma, Table2 } from 'lucide-react';
import { adminAPI } from '../../services/api';
import { matchesDivision } from '../../utils/divisionPresets';
import {
  Card,
  CardHeader,
  EmptyState,
  ErrorState,
  PageHeader,
  Segmented,
  SkeletonList,
  StatTile,
  Toolbar,
} from '../ui';
import { useAdmin, useLiveEvents } from './AdminContext';
import { useChartTokens } from './useChartTokens';
import './admin.css';

const BAR_SIZE = 18;

function ChartTooltip({ active, payload, formatter }) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return <div className="adm-chart-tooltip">{formatter(row)}</div>;
}

function ViewToggle({ value, onChange, label }) {
  return (
    <Segmented
      size="sm"
      label={label}
      value={value}
      onChange={onChange}
      items={[
        { id: 'chart', label: 'Chart', icon: ChartColumn, hideLabel: true },
        { id: 'table', label: 'Table', icon: Table2, hideLabel: true },
      ]}
    />
  );
}

function SimpleTable({ caption, columns, rows }) {
  return (
    <div className="adm-simple-table-wrap">
      <table className="adm-simple-table">
        <caption className="ui-sr-only">{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} scope="col" className={c.align === 'right' ? 'is-right' : undefined}>{c.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {columns.map((c) => (
                <td key={c.key} className={c.align === 'right' ? 'is-right adm-num' : undefined}>{c.render(row)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AnalyticsDashboard() {
  const { divisions } = useAdmin();
  const tokens = useChartTokens();

  const [data, setData] = useState({ scores: [], judges: [], criteria: [], rounds: [], contestants: [] });
  const [leaderboard, setLeaderboard] = useState([]);
  const [status, setStatus] = useState('loading');
  const [division, setDivision] = useState('All');
  const [views, setViews] = useState({ leaders: 'chart', criteria: 'chart', judges: 'chart' });

  const load = useCallback(async () => {
    try {
      const [scores, judges, criteria, rounds, contestants] = await Promise.all([
        adminAPI.getAllScores(),
        adminAPI.getJudges(),
        adminAPI.getCriteria(),
        adminAPI.getRounds(),
        adminAPI.getContestants(),
      ]);
      setData({
        scores: scores.data || [],
        judges: judges.data || [],
        criteria: criteria.data || [],
        rounds: rounds.data || [],
        contestants: contestants.data || [],
      });
      setStatus('ready');
    } catch (error) {
      console.error('Error loading analytics:', error);
      setStatus((current) => (current === 'ready' ? current : 'error'));
    }
  }, []);

  const loadLeaderboard = useCallback(async (category) => {
    try {
      const response = await adminAPI.getTotalScores(category);
      setLeaderboard(response.data?.scores || []);
    } catch (error) {
      console.error('Error loading leaderboard:', error);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    loadLeaderboard(division);
  }, [division, loadLeaderboard]);

  useEffect(() => {
    setDivision('All');
  }, [divisions]);

  useLiveEvents((type) => {
    if (type === 'scores_updated') {
      load();
      loadLeaderboard(division);
    }
  });

  const analysis = useMemo(() => {
    const contestantIds = new Set(
      data.contestants.filter((c) => matchesDivision(c.category, division, divisions)).map((c) => c.id),
    );
    const criteriaById = Object.fromEntries(data.criteria.map((c) => [c.id, c]));
    const roundsById = Object.fromEntries(data.rounds.map((r) => [r.id, r]));
    const scores = data.scores.filter((s) => contestantIds.has(s.contestant_id) && criteriaById[s.criteria_id]);
    const pct = (s) => (Number(s.score) / (Number(criteriaById[s.criteria_id].max_score) || 1)) * 100;
    const mean = scores.length ? scores.reduce((sum, s) => sum + pct(s), 0) / scores.length : 0;

    const criteriaRows = data.criteria
      .map((c) => {
        const list = scores.filter((s) => s.criteria_id === c.id);
        return {
          id: c.id,
          name: c.name,
          round: roundsById[c.round_id]?.name || 'No round',
          order: roundsById[c.round_id]?.order ?? 999,
          avg: list.length ? list.reduce((sum, s) => sum + pct(s), 0) / list.length : null,
          count: list.length,
        };
      })
      .filter((row) => row.count > 0)
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
      .map((row) => ({ ...row, label: row.name.length > 22 ? `${row.name.slice(0, 21)}…` : row.name, value: Math.round(row.avg * 10) / 10 }));

    const judgeRows = data.judges
      .map((j) => {
        const list = scores.filter((s) => s.judge_id === j.id);
        const avg = list.length ? list.reduce((sum, s) => sum + pct(s), 0) / list.length : null;
        return {
          id: j.id,
          name: j.name,
          label: j.name.length > 18 ? `${j.name.slice(0, 17)}…` : j.name,
          avg,
          count: list.length,
          deviation: avg === null ? null : Math.round((avg - mean) * 10) / 10,
        };
      })
      .filter((row) => row.count > 0)
      .sort((a, b) => b.deviation - a.deviation);

    const activeJudges = judgeRows.length;
    const maxDeviation = Math.max(0, ...judgeRows.map((row) => Math.abs(row.deviation)));
    const spread = Math.max(4, Math.ceil(maxDeviation / 4) * 4);
    const ticks = [-spread, -spread / 2, 0, spread / 2, spread];
    return { scores, mean, criteriaRows, judgeRows, activeJudges, spread, ticks };
  }, [data, division, divisions]);

  const leaders = useMemo(
    () =>
      leaderboard.slice(0, 10).map((c) => ({
        id: c.contestant_id,
        name: c.contestant_name,
        number: c.pageant_number,
        label: `#${c.pageant_number} ${(c.contestant_name || '').split(' ')[0]}`,
        value: Math.round((c.weighted_score || 0) * 100) / 100,
      })),
    [leaderboard],
  );

  const setView = (key) => (value) => setViews((current) => ({ ...current, [key]: value }));

  const axisProps = {
    stroke: tokens.axis,
    tick: { fill: tokens.text3, fontSize: 12 },
    tickLine: false,
  };

  if (status === 'loading') {
    return (
      <div className="adm-section">
        <PageHeader title="Analytics" description="How the scoring is distributing across contestants, criteria and judges." />
        <SkeletonList rows={4} height={120} />
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="adm-section">
        <PageHeader title="Analytics" />
        <ErrorState onRetry={() => { setStatus('loading'); load(); }} />
      </div>
    );
  }

  const hasScores = analysis.scores.length > 0;
  const leader = leaders[0];

  return (
    <div className="adm-section">
      <PageHeader
        title="Analytics"
        description="How the scoring is distributing across contestants, criteria and judges. Scores are compared as a percentage of each criterion’s maximum."
      />

      {divisions.length > 1 && (
        <Toolbar>
          <Segmented
            label="Division"
            value={division}
            onChange={setDivision}
            items={[{ id: 'All', label: 'All divisions' }, ...divisions.map((d) => ({ id: d.name, label: d.name, swatch: d.color }))]}
          />
        </Toolbar>
      )}

      <div className="adm-kpis">
        <StatTile label="Scores submitted" icon={Sigma} value={analysis.scores.length.toLocaleString()} hint={`${data.criteria.length} criteria across ${data.rounds.length} rounds`} />
        <StatTile label="Judges scoring" icon={Scale} value={`${analysis.activeJudges} / ${data.judges.length}`} hint="Submitted at least one score" />
        <StatTile label="Panel average" icon={Gauge} value={hasScores ? `${analysis.mean.toFixed(1)}%` : '—'} hint="Of the maximum points" />
        <StatTile
          label="Current leader"
          icon={Crown}
          tone={leader ? 'accent' : 'neutral'}
          value={leader ? `#${leader.number}` : '—'}
          hint={leader ? `${leader.name} · ${leader.value.toFixed(2)}` : 'No totals yet'}
        />
      </div>

      {!hasScores && leaders.length === 0 ? (
        <EmptyState
          icon={ChartColumn}
          title="No scores yet"
          description="Charts appear here as soon as judges start submitting scores."
        />
      ) : (
        <div className="adm-analytics-grid">
          <Card className="adm-analytics-grid__wide" aria-labelledby="leaders-title">
            <CardHeader
              id="leaders-title"
              title="Top 10 overall"
              description="Weighted total across all rounds."
              actions={<ViewToggle label="Top 10 view" value={views.leaders} onChange={setView('leaders')} />}
            />
            {leaders.length === 0 ? (
              <p className="adm-muted">No totals yet.</p>
            ) : views.leaders === 'table' ? (
              <SimpleTable
                caption="Top 10 overall"
                rows={leaders}
                columns={[
                  { key: 'rank', header: 'Rank', render: (r) => leaders.indexOf(r) + 1 },
                  { key: 'name', header: 'Contestant', render: (r) => `#${r.number} ${r.name}` },
                  { key: 'value', header: 'Weighted total', align: 'right', render: (r) => r.value.toFixed(2) },
                ]}
              />
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(200, leaders.length * 34 + 30)}>
                <BarChart data={leaders} layout="vertical" margin={{ left: 4, right: 56, top: 4, bottom: 4 }} barCategoryGap={8}>
                  <CartesianGrid horizontal={false} stroke={tokens.grid} />
                  <XAxis type="number" {...axisProps} axisLine={false} />
                  <YAxis type="category" dataKey="label" width={110} {...axisProps} axisLine={{ stroke: tokens.axis }} />
                  <Tooltip
                    cursor={{ fill: tokens.grid, opacity: 0.5 }}
                    content={<ChartTooltip formatter={(r) => (<><strong>#{r.number} {r.name}</strong><span>Weighted total {r.value.toFixed(2)}</span></>)} />}
                  />
                  <Bar dataKey="value" fill={tokens.series1} barSize={BAR_SIZE} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                    <LabelList dataKey="value" position="right" fill={tokens.text2} fontSize={12} formatter={(v) => Number(v).toFixed(2)} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </Card>

          <Card aria-labelledby="criteria-chart-title">
            <CardHeader
              id="criteria-chart-title"
              title="Average by criterion"
              description="Average score as a percentage of the criterion’s maximum."
              actions={<ViewToggle label="Criteria view" value={views.criteria} onChange={setView('criteria')} />}
            />
            {analysis.criteriaRows.length === 0 ? (
              <p className="adm-muted">No criterion has scores yet.</p>
            ) : views.criteria === 'table' ? (
              <SimpleTable
                caption="Average by criterion"
                rows={analysis.criteriaRows}
                columns={[
                  { key: 'name', header: 'Criterion', render: (r) => r.name },
                  { key: 'round', header: 'Round', render: (r) => r.round },
                  { key: 'value', header: 'Average', align: 'right', render: (r) => `${r.value}%` },
                  { key: 'count', header: 'Scores', align: 'right', render: (r) => r.count },
                ]}
              />
            ) : (
              <ResponsiveContainer width="100%" height={Math.max(180, analysis.criteriaRows.length * 32 + 30)}>
                <BarChart data={analysis.criteriaRows} layout="vertical" margin={{ left: 4, right: 48, top: 4, bottom: 4 }} barCategoryGap={8}>
                  <CartesianGrid horizontal={false} stroke={tokens.grid} />
                  <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} unit="%" {...axisProps} axisLine={false} />
                  <YAxis type="category" dataKey="label" width={140} {...axisProps} axisLine={{ stroke: tokens.axis }} />
                  <Tooltip
                    cursor={{ fill: tokens.grid, opacity: 0.5 }}
                    content={<ChartTooltip formatter={(r) => (<><strong>{r.name}</strong><span>{r.round}</span><span>Average {r.value}% · {r.count} scores</span></>)} />}
                  />
                  <Bar dataKey="value" fill={tokens.series1} barSize={BAR_SIZE} radius={[0, 4, 4, 0]} isAnimationActive={false}>
                    <LabelList dataKey="value" position="right" fill={tokens.text2} fontSize={12} formatter={(v) => `${v}%`} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </Card>

          <Card aria-labelledby="judge-chart-title">
            <CardHeader
              id="judge-chart-title"
              title="Judge tendency"
              description={`Each judge’s average against the panel average (${analysis.mean.toFixed(1)}%), in percentage points.`}
              actions={<ViewToggle label="Judge tendency view" value={views.judges} onChange={setView('judges')} />}
            />
            {analysis.judgeRows.length === 0 ? (
              <p className="adm-muted">No judge has scored yet.</p>
            ) : views.judges === 'table' ? (
              <SimpleTable
                caption="Judge tendency"
                rows={analysis.judgeRows}
                columns={[
                  { key: 'name', header: 'Judge', render: (r) => r.name },
                  { key: 'avg', header: 'Average', align: 'right', render: (r) => `${r.avg.toFixed(1)}%` },
                  { key: 'deviation', header: 'vs panel', align: 'right', render: (r) => `${r.deviation > 0 ? '+' : ''}${r.deviation}` },
                  { key: 'count', header: 'Scores', align: 'right', render: (r) => r.count },
                ]}
              />
            ) : (
              <>
                <ul className="adm-legend adm-legend--inline">
                  <li><span className="ui-swatch" style={{ '--swatch': tokens.series1 }} aria-hidden="true" />Above average (lenient)</li>
                  <li><span className="ui-swatch" style={{ '--swatch': tokens.series8 }} aria-hidden="true" />Below average (strict)</li>
                </ul>
                <ResponsiveContainer width="100%" height={Math.max(160, analysis.judgeRows.length * 34 + 30)}>
                  <BarChart data={analysis.judgeRows} layout="vertical" margin={{ left: 4, right: 48, top: 4, bottom: 4 }} barCategoryGap={8}>
                    <CartesianGrid horizontal={false} stroke={tokens.grid} />
                    <XAxis type="number" {...axisProps} axisLine={false} domain={[-analysis.spread, analysis.spread]} ticks={analysis.ticks} />
                    <YAxis type="category" dataKey="label" width={120} {...axisProps} axisLine={false} />
                    <ReferenceLine x={0} stroke={tokens.axis} />
                    <Tooltip
                      cursor={{ fill: tokens.grid, opacity: 0.5 }}
                      content={
                        <ChartTooltip
                          formatter={(r) => (
                            <>
                              <strong>{r.name}</strong>
                              <span>{r.deviation > 0 ? '+' : ''}{r.deviation} pts vs panel</span>
                              <span>Average {r.avg.toFixed(1)}% · {r.count} scores</span>
                            </>
                          )}
                        />
                      }
                    />
                    <Bar dataKey="deviation" barSize={BAR_SIZE} isAnimationActive={false}>
                      {analysis.judgeRows.map((row) => (
                        <Cell key={row.id} fill={row.deviation >= 0 ? tokens.series1 : tokens.series8} radius={row.deviation >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}

export default AnalyticsDashboard;
