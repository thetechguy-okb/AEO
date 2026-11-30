import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Plus,
  Save,
  Send,
  Trash2,
  X
} from 'lucide-react';
import { useCMS } from '../context/CMSContext';
import { auth } from '../lib/firebase';
import {
  DcmRecordPublishStatus,
  DcmWeeklyBrief,
  NIGERIA_37_JURISDICTIONS
} from '../types/dcm';
import { INITIAL_DCM_PUBLICATIONS } from '../data/dcmInitialData';
import { formatDailyDateLabel } from '../utils/dcmDaily';
import { resolvePublicDcmPublications } from '../utils/dcmConsistency';
import {
  buildWeeklyBriefId,
  buildWeeklyBriefPermalink,
  formatWeeklyRangeLabel,
  summarizeApprovedDailyRecordsInWindow,
  validateWeeklyBrief
} from '../utils/dcmWeeklyBrief';

function defaultWeekDates(): { start: string; end: string; pubDate: string } {
  const now = new Date();
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const start = new Date(end.getTime() - 6 * 86400000);
  const startIso = start.toISOString().slice(0, 10);
  const endIso = end.toISOString().slice(0, 10);
  return {
    start: startIso,
    end: endIso,
    pubDate: formatDailyDateLabel(endIso)
  };
}

