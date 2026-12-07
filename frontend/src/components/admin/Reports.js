import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from 'recharts';
import {
  ClipboardList,
  FileDown,
  FileSpreadsheet,
  FileText,
  Layers,
  Medal,
  Printer,
  Scale,
  Scissors,
  TableProperties,
  Trophy,
} from 'lucide-react';
import { adminAPI } from '../../services/api';
import { getCategoryBadge } from '../../utils/divisionPresets';
import { PrintUnavailableError, dateStamp, errorMessage, printBlob, saveBlob } from '../../utils/download';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  DataTable,
  Dialog,
  DivisionBadge,
  EmptyState,
  ErrorState,
  Field,
  IconButton,
  PageHeader,
  Segmented,
  Select,
  SkeletonList,
  Toolbar,
  ToolbarSpacer,
  cx,
  useToast,
} from '../ui';
import { useAdmin } from './AdminContext';
import { formatNumber } from './status';
import { useChartTokens } from './useChartTokens';
import './admin.css';

const REPORTS = [
  { id: 'total', label: 'Leaderboard', description: 'Overall ranking across all rounds', icon: Trophy },
  { id: 'round', label: 'By round', description: 'Ranking within each round', icon: Layers },
  { id: 'cut', label: 'By cut', description: 'Who advances at each cut', icon: Scissors },
  { id: 'judge', label: 'By judge', description: 'Points each judge awarded', icon: Scale },
  { id: 'criteria', label: 'By criterion', description: 'Totals per scoring criterion', icon: ClipboardList },
  { id: 'scoresheets', label: 'Score sheets', description: 'Printable blank and filled sheets', icon: TableProperties },
];

const PDF_DOWNLOADERS = {
  total: (f) => adminAPI.downloadTotalScoresPDF(f.division),
  round: (f) => adminAPI.downloadRoundScoresPDF(f.round, f.division),
  judge: (f) => adminAPI.downloadJudgeScoresPDF(f.judge, f.division),
  criteria: (f) => adminAPI.downloadCriteriaScoresPDF(f.criteria, f.division),
  cut: (f) => adminAPI.downloadCutScoresPDF(f.cut, f.division),
};

const AGREEMENT = {
  high: { label: 'High agreement', tone: 'success' },
  split: { label: 'Split', tone: 'warning' },
  polarized: { label: 'Polarized', tone: 'danger' },
  single: { label: 'Single judge', tone: 'neutral' },
  none: { label: 'No scores', tone: 'neutral' },
};

// Rankings come from the server, which applies the tie-break rules: contestants still tied share
// a rank and are marked is_tied, and tie_break says how a tie was settled (or that it wasn't).
function withPositions(rows) {
  return rows.map((row) => ({ ...row, position: row.rank || 0, tied: Boolean(row.is_tied) }));
}

