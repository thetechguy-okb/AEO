import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Download,
  ExternalLink,
  ShieldAlert
} from 'lucide-react';
import { useCMS } from '../context/CMSContext';
import { INITIAL_DCM_PUBLICATIONS } from '../data/dcmInitialData';
import { auditLegacyAndLiveDcmRecords, buildDcmAuditCsv } from '../utils/dcmAudit';

export const DcmLegacyAuditPanel: React.FC = () => {
  const { dcmPublications, dcmEvidence, dcmIncidents, dcmIncidentDevelopments } = useCMS();

  const allPublications = useMemo(
    () => (dcmPublications && dcmPublications.length > 0 ? dcmPublications : INITIAL_DCM_PUBLICATIONS),
    [dcmPublications]
  );

  const [filterMode, setFilterMode] = useState<'all' | 'flagged' | 'legacy' | 'daily'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const report = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : undefined;
    return auditLegacyAndLiveDcmRecords({
      publications: allPublications,
      evidenceRecords: dcmEvidence,
      incidentRecords: dcmIncidents,
      developmentRecords: dcmIncidentDevelopments,
      origin
    });
  }, [allPublications, dcmEvidence, dcmIncidents, dcmIncidentDevelopments]);

  const filteredRows = useMemo(() => {
    return report.rows.filter((row) => {
      if (filterMode === 'flagged') return row.needsReview;
      if (filterMode === 'legacy') return row.format === 'legacy-period';
      if (filterMode === 'daily') return row.format === 'daily';
      return true;
    });
  }, [report.rows, filterMode]);

  const handleDownloadAuditCsv = () => {
    const csv = buildDcmAuditCsv(report);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aeo-dcm-records-audit-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6" data-testid="dcm-legacy-audit-panel">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <div className="flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-brand-blue" />
            <h3 className="font-display font-bold text-xl text-ink">
              Legacy &amp; Data Quality Audit
            </h3>
          </div>
          <p className="text-xs text-mut mt-1 max-w-3xl">
            Read-only inventory of existing DCM editions, source records, and permanent links. Flags unsupported substantive classifications, missing linked public evidence, inconsistent dates, and draft hygiene issues for editorial review without altering legacy records.
          </p>
        </div>

        <button
          type="button"
          onClick={handleDownloadAuditCsv}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-blue text-white hover:bg-navy-dark text-xs font-mono font-bold cursor-pointer shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Download Audit CSV</span>
        </button>
      </div>

      {/* Summary KPI Row */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-line rounded-xl p-4 space-y-1">
          <span className="text-[10px] font-mono uppercase text-mut">Total Editions</span>
          <div className="text-2xl font-bold text-ink tabular-nums">{report.totalEditions}</div>
          <div className="text-[11px] text-slate-600 tabular-nums">
            {report.publishedEditions} published · {report.draftOrUnpublishedEditions} draft
          </div>
        </div>
        <div className="bg-white border border-line rounded-xl p-4 space-y-1">
          <span className="text-[10px] font-mono uppercase text-mut">Editions Flagged</span>
          <div className="text-2xl font-bold text-amber-800 tabular-nums">
            {report.editionsNeedingReview}
          </div>
          <div className="text-[11px] text-slate-600">Require editorial review</div>
        </div>
        <div className="bg-white border border-line rounded-xl p-4 space-y-1">
          <span className="text-[10px] font-mono uppercase text-mut">Evidence / Rationale Gaps</span>
          <div className="text-2xl font-bold text-ink tabular-nums">
            {report.totalUnsupportedSubstantiveStates}
          </div>
          <div className="text-[11px] text-slate-600">Across all inventoried editions</div>
        </div>
        <div className="bg-white border border-line rounded-xl p-4 space-y-1">
          <span className="text-[10px] font-mono uppercase text-mut">Date Anomalies</span>
          <div className="text-2xl font-bold text-ink tabular-nums">{report.totalDateAnomalies}</div>
          <div className="text-[11px] text-slate-600">Cutoff or source-date mismatches</div>
        </div>
        <div className="bg-white border border-line rounded-xl p-4 space-y-1">
          <span className="text-[10px] font-mono uppercase text-mut">Public Source Records</span>
          <div className="text-2xl font-bold text-emerald-800 tabular-nums">
            {report.totalPublicEvidenceRecords}
          </div>
          <div className="text-[11px] text-slate-600 tabular-nums">
            {report.totalPublicIncidents} public incident(s)
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-paper border border-line rounded-xl">
          {(
            [
              ['all', `All (${report.rows.length})`],
              ['flagged', `Needs Review (${report.editionsNeedingReview})`],
              ['legacy', `Legacy (${report.legacyEditions})`],
              ['daily', `Daily (${report.dailyEditions})`]
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterMode(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-mono font-bold cursor-pointer transition-colors ${
                filterMode === key
                  ? 'bg-brand-blue text-white'
                  : 'text-slate-700 hover:bg-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <span className="text-[11px] text-slate-500">
          Legacy colours are never auto-approved; inspect each flagged edition before sign-off.
        </span>
      </div>

      {/* Audit Table */}
      <div className="bg-white border border-line rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-line text-[11px] font-mono uppercase text-slate-600">
                <th className="py-3 px-4">Edition &amp; Date</th>
                <th className="py-3 px-3">Status</th>
                <th className="py-3 px-3 text-right">Substantive</th>
                <th className="py-3 px-3 text-right">Missing Rationale</th>
                <th className="py-3 px-3 text-right">No Public Evidence</th>
                <th className="py-3 px-3 text-right">Date Flags</th>
                <th className="py-3 px-4">Review &amp; Link</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredRows.map((row) => {
                const isExpanded = expandedId === row.publicationId;
                return (
                  <React.Fragment key={row.publicationId}>
                    <tr className="hover:bg-slate-50/60">
                      <td className="py-3 px-4">
                        <div className="font-semibold text-ink">{row.periodLabel}</div>
                        <div className="font-mono text-[11px] text-slate-500">
                          {row.publicationId} · {row.format === 'daily' ? 'Daily' : 'Legacy'} · {row.anchorDateIso || 'No date'}
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px]">
                        <span
                          className={
                            row.status === 'published'
                              ? 'text-emerald-800 font-semibold'
                              : 'text-amber-800 font-semibold'
                          }
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">{row.substantiveStateCount}</td>
                      <td
                        className={`py-3 px-3 text-right tabular-nums font-semibold ${
                          row.statesMissingRationale > 0 ? 'text-amber-800' : 'text-slate-500'
                        }`}
                      >
                        {row.statesMissingRationale}
                      </td>
                      <td
                        className={`py-3 px-3 text-right tabular-nums font-semibold ${
                          row.statesWithoutPublicEvidence > 0 ? 'text-amber-800' : 'text-slate-500'
                        }`}
                      >
                        {row.statesWithoutPublicEvidence}
                      </td>
                      <td
                        className={`py-3 px-3 text-right tabular-nums font-semibold ${
                          row.dateAnomalyCount > 0 ? 'text-red-700' : 'text-slate-500'
                        }`}
                      >
                        {row.dateAnomalyCount}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedId(isExpanded ? null : row.publicationId)
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                              row.needsReview
                                ? 'bg-amber-50 border-amber-200 text-amber-900 hover:bg-amber-100'
                                : 'bg-emerald-50 border-emerald-200 text-emerald-900 hover:bg-emerald-100'
                            }`}
                          >
                            {row.needsReview ? (
                              <AlertTriangle className="w-3 h-3" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3" />
                            )}
                            <span>
                              {row.issues.length} {row.issues.length === 1 ? 'note' : 'notes'}
                            </span>
                            {isExpanded ? (
                              <ChevronUp className="w-3 h-3" />
                            ) : (
                              <ChevronDown className="w-3 h-3" />
                            )}
                          </button>
                          {row.permalinkUrl && (
                            <a
                              href={row.permalinkUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Open permanent public edition link"
                              className="inline-flex items-center gap-1 text-brand-blue hover:underline font-medium"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>

                    {isExpanded && (
                      <tr className="bg-slate-50">
                        <td colSpan={7} className="px-4 py-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600">
                            <span>
                              Directly linked public evidence records: <strong>{row.linkedPublicEvidenceCount}</strong>
                            </span>
                            {row.permalinkUrl && (
                              <code className="text-brand-blue break-all">{row.permalinkUrl}</code>
                            )}
                          </div>

                          {row.issues.length === 0 ? (
                            <div className="text-xs text-emerald-800 font-medium">
                              No data quality anomalies flagged for this edition.
                            </div>
                          ) : (
                            <ul className="m-0 p-0 list-none space-y-1.5 max-h-64 overflow-y-auto">
                              {row.issues.map((issue, idx) => (
                                <li
                                  key={idx}
                                  className={`px-3 py-2 rounded-lg border text-xs flex items-start gap-2 ${
                                    issue.severity === 'critical'
                                      ? 'bg-red-50 border-red-200 text-red-900'
                                      : issue.severity === 'warning'
                                        ? 'bg-amber-50 border-amber-200 text-amber-950'
                                        : 'bg-white border-slate-200 text-slate-700'
                                  }`}
                                >
                                  <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                  <span>{issue.message}</span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default DcmLegacyAuditPanel;