export const DcmWeeklyBriefCmsManager: React.FC = () => {
  const {
    dcmWeeklyBriefs,
    saveDcmWeeklyBrief,
    deleteDcmWeeklyBrief,
    dcmPublications,
    dcmEvidence,
    dcmIncidents,
    dcmIncidentDevelopments
  } = useCMS();

  const allPublications = useMemo(
    () => (dcmPublications && dcmPublications.length > 0 ? dcmPublications : INITIAL_DCM_PUBLICATIONS),
    [dcmPublications]
  );

  const publishedDailyList = useMemo(
    () => resolvePublicDcmPublications(allPublications),
    [allPublications]
  );

  const [editing, setEditing] = useState<Partial<DcmWeeklyBrief> | null>(null);
  const [approvalRef, setApprovalRef] = useState<string>('');
  const [approverName, setApproverName] = useState<string>('');
  const [approvalConfirmed, setApprovalConfirmed] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const weekDigest = useMemo(() => {
    if (!editing?.reportingStartDate || !editing?.reportingEndDate) return null;
    return summarizeApprovedDailyRecordsInWindow({
      allPublications: publishedDailyList,
      evidenceRecords: dcmEvidence,
      incidentRecords: dcmIncidents,
      developmentRecords: dcmIncidentDevelopments,
      startDateIso: editing.reportingStartDate,
      endDateIso: editing.reportingEndDate
    });
  }, [
    editing?.reportingStartDate,
    editing?.reportingEndDate,
    publishedDailyList,
    dcmEvidence,
    dcmIncidents,
    dcmIncidentDevelopments
  ]);

  const handleStartNew = () => {
    const { start, end, pubDate } = defaultWeekDates();
    const weekLabel = formatWeeklyRangeLabel(start, end);
    const id = buildWeeklyBriefId(start, end, dcmWeeklyBriefs.map((b) => b.id));
    setEditing({
      id,
      title: `Weekly Analytical Brief: ${weekLabel}`,
      reportingStartDate: start,
      reportingEndDate: end,
      reportingWeekLabel: weekLabel,
      publicationDate: pubDate,
      summary: '',
      keyPatterns: '',
      crossStateComparison: '',
      remediesAndResponses: '',
      linkedPublicationIds: [],
      highlightedStateCodes: [],
      methodologyVersion: 'Version 1.1',
      status: 'draft'
    });
    setApprovalRef('');
    setApproverName('');
    setApprovalConfirmed(false);
    setFeedback(null);
  };

  const handleEditExisting = (brief: DcmWeeklyBrief) => {
    setEditing({ ...brief });
    setApprovalRef(brief.approvalRecord?.approvalReference || '');
    setApproverName(brief.approvalRecord?.approvedByName || '');
    setApprovalConfirmed(Boolean(brief.approvalRecord?.approved));
    setFeedback(null);
  };

  const handleDateChange = (field: 'reportingStartDate' | 'reportingEndDate', value: string) => {
    setEditing((prev) => {
      if (!prev) return prev;
      const nextStart = field === 'reportingStartDate' ? value : prev.reportingStartDate || '';
      const nextEnd = field === 'reportingEndDate' ? value : prev.reportingEndDate || '';
      const nextWeekLabel = formatWeeklyRangeLabel(nextStart, nextEnd) || prev.reportingWeekLabel || '';
      const isAutoTitle = !prev.title || prev.title.startsWith('Weekly Analytical Brief:');
      return {
        ...prev,
        [field]: value,
        reportingWeekLabel: nextWeekLabel,
        ...(isAutoTitle && nextWeekLabel ? { title: `Weekly Analytical Brief: ${nextWeekLabel}` } : {})
      };
    });
  };

  const toggleHighlightedState = (code: string) => {
    setEditing((prev) => {
      if (!prev) return prev;
      const current = new Set(prev.highlightedStateCodes || []);
      if (current.has(code)) current.delete(code);
      else current.add(code);
      return { ...prev, highlightedStateCodes: Array.from(current).sort() };
    });
  };

  const toggleLinkedPub = (pubId: string) => {
    setEditing((prev) => {
      if (!prev) return prev;
      const current = new Set(prev.linkedPublicationIds || []);
      if (current.has(pubId)) current.delete(pubId);
      else current.add(pubId);
      return { ...prev, linkedPublicationIds: Array.from(current) };
    });
  };

  const handleApplyWindowLinks = () => {
    if (!weekDigest) return;
    setEditing((prev) => {
      if (!prev) return prev;
      const mergedPubs = Array.from(
        new Set([...(prev.linkedPublicationIds || []), ...weekDigest.suggestedPublicationIds])
      );
      const mergedStates = Array.from(
        new Set([...(prev.highlightedStateCodes || []), ...weekDigest.suggestedStateCodes])
      ).sort();
      return {
        ...prev,
        linkedPublicationIds: mergedPubs,
        highlightedStateCodes: mergedStates
      };
    });
    setFeedback({
      text: `Linked ${weekDigest.suggestedPublicationIds.length} approved edition(s) and ${weekDigest.suggestedStateCodes.length} state(s) from this reporting week.`,
      tone: 'success'
    });
  };

  const handleSave = async (targetStatus: DcmRecordPublishStatus) => {
    if (!editing) return;
    if ((targetStatus === 'approved' || targetStatus === 'published') && !approvalConfirmed) {
      setFeedback({
        text: 'Confirm editorial approval before approving or publishing this Weekly Analytical Brief.',
        tone: 'error'
      });
      return;
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const uid = auth.currentUser?.uid || '';

    const candidate: DcmWeeklyBrief = {
      id: (editing.id || '').trim(),
      title: (editing.title || '').trim(),
      reportingStartDate: (editing.reportingStartDate || '').trim(),
      reportingEndDate: (editing.reportingEndDate || '').trim(),
      reportingWeekLabel:
        (editing.reportingWeekLabel || '').trim() ||
        formatWeeklyRangeLabel(editing.reportingStartDate || '', editing.reportingEndDate || ''),
      publicationDate:
        (editing.publicationDate || '').trim() || formatDailyDateLabel(nowIso.slice(0, 10)),
      summary: (editing.summary || '').trim(),
      keyPatterns: (editing.keyPatterns || '').trim(),
      crossStateComparison: (editing.crossStateComparison || '').trim() || undefined,
      remediesAndResponses: (editing.remediesAndResponses || '').trim() || undefined,
      linkedPublicationIds: editing.linkedPublicationIds || [],
      highlightedStateCodes: editing.highlightedStateCodes || [],
      methodologyVersion: (editing.methodologyVersion || 'Version 1.1').trim(),
      status: targetStatus,
      approvalRecord:
        targetStatus === 'approved' || targetStatus === 'published'
          ? {
              approved: true,
              approvalReference: approvalRef.trim() || undefined,
              approvedByName: approverName.trim() || undefined,
              approvedAt: editing.approvalRecord?.approvedAt || nowIso,
              recordedByUid: uid,
              recordedByEmail: auth.currentUser?.email || undefined,
              recordedAt: nowIso,
              verificationMode: 'admin-recorded-reference'
            }
          : editing.approvalRecord,
      publishedAt:
        targetStatus === 'published' ? editing.publishedAt || nowIso : editing.publishedAt,
      createdAt: editing.createdAt || nowMs,
      updatedAt: nowMs,
      createdByUid: editing.createdByUid || uid,
      updatedByUid: uid
    };

    const check = validateWeeklyBrief(candidate, { isAuthorizedAdmin: true, actorUid: uid });
    if (!check.valid) {
      setFeedback({ text: check.errors.join(' '), tone: 'error' });
      return;
    }

    setIsSaving(true);
    setFeedback(null);
    try {
      const saved = await saveDcmWeeklyBrief(candidate);
      setEditing(null);
      setFeedback({
        text:
          saved.status === 'published'
            ? `Weekly Analytical Brief "${saved.title}" published with permanent link.`
            : `Weekly Analytical Brief "${saved.title}" saved as ${saved.status}.`,
        tone: 'success'
      });
    } catch (err: any) {
      setFeedback({ text: err?.message || 'Unable to save Weekly Analytical Brief.', tone: 'error' });
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyPermalink = async (briefId: string) => {
    const url = buildWeeklyBriefPermalink(briefId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(briefId);
      setTimeout(() => setCopiedId((prev) => (prev === briefId ? null : prev)), 2500);
    } catch {
      // Clipboard blocked
    }
  };

  const handleDelete = async (briefId: string) => {
    try {
      await deleteDcmWeeklyBrief(briefId);
      setConfirmDeleteId(null);
      setFeedback({ text: `Deleted Weekly Analytical Brief "${briefId}".`, tone: 'success' });
    } catch (err: any) {
      setFeedback({ text: err?.message || 'Unable to delete Weekly Brief.', tone: 'error' });
    }
  };

  return (
    <div className="space-y-6" data-testid="dcm-weekly-brief-cms">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-line pb-4">
        <div>
          <div className="flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-brand-blue" />
            <h3 className="font-display font-bold text-xl text-ink">
              Weekly Analytical Briefs
            </h3>
          </div>
          <p className="text-xs text-mut mt-1 max-w-2xl">
            Publish separate weekly analytical briefs answering what mattered across the week and why — synthesizing approved daily records, cross-state patterns, and institutional remedies (never a concatenation of 7 daily updates).
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <a
            href="/democratic-competitiveness-map/weekly-brief"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-line bg-white hover:bg-slate-50 text-xs font-mono font-bold text-brand-blue"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open Public Brief Page</span>
          </a>
          {!editing && (
            <button
              type="button"
              onClick={handleStartNew}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-blue text-white hover:bg-navy-dark text-xs font-mono font-bold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Weekly Brief</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-2.5 rounded-xl px-4 py-3 text-xs border ${
            feedback.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.tone === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {editing ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left 8 Columns: Authoring Form */}
          <div className="lg:col-span-8 bg-white border border-line rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-3 border-b border-line pb-3">
              <div>
                <h4 className="font-display font-bold text-base text-ink">
                  {dcmWeeklyBriefs.some((b) => b.id === editing.id)
                    ? `Edit Weekly Brief (${editing.id})`
                    : 'Draft New Weekly Analytical Brief'}
                </h4>
                <p className="text-[11px] text-mut">
                  Permanent URL: <code>{buildWeeklyBriefPermalink(editing.id || '', { relative: true })}</code>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="p-2 text-slate-500 hover:text-ink rounded-lg hover:bg-slate-100 cursor-pointer"
                aria-label="Close editor"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 space-y-1">
                <label className="block text-[11px] font-mono font-bold uppercase text-slate-600">
                  Brief Title
                </label>
                <input
                  type="text"
                  value={editing.title || ''}
                  onChange={(e) => setEditing((p) => (p ? { ...p, title: e.target.value } : p))}
                  placeholder="Weekly Analytical Brief: 16 – 22 November 2026"
                  className="w-full px-3 py-2 text-sm border border-line rounded-xl bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-mono font-bold uppercase text-slate-600">
                  Reporting Start Date
                </label>
                <input
                  type="date"
                  value={editing.reportingStartDate || ''}
                  onChange={(e) => handleDateChange('reportingStartDate', e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-line rounded-xl bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-mono font-bold uppercase text-slate-600">
                  Reporting End Date
                </label>
                <input
                  type="date"
                  value={editing.reportingEndDate || ''}
                  onChange={(e) => handleDateChange('reportingEndDate', e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono border border-line rounded-xl bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-mono font-bold uppercase text-slate-600">
                  Reporting Week Label
                </label>
                <input
                  type="text"
                  value={editing.reportingWeekLabel || ''}
                  onChange={(e) => setEditing((p) => (p ? { ...p, reportingWeekLabel: e.target.value } : p))}
                  placeholder="16 – 22 November 2026"
                  className="w-full px-3 py-2 text-xs border border-line rounded-xl bg-white"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-mono font-bold uppercase text-slate-600">
                  Publication Date Display
                </label>
                <input
                  type="text"
                  value={editing.publicationDate || ''}
                  onChange={(e) => setEditing((p) => (p ? { ...p, publicationDate: e.target.value } : p))}
                  placeholder="23 November 2026"
                  className="w-full px-3 py-2 text-xs border border-line rounded-xl bg-white"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-mono font-bold uppercase text-slate-600">
                1. Executive Synthesis — What mattered across the week, and why?
              </label>
              <textarea
                rows={4}
                value={editing.summary || ''}
                onChange={(e) => setEditing((p) => (p ? { ...p, summary: e.target.value } : p))}
                placeholder="Synthesize the main developments of the week and explain their practical bearing on political competition..."
                className="w-full px-3 py-2 text-sm border border-line rounded-xl bg-white"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-mono font-bold uppercase text-slate-600">
                2. Key Patterns Across Nigeria
              </label>
              <textarea
                rows={4}
                value={editing.keyPatterns || ''}
                onChange={(e) => setEditing((p) => (p ? { ...p, keyPatterns: e.target.value } : p))}
                placeholder="Explain recurring patterns across monitoring domains (e.g. assembly access, billboard/venue charges, security neutrality)..."
                className="w-full px-3 py-2 text-sm border border-line rounded-xl bg-white"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-mono font-bold uppercase text-slate-600">
                3. Cross-State Comparison (Optional)
              </label>
              <textarea
                rows={3}
                value={editing.crossStateComparison || ''}
                onChange={(e) => setEditing((p) => (p ? { ...p, crossStateComparison: e.target.value } : p))}
                placeholder="Compare how conditions differed across states without fabricating scores or rankings..."
                className="w-full px-3 py-2 text-sm border border-line rounded-xl bg-white"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-[11px] font-mono font-bold uppercase text-slate-600">
                4. Remedies &amp; Institutional Responses (Optional)
              </label>
              <textarea
                rows={3}
                value={editing.remediesAndResponses || ''}
                onChange={(e) => setEditing((p) => (p ? { ...p, remediesAndResponses: e.target.value } : p))}
                placeholder="Document verified institutional replies, restorations of access, waivers, or judicial remedies..."
                className="w-full px-3 py-2 text-sm border border-line rounded-xl bg-white"
              />
            </div>

            {/* Highlighted States Picker */}
            <div className="space-y-2">
              <div className="text-[11px] font-mono font-bold uppercase text-slate-600">
                Highlighted States ({(editing.highlightedStateCodes || []).length} selected)
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2.5 bg-paper border border-line rounded-xl">
                {NIGERIA_37_JURISDICTIONS.map((j) => {
                  const active = (editing.highlightedStateCodes || []).includes(j.code);
                  return (
                    <button
                      key={j.code}
                      type="button"
                      onClick={() => toggleHighlightedState(j.code)}
                      className={`px-2 py-1 rounded text-[11px] font-medium border cursor-pointer transition-colors ${
                        active
                          ? 'bg-brand-blue text-white border-brand-blue'
                          : 'bg-white text-slate-700 border-line hover:bg-slate-50'
                      }`}
                    >
                      {j.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Approval Gate */}
            <div className="bg-slate-50 border border-indigo-200 rounded-xl p-4 space-y-3">
              <div className="text-xs font-mono font-bold uppercase text-indigo-900">
                Editorial Approval Gate
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={approverName}
                  onChange={(e) => setApproverName(e.target.value)}
                  placeholder="Approver name (optional)"
                  className="px-3 py-2 text-xs border border-line rounded-lg bg-white"
                />
                <input
                  type="text"
                  value={approvalRef}
                  onChange={(e) => setApprovalRef(e.target.value)}
                  placeholder="Approval reference (optional)"
                  className="px-3 py-2 text-xs font-mono border border-line rounded-lg bg-white"
                />
              </div>
              <label className="flex items-start gap-2 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={approvalConfirmed}
                  onChange={(e) => setApprovalConfirmed(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I confirm this Weekly Analytical Brief has editorial approval and draws accurately on approved DCM records.
                </span>
              </label>

              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleSave('draft')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-line bg-white hover:bg-slate-100 text-xs font-mono font-bold text-ink cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Draft</span>
                </button>
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => handleSave('published')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-mono font-bold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Publish Weekly Brief</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right 4 Columns: Approved Daily Records Reference Digest */}
          <aside className="lg:col-span-4 bg-white border border-line rounded-2xl p-5 space-y-4">
            <div className="space-y-1 border-b border-line pb-3">
              <h4 className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
                Approved Daily Records in Window
              </h4>
              <p className="text-[11px] text-mut">
                Reference approved developments from {editing.reportingStartDate || '—'} to {editing.reportingEndDate || '—'} without concatenating raw daily copy.
              </p>
            </div>

            {weekDigest ? (
              <div className="space-y-4 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink tabular-nums">
                    {weekDigest.editionsInWindow.length} approved edition(s) found
                  </span>
                  {weekDigest.editionsInWindow.length > 0 && (
                    <button
                      type="button"
                      onClick={handleApplyWindowLinks}
                      className="px-2.5 py-1.5 rounded-lg bg-brand-blue text-white hover:bg-navy-dark text-[11px] font-semibold cursor-pointer"
                    >
                      Link all to brief
                    </button>
                  )}
                </div>

                {weekDigest.editionsInWindow.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-mut font-bold">
                      Linked Daily Editions ({(editing.linkedPublicationIds || []).length})
                    </div>
                    <div className="space-y-1 max-h-40 overflow-y-auto">
                      {weekDigest.editionsInWindow.map((ed) => {
                        const checked = (editing.linkedPublicationIds || []).includes(ed.id);
                        return (
                          <label
                            key={ed.id}
                            className="flex items-center gap-2 p-2 rounded-lg border border-line bg-paper cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleLinkedPub(ed.id)}
                            />
                            <span className="truncate font-mono text-[11px] text-ink">{ed.id}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {weekDigest.colourChanges.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-mut font-bold">
                      Colour Changes / First Assessments ({weekDigest.colourChanges.length})
                    </div>
                    <ul className="m-0 p-0 list-none space-y-1.5">
                      {weekDigest.colourChanges.map((item, i) => (
                        <li key={i} className="p-2 rounded-lg bg-slate-50 border border-slate-200">
                          <div className="font-semibold text-ink">
                            {item.stateName} · {item.dateIso}
                          </div>
                          <div className="text-[11px] text-brand-blue">
                            {item.previousClassification
                              ? `${item.previousClassification} → ${item.classification}`
                              : item.classification}
                          </div>
                          <div className="text-[11px] text-slate-600 line-clamp-2">{item.headline}</div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {weekDigest.remediesInWindow.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono uppercase text-mut font-bold">
                      Verified Remedies &amp; Access Restorations ({weekDigest.remediesInWindow.length})
                    </div>
                    <ul className="m-0 p-0 list-none space-y-1.5">
                      {weekDigest.remediesInWindow.map((r, i) => (
                        <li key={i} className="p-2 rounded-lg bg-emerald-50/70 border border-emerald-200">
                          <div className="font-semibold text-emerald-950">
                            {r.stateName} · {r.dateIso}
                          </div>
                          <div className="text-[11px] text-emerald-900">{r.title}</div>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {weekDigest.editionsInWindow.length === 0 && (
                  <p className="text-xs text-slate-500 italic">
                    No published daily or period DCM editions fall within this reporting date window yet. You can still author the brief and select highlighted states manually.
                  </p>
                )}
              </div>
            ) : null}
          </aside>
        </div>
      ) : (
        /* Existing Weekly Briefs Registry */
        <div className="space-y-3">
          {dcmWeeklyBriefs.length === 0 ? (
            <div className="bg-white border border-dashed border-line rounded-2xl p-8 text-center space-y-3">
              <p className="text-sm font-semibold text-ink">No Weekly Analytical Briefs created yet.</p>
              <p className="text-xs text-mut max-w-md mx-auto">
                Create your first Weekly Analytical Brief to publish cross-state synthesis, remedies, and patterns on a dedicated page separate from the daily map.
              </p>
              <button
                type="button"
                onClick={handleStartNew}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-blue text-white hover:bg-navy-dark text-xs font-mono font-bold cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create First Weekly Brief</span>
              </button>
            </div>
          ) : (
            dcmWeeklyBriefs.map((brief) => {
              const permUrl = buildWeeklyBriefPermalink(brief.id, { relative: true });
              return (
                <div
                  key={brief.id}
                  className="bg-white border border-line rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-mut tabular-nums">
                      <span
                        className={`font-mono font-bold uppercase text-[10px] px-2 py-0.5 rounded border ${
                          brief.status === 'published'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {brief.status}
                      </span>
                      <span>{brief.reportingWeekLabel}</span>
                      <span>·</span>
                      <span>{brief.highlightedStateCodes.length} state(s)</span>
                      <span>·</span>
                      <span>{brief.linkedPublicationIds.length} linked edition(s)</span>
                    </div>
                    <h4 className="font-display font-bold text-base text-ink truncate">
                      {brief.title}
                    </h4>
                    <p className="text-xs text-slate-600 line-clamp-2 max-w-2xl">
                      {brief.summary || 'Draft in progress'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {brief.status === 'published' && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleCopyPermalink(brief.id)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-line bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-ink cursor-pointer"
                        >
                          {copiedId === brief.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                          <span>{copiedId === brief.id ? 'Copied' : 'Copy link'}</span>
                        </button>
                        <a
                          href={permUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-blue-200 bg-white hover:bg-slate-50 text-xs font-semibold text-brand-blue"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>View</span>
                        </a>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => handleEditExisting(brief)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-line bg-white hover:bg-slate-50 text-xs font-semibold text-ink cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Edit</span>
                    </button>
                    {confirmDeleteId === brief.id ? (
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleDelete(brief.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Confirm delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1.5 rounded-lg border border-line text-xs cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(brief.id)}
                        aria-label={`Delete ${brief.title}`}
                        className="p-2 rounded-lg text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
};

export default DcmWeeklyBriefCmsManager;