function Reports() {
  const { divisions } = useAdmin();
  const toast = useToast();
  const tokens = useChartTokens();

  const [meta, setMeta] = useState({ judges: [], criteria: [], rounds: [], cuts: [], scores: [] });
  const [metaStatus, setMetaStatus] = useState('loading');
  const [type, setType] = useState('total');
  const [filters, setFilters] = useState({ division: 'All', round: '', judge: '', criteria: '', cut: '' });
  const [rows, setRows] = useState([]);
  const [maxPossible, setMaxPossible] = useState(0);
  const [rowsStatus, setRowsStatus] = useState('loading');
  const [exporting, setExporting] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [analysisRound, setAnalysisRound] = useState('');
  const [sheet, setSheet] = useState({ blankJudge: '', blankRound: '', filledJudge: '' });

  const loadMeta = useCallback(async () => {
    try {
      const [judges, criteria, rounds, cuts, scores] = await Promise.all([
        adminAPI.getJudges(),
        adminAPI.getCriteria(),
        adminAPI.getRounds(),
        adminAPI.getCuts(),
        adminAPI.getAllScores(),
      ]);
      setMeta({
        judges: judges.data || [],
        criteria: criteria.data || [],
        rounds: (rounds.data || []).slice().sort((a, b) => (a.order || 0) - (b.order || 0)),
        cuts: cuts.data || [],
        scores: scores.data || [],
      });
      setMetaStatus('ready');
    } catch (error) {
      console.error('Error loading report options:', error);
      setMetaStatus('error');
    }
  }, []);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    setFilters((current) => ({ ...current, division: divisions.length === 1 ? divisions[0].name : 'All' }));
  }, [divisions]);

  const requestRef = useRef(0);
  const loadRows = useCallback(async () => {
    if (type === 'scoresheets') return;
    const requestId = ++requestRef.current;
    setRowsStatus((current) => (current === 'ready' ? 'refreshing' : 'loading'));
    try {
      let response;
      if (type === 'total') response = await adminAPI.getTotalScores(filters.division);
      if (type === 'round') response = await adminAPI.getRoundScores(filters.round, filters.division);
      if (type === 'cut') response = await adminAPI.getCutScores(filters.cut, filters.division);
      if (type === 'judge') response = await adminAPI.getJudgeScores(filters.judge, filters.division);
      if (type === 'criteria') response = await adminAPI.getCriteriaScores(filters.criteria, filters.division);
      if (requestId !== requestRef.current) return;
      const body = response?.data;
      const list = Array.isArray(body) ? body : body?.scores || [];
      setRows(list);
      setMaxPossible(Array.isArray(body) ? 0 : body?.max_possible_weighted_score || 0);
      setRowsStatus('ready');
    } catch (error) {
      if (requestId !== requestRef.current) return;
      console.error(`Error loading ${type} report:`, error);
      setRows([]);
      setRowsStatus('error');
    }
  }, [type, filters]);

  // Different report types have different columns, so never show the previous type's rows.
  useEffect(() => {
    setRows([]);
    setRowsStatus('loading');
  }, [type]);

  useEffect(() => {
    loadRows();
  }, [loadRows]);

  const setFilter = (key) => (value) => setFilters((current) => ({ ...current, [key]: value }));

  const agreementFor = useCallback(
    (contestantId) => {
      const maxById = Object.fromEntries(meta.criteria.map((c) => [c.id, Number(c.max_score) || 1]));
      const byJudge = {};
      meta.scores
        .filter((s) => s.contestant_id === contestantId && maxById[s.criteria_id])
        .forEach((s) => {
          (byJudge[s.judge_id] = byJudge[s.judge_id] || []).push((Number(s.score) / maxById[s.criteria_id]) * 100);
        });
      const averages = Object.values(byJudge).map((list) => list.reduce((a, b) => a + b, 0) / list.length);
      if (averages.length === 0) return AGREEMENT.none;
      if (averages.length === 1) return AGREEMENT.single;
      const mean = averages.reduce((a, b) => a + b, 0) / averages.length;
      const sd = Math.sqrt(averages.reduce((sum, v) => sum + (v - mean) ** 2, 0) / averages.length);
      if (sd < 5) return AGREEMENT.high;
      if (sd < 15) return AGREEMENT.split;
      return AGREEMENT.polarized;
    },
    [meta],
  );

  const tableRows = useMemo(() => {
    const keyed = rows.map((row, index) => ({
      ...row,
      _key: `${row.round_id || row.cut_id || row.judge_id || row.criteria_id || 'all'}-${row.contestant_id}-${index}`,
    }));
    if (type === 'total' || type === 'round' || type === 'cut') return withPositions(keyed);
    return keyed;
  }, [rows, type]);

  const cutCount = (cutId) => meta.cuts.find((c) => c.id === cutId)?.count;

  const contestantCell = (row) => (
    <div className="adm-contestant-cell">
      <span>{row.contestant_name}</span>
      {row.category && divisions.length > 1 && filters.division === 'All' && (
        <DivisionBadge division={getCategoryBadge(row.category, divisions)} />
      )}
    </div>
  );

  const rankCell = (row) => (
    <span className="adm-rank-cell">
      <span className={cx('adm-rank', row.position <= 3 && `adm-rank--${row.position}`)}>{row.rank || row.position}</span>
      {row.tied ? (
        <Badge tone="warning" title={row.tie_break || 'Add tie-break rules on the Rounds page to settle ties.'}>Tied</Badge>
      ) : (
        row.tie_break && <Badge tone="info" title={row.tie_break}>Tie broken</Badge>
      )}
    </span>
  );

  const numberCol = { key: 'pageant_number', header: 'No.', width: 72, sortValue: (r) => Number(r.pageant_number) || 0, render: (r) => <span className="adm-number">#{r.pageant_number}</span> };
  const nameCol = { key: 'contestant_name', header: 'Contestant', render: contestantCell };
  const num = (key, header, digits = 2) => ({
    key,
    header,
    align: 'right',
    sortValue: (r) => Number(r[key]) || 0,
    render: (r) => <span className="adm-num">{formatNumber(r[key], digits)}</span>,
  });

  const columns = {
    total: [
      { key: 'position', header: 'Rank', width: 110, sortValue: (r) => r.position, render: rankCell },
      numberCol,
      nameCol,
      num('total_score', 'Raw points'),
      { ...num('weighted_score', 'Weighted'), render: (r) => <strong className="adm-num">{formatNumber(r.weighted_score)}</strong> },
      num('average_score', 'Average'),
      {
        key: 'agreement',
        header: 'Judge agreement',
        sortable: false,
        hideOnMobile: true,
        render: (r) => {
          const a = agreementFor(r.contestant_id);
          return <Badge tone={a.tone}>{a.label}</Badge>;
        },
      },
    ],
    round: [
      { key: 'position', header: 'Rank', width: 110, sortValue: (r) => r.position, render: rankCell },
      { key: 'round_name', header: 'Round' },
      numberCol,
      nameCol,
      { ...num('weighted_score', 'Weighted'), render: (r) => <strong className="adm-num">{formatNumber(r.weighted_score)}</strong> },
      num('average_score', 'Average'),
    ],
    cut: [
      { key: 'position', header: 'Rank', width: 110, sortValue: (r) => r.position, render: rankCell },
      { key: 'cut_name', header: 'Cut' },
      numberCol,
      nameCol,
      { ...num('weighted_score', 'Weighted'), render: (r) => <strong className="adm-num">{formatNumber(r.weighted_score)}</strong> },
      {
        key: 'status',
        header: 'Status',
        sortValue: (r) => (cutCount(r.cut_id) && r.position <= cutCount(r.cut_id) ? 0 : 1),
        render: (r) => {
          const limit = cutCount(r.cut_id);
          if (!limit) return <span className="adm-muted">—</span>;
          return r.position <= limit ? <Badge tone="success" dot>Advancing</Badge> : <Badge tone="neutral">Below cut</Badge>;
        },
      },
    ],
    judge: [{ key: 'judge_name', header: 'Judge' }, numberCol, nameCol, num('total_score', 'Total points'), num('average_score', 'Average')],
    criteria: [{ key: 'criteria_name', header: 'Criterion' }, numberCol, nameCol, num('total_score', 'Total points'), num('average_score', 'Average')],
  };

  const exportPdf = async () => {
    const download = PDF_DOWNLOADERS[type];
    if (!download) return;
    setExporting('pdf');
    try {
      const response = await download(filters);
      saveBlob(response.data, `${type}-report-${dateStamp()}.pdf`, 'application/pdf');
      toast.success('PDF downloaded.');
    } catch (error) {
      toast.error(`PDF export failed: ${await errorMessage(error)}`);
    } finally {
      setExporting(null);
    }
  };

  // Prints through the browser; a browser that can't print PDFs gets the file to open and print.
  const printOrSave = async (data, filename) => {
    try {
      await printBlob(data);
    } catch (error) {
      if (!(error instanceof PrintUnavailableError)) throw error;
      saveBlob(data, filename, 'application/pdf');
      toast.warning('This browser can’t print PDFs directly, so the report was downloaded. Open it to print.');
    }
  };

  // Prints the same official PDF that Export PDF saves, so a printed copy matches the signed one.
  const printReport = async () => {
    const download = PDF_DOWNLOADERS[type];
    if (!download) return;
    setExporting('print');
    try {
      const response = await download(filters);
      await printOrSave(response.data, `${type}-report-${dateStamp()}.pdf`);
    } catch (error) {
      toast.error(`Print failed: ${await errorMessage(error)}`);
    } finally {
      setExporting(null);
    }
  };

  const printBreakdown = async () => {
    setExporting('print-breakdown');
    try {
      const response = await adminAPI.downloadCrossTabPDF(filters.round);
      await printOrSave(response.data, `breakdown-${dateStamp()}.pdf`);
    } catch (error) {
      toast.error(`Print failed: ${await errorMessage(error)}`);
    } finally {
      setExporting(null);
    }
  };

  const exportCsv = async () => {
    setExporting('csv');
    try {
      const response = type === 'total' ? await adminAPI.downloadTotalScoresCSV(filters.division) : await adminAPI.downloadRoundScoresCSV(filters.round);
      saveBlob(response.data, `${type === 'total' ? 'leaderboard' : 'round-scores'}-${dateStamp()}.csv`, 'text/csv');
      toast.success('CSV downloaded.');
    } catch (error) {
      toast.error(`CSV export failed: ${await errorMessage(error)}`);
    } finally {
      setExporting(null);
    }
  };

  const exportBreakdown = async () => {
    setExporting('breakdown');
    try {
      const response = await adminAPI.downloadCrossTabPDF(filters.round);
      const roundName = meta.rounds.find((r) => r.id === filters.round)?.name || 'round';
      saveBlob(response.data, `${roundName.replace(/\s+/g, '-').toLowerCase()}-breakdown-${dateStamp()}.pdf`, 'application/pdf');
      toast.success('Breakdown downloaded.');
    } catch (error) {
      toast.error(`Breakdown export failed: ${await errorMessage(error)}`);
    } finally {
      setExporting(null);
    }
  };

  const exportSheet = async (kind) => {
    setExporting(kind);
    try {
      let response;
      if (kind === 'blank') {
        const params = new URLSearchParams();
        if (sheet.blankJudge) params.append('judge_id', sheet.blankJudge);
        if (sheet.blankRound) params.append('round_id', sheet.blankRound);
        response = await adminAPI.downloadBlankScoreSheet(params.toString());
      } else {
        response = await adminAPI.downloadFilledScoreSheet(sheet.filledJudge);
      }
      saveBlob(response.data, `${kind}-score-sheet-${dateStamp()}.pdf`, 'application/pdf');
      toast.success('Score sheet downloaded.');
    } catch (error) {
      toast.error(`Score sheet failed: ${await errorMessage(error)}`);
    } finally {
      setExporting(null);
    }
  };

  const openAnalysis = (row) => {
    const preferredRound =
      row.round_id || filters.round || meta.rounds.find((r) => meta.criteria.some((c) => c.round_id === r.id))?.id || '';
    setAnalysisRound(preferredRound);
    setAnalysis(row);
  };

  const radarData = useMemo(() => {
    if (!analysis) return [];
    const criteria = meta.criteria.filter((c) => c.round_id === analysisRound);
    return criteria.map((crit) => {
      const list = meta.scores.filter((s) => s.contestant_id === analysis.contestant_id && s.criteria_id === crit.id);
      const avg = list.length ? list.reduce((sum, s) => sum + Number(s.score), 0) / list.length : 0;
      return { subject: crit.name, value: Math.round((avg / (Number(crit.max_score) || 1)) * 1000) / 10, scored: list.length };
    });
  }, [analysis, analysisRound, meta]);

  const showPodium = type === 'total' && rowsStatus !== 'loading' && tableRows.length >= 3;
  const podium = showPodium ? [...tableRows].sort((a, b) => a.position - b.position).slice(0, 3) : [];
  const filterSelect = {
    round: { label: 'Round', all: 'All rounds', options: meta.rounds.map((r) => ({ id: r.id, name: `Stage ${r.order} · ${r.name}` })) },
    cut: { label: 'Cut', all: 'All cuts', options: meta.cuts.map((c) => ({ id: c.id, name: c.name })) },
    judge: { label: 'Judge', all: 'All judges', options: meta.judges.map((j) => ({ id: j.id, name: j.name })) },
    criteria: { label: 'Criterion', all: 'All criteria', options: meta.criteria.map((c) => ({ id: c.id, name: c.name })) },
  }[type];

  const csvAvailable = type === 'total' || type === 'round';
  const csvLabel = type === 'total' ? (filters.division === 'All' ? 'CSV' : 'CSV (all divisions)') : 'CSV (all rounds)';

  return (
    <div className="adm-section">
      <PageHeader
        title="Reports"
        description="Preview official standings, then export them as PDF or CSV for signing and archiving."
        actions={
          type !== 'scoresheets' && (
            <>
              {type === 'round' && filters.round && (
                <>
                  <Button icon={FileText} onClick={exportBreakdown} loading={exporting === 'breakdown'}>
                    Detailed breakdown
                  </Button>
                  <IconButton
                    icon={Printer}
                    label="Print detailed breakdown"
                    variant="secondary"
                    onClick={printBreakdown}
                    disabled={exporting === 'print-breakdown'}
                  />
                </>
              )}
              {csvAvailable && (
                <Button icon={FileSpreadsheet} onClick={exportCsv} loading={exporting === 'csv'}>
                  {csvLabel}
                </Button>
              )}
              <Button icon={Printer} onClick={printReport} loading={exporting === 'print'}>
                Print
              </Button>
              <Button variant="primary" icon={FileDown} onClick={exportPdf} loading={exporting === 'pdf'}>
                Export PDF
              </Button>
            </>
          )
        }
      />

      <div className="adm-report-types" role="radiogroup" aria-label="Report type">
        {REPORTS.map((report) => {
          const Icon = report.icon;
          const selected = type === report.id;
          return (
            <button
              key={report.id}
              type="button"
              role="radio"
              aria-checked={selected}
              className={cx('adm-report-type', selected && 'is-selected')}
              onClick={() => setType(report.id)}
            >
              <Icon size={18} aria-hidden="true" />
              <span className="adm-report-type__label">{report.label}</span>
              <span className="adm-report-type__desc">{report.description}</span>
            </button>
          );
        })}
      </div>

      {metaStatus === 'error' ? (
        <ErrorState onRetry={() => { setMetaStatus('loading'); loadMeta(); }} />
      ) : type === 'scoresheets' ? (
        <div className="adm-card-grid adm-card-grid--2">
          <Card aria-labelledby="blank-sheet-title">
            <CardHeader id="blank-sheet-title" icon={TableProperties} title="Blank score sheet" description="Paper backup for manual judging, listing every contestant and criterion." />
            <div className="adm-form">
              <Field label="Judge" hint="Optional. Prints the judge’s name on the sheet.">
                <Select value={sheet.blankJudge} onChange={(e) => setSheet({ ...sheet, blankJudge: e.target.value })}>
                  <option value="">Any judge</option>
                  {meta.judges.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
                </Select>
              </Field>
              <Field label="Round" hint="Optional. Limit the sheet to one round.">
                <Select value={sheet.blankRound} onChange={(e) => setSheet({ ...sheet, blankRound: e.target.value })}>
                  <option value="">All rounds</option>
                  {meta.rounds.map((r) => <option key={r.id} value={r.id}>Stage {r.order} · {r.name}</option>)}
                </Select>
              </Field>
              <Button variant="primary" icon={FileDown} onClick={() => exportSheet('blank')} loading={exporting === 'blank'}>
                Download blank sheet
              </Button>
            </div>
          </Card>
          <Card aria-labelledby="filled-sheet-title">
            <CardHeader id="filled-sheet-title" icon={ClipboardList} title="Filled score sheet" description="A judge’s submitted scores, ready for signature." />
            <div className="adm-form">
              <Field label="Judge" required>
                <Select value={sheet.filledJudge} onChange={(e) => setSheet({ ...sheet, filledJudge: e.target.value })}>
                  <option value="">Choose a judge</option>
                  {meta.judges.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}
                </Select>
              </Field>
              <Button variant="primary" icon={FileDown} onClick={() => exportSheet('filled')} loading={exporting === 'filled'} disabled={!sheet.filledJudge}>
                Download filled sheet
              </Button>
            </div>
          </Card>
        </div>
      ) : (
        <>
          <Toolbar>
            {divisions.length > 1 && (
              <Segmented
                label="Division"
                value={filters.division}
                onChange={setFilter('division')}
                items={[{ id: 'All', label: 'All divisions' }, ...divisions.map((d) => ({ id: d.name, label: d.name, swatch: d.color }))]}
              />
            )}
            {filterSelect && (
              <div className="adm-inline-field">
                <label htmlFor="report-filter" className="ui-sr-only">{filterSelect.label}</label>
                <Select id="report-filter" value={filters[type]} onChange={(e) => setFilter(type)(e.target.value)}>
                  <option value="">{filterSelect.all}</option>
                  {filterSelect.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </Select>
              </div>
            )}
            <ToolbarSpacer />
            {['total', 'round', 'cut'].includes(type) && maxPossible > 0 && (
              <span className="adm-muted adm-inline-icon">Maximum possible: <strong className="adm-num">{formatNumber(maxPossible)}</strong></span>
            )}
          </Toolbar>

          {showPodium && (
            <ol className="adm-podium" aria-label="Top three">
              {podium.map((row) => (
                <li key={row._key} className={`adm-podium__item adm-podium__item--${row.position}`}>
                  <button type="button" onClick={() => openAnalysis(row)} className="adm-podium__button">
                    <span className={`adm-rank adm-rank--${row.position}`}>
                      <Medal size={14} aria-hidden="true" />
                      <span className="ui-sr-only">Rank</span> {row.position}
                    </span>
                    <span className="adm-podium__name">{row.contestant_name}</span>
                    <span className="adm-podium__meta">#{row.pageant_number}{row.category && divisions.length > 1 ? ` · ${row.category}` : ''}</span>
                    <span className="adm-podium__score">{formatNumber(row.weighted_score)}</span>
                  </button>
                </li>
              ))}
            </ol>
          )}

          {rowsStatus === 'loading' || metaStatus === 'loading' ? (
            <SkeletonList rows={6} height={48} />
          ) : (
            <DataTable
              columns={columns[type]}
              rows={tableRows}
              rowKey="_key"
              caption={`${REPORTS.find((r) => r.id === type)?.label} report`}
              error={rowsStatus === 'error'}
              onRetry={loadRows}
              onRowClick={openAnalysis}
              pageSize={50}
              rowClassName={(row) => (row.tied ? 'adm-row--tied' : undefined)}
              empty={
                <EmptyState
                  icon={FileText}
                  title="Nothing to report yet"
                  description="Results appear here once judges submit scores for the selected filters."
                />
              }
            />
          )}
        </>
      )}

      <Dialog
        open={Boolean(analysis)}
        onClose={() => setAnalysis(null)}
        size="lg"
        title={analysis ? `#${analysis.pageant_number} ${analysis.contestant_name}` : ''}
        description="Average score per criterion as a percentage of the maximum."
        footer={<Button onClick={() => setAnalysis(null)}>Close</Button>}
      >
        {analysis && (
          <div className="adm-analysis">
            <div className="adm-analysis__chart">
              <div className="adm-inline-field">
                <label htmlFor="analysis-round" className="ui-sr-only">Round</label>
                <Select id="analysis-round" value={analysisRound} onChange={(e) => setAnalysisRound(e.target.value)}>
                  {meta.rounds.map((r) => <option key={r.id} value={r.id}>Stage {r.order} · {r.name}</option>)}
                </Select>
              </div>
              {radarData.length < 3 ? (
                <p className="adm-muted adm-analysis__fallback">
                  {radarData.length === 0 ? 'This round has no criteria.' : 'The radar needs at least three criteria; see the breakdown.'}
                </p>
              ) : (
                <ResponsiveContainer width="100%" height={280}>
                  <RadarChart data={radarData} outerRadius="72%">
                    <PolarGrid stroke={tokens.grid} />
                    <PolarAngleAxis dataKey="subject" tick={{ fill: tokens.text2, fontSize: 11 }} />
                    <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
                    <Radar dataKey="value" stroke={tokens.series1} strokeWidth={2} fill={tokens.series1} fillOpacity={0.15} isAnimationActive={false} />
                  </RadarChart>
                </ResponsiveContainer>
              )}
            </div>
            <div className="adm-analysis__facts">
              <div className="adm-analysis__stats">
                {analysis.weighted_score !== undefined && (
                  <div>
                    <span className="adm-muted">Weighted</span>
                    <strong className="adm-num">{formatNumber(analysis.weighted_score)}</strong>
                  </div>
                )}
                <div>
                  <span className="adm-muted">Judge agreement</span>
                  <Badge tone={agreementFor(analysis.contestant_id).tone}>{agreementFor(analysis.contestant_id).label}</Badge>
                </div>
              </div>
              <ul className="adm-breakdown">
                {radarData.map((d) => (
                  <li key={d.subject}>
                    <span className="adm-breakdown__label">{d.subject}</span>
                    <span className="adm-breakdown__bar" aria-hidden="true">
                      <span style={{ width: `${Math.min(100, d.value)}%` }} />
                    </span>
                    <span className="adm-breakdown__value adm-num">{d.scored ? `${d.value}%` : '—'}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}

export default Reports;
