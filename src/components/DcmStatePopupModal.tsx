import React, { useEffect, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  History,
  Share2,
  X
} from 'lucide-react';
import {
  ResolvedEvidenceDisplayItem,
  StateAssessmentPanelData
} from '../utils/dcmEvidence';
import { INSUFFICIENT_EVIDENCE_DISCLAIMER } from '../utils/dcmMobile';

export type DcmPopupTab = 'overview' | 'evidence' | 'history';

export interface DcmStatePopupModalProps {
  panelData: StateAssessmentPanelData;
  selectedPeriodLabel: string;
  evidenceCutoffLabel: string;
  isArchivedEdition: boolean;
  shareUrl: string;
  initialTab?: DcmPopupTab;
  onClose: () => void;
  onSelectHistoricalEdition: (publicationId: string) => void;
  onReturnToLatest?: () => void;
}

const COLOUR_NAME_BY_CODE: Record<string, string> = {
  G: 'Green',
  A: 'Amber',
  O: 'Orange',
  R: 'Red',
  X: 'Grey',
  U: 'Unrecorded'
};

function getMovementSummaryLine(panelData: StateAssessmentPanelData): string {
  const {
    movementCategory,
    previousView,
    previousPeriodLabel,
    underlyingAssessmentDateLabel
  } = panelData;

  switch (movementCategory) {
    case 'colour-change':
      return previousView
        ? `Changed from ${previousView.classification}${previousPeriodLabel ? ` (${previousPeriodLabel})` : ''}`
        : 'Change of colour in this edition';
    case 'first-assessment':
      return 'First assessment in this edition';
    case 'new-evidence-no-change':
      return 'New evidence added — colour unchanged';
    case 'correction':
      return 'Editorial correction — not a change in political conditions';
    case 'carried-forward':
      return underlyingAssessmentDateLabel
        ? `Unchanged — carried forward from ${underlyingAssessmentDateLabel}`
        : 'Unchanged — carried forward from earlier assessment';
    case 'insufficient-evidence':
    default:
      return 'No substantive classification yet';
  }
}

export const DcmStatePopupModal: React.FC<DcmStatePopupModalProps> = ({
  panelData,
  selectedPeriodLabel,
  evidenceCutoffLabel,
  isArchivedEdition,
  shareUrl,
  initialTab = 'overview',
  onClose,
  onSelectHistoricalEdition,
  onReturnToLatest
}) => {
  const [activeTab, setActiveTab] = useState<DcmPopupTab>(initialTab);
  const [mobileExpanded, setMobileExpanded] = useState<boolean>(initialTab !== 'overview');
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  // Sync tab when user taps a different state or opens directly to Evidence from a daily development
  useEffect(() => {
    setActiveTab(initialTab);
    setMobileExpanded(initialTab !== 'overview');
    setCopiedLink(false);
  }, [panelData.stateCode, selectedPeriodLabel, initialTab]);

  // Escape key closes the pop-up cleanly
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCopyShareLink = async () => {
    if (!shareUrl) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      } else {
        const ta = document.createElement('textarea');
        ta.value = shareUrl;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
      }
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2600);
    } catch {
      setCopiedLink(false);
    }
  };

  const handleTabSelect = (tab: DcmPopupTab) => {
    setActiveTab(tab);
    if (tab !== 'overview') {
      setMobileExpanded(true);
    }
  };

  const {
    stateName,
    zone,
    currentView,
    hasNewEvidenceInEdition,
    effectiveSupportingEvidence,
    inheritedSupportingEvidence,
    underlyingAssessmentDateLabel,
    underlyingPublicationId,
    approvedChangeOrRetentionReason,
    hasApprovedChangeOrRetentionReason,
    institutionalResponse,
    effectiveIncidents,
    historicalEditions,
    isEditionCorrection,
    editionRevisionNote
  } = panelData;

  const isSubstantiveColour =
    !currentView.isClassificationUnavailable &&
    currentView.classification !== 'Insufficient evidence';
  const isCarriedForwardWithoutNewEvidence =
    isSubstantiveColour && !hasNewEvidenceInEdition;
  const colourName = COLOUR_NAME_BY_CODE[currentView.code] || '';
  const movementLine = getMovementSummaryLine(panelData);
  const totalEvidenceCount = effectiveSupportingEvidence.length;
  const totalIncidentCount = effectiveIncidents.length;

  const renderEvidenceCard = (ev: ResolvedEvidenceDisplayItem, isInherited: boolean) => {
    const resp = ev.institutionalResponse;
    const hasResp = Boolean(
      resp && (resp.requested || resp.received || (resp.publicSummary || '').trim())
    );

    return (
      <article
        key={ev.id}
        className="border-t border-slate-200 pt-3.5 first:border-t-0 first:pt-0 space-y-2 min-w-0"
      >
        <div className="space-y-1 min-w-0">
          <h4 className="m-0 text-sm font-semibold text-[#0B1F3A] leading-snug break-words">
            {ev.title}
          </h4>
          <p className="m-0 text-[13px] leading-relaxed text-slate-700 break-words">
            {ev.publicDescription}
          </p>
        </div>

        {/* Distinct Event Date, Source Date, AEO Review Date & Monitoring Domain */}
        <dl className="m-0 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600 bg-slate-50 rounded-lg px-3 py-2">
          {ev.eventDateDisplay && (
            <div className="min-w-0">
              <dt className="inline font-medium text-slate-500">Event date: </dt>
              <dd className="inline m-0 text-slate-800 tabular-nums">{ev.eventDateDisplay}</dd>
            </div>
          )}
          <div className="min-w-0">
            <dt className="inline font-medium text-slate-500">Source: </dt>
            <dd className="inline m-0 text-slate-800 break-words">
              {ev.sourceName}
              {ev.sourceDateDisplay ? ` (${ev.sourceDateDisplay})` : ''}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="inline font-medium text-slate-500">AEO reviewed: </dt>
            <dd className="inline m-0 text-slate-800 tabular-nums">
              {ev.reviewDateDisplay || selectedPeriodLabel}
            </dd>
          </div>
          <div className="min-w-0">
            <dt className="inline font-medium text-slate-500">Verification: </dt>
            <dd className="inline m-0 text-slate-800">{ev.verificationStatus}</dd>
          </div>
          {ev.monitoringDomain && (
            <div className="min-w-0 sm:col-span-2">
              <dt className="inline font-medium text-slate-500">Monitoring domain: </dt>
              <dd className="inline m-0 text-slate-800">{ev.monitoringDomain}</dd>
            </div>
          )}
          {isInherited && underlyingAssessmentDateLabel && (
            <div className="min-w-0 sm:col-span-2">
              <dt className="inline font-medium text-slate-500">From edition: </dt>
              <dd className="inline m-0 text-slate-800">{underlyingAssessmentDateLabel}</dd>
            </div>
          )}
        </dl>

        {/* Practical effect on political participation */}
        {ev.practicalEffect && (
          <div className="text-xs text-slate-700 leading-relaxed break-words">
            <span className="font-semibold text-[#0B1F3A]">Effect on political participation: </span>
            {ev.practicalEffect}
          </div>
        )}

        {/* Structured Billboard / Venue Cost & Tariff Record (Anambra / Abia / Enugu pattern) */}
        {ev.tariffRecord && (
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-xs space-y-1.5">
            <div className="font-semibold text-[#0B1F3A] flex items-center justify-between gap-2 flex-wrap">
              <span>
                {ev.tariffRecord.recordType} · {ev.tariffRecord.category}
              </span>
              <span className="text-[11px] font-medium text-slate-500 tabular-nums">
                {ev.tariffRecord.transactionDate}
              </span>
            </div>
            <dl className="m-0 grid grid-cols-1 gap-1 text-slate-700">
              <div>
                <dt className="inline font-medium text-slate-500">Authority: </dt>
                <dd className="inline m-0">{ev.tariffRecord.authority}</dd>
              </div>
              {ev.tariffRecord.amountOrTerms && (
                <div>
                  <dt className="inline font-medium text-slate-500">Amount / terms: </dt>
                  <dd className="inline m-0">{ev.tariffRecord.amountOrTerms}</dd>
                </div>
              )}
              {ev.tariffRecord.comparableTransaction && (
                <div>
                  <dt className="inline font-medium text-slate-500">Within-state comparable: </dt>
                  <dd className="inline m-0">{ev.tariffRecord.comparableTransaction}</dd>
                </div>
              )}
              <div>
                <dt className="inline font-medium text-slate-500">Practical effect: </dt>
                <dd className="inline m-0">{ev.tariffRecord.practicalEffect}</dd>
              </div>
            </dl>
          </div>
        )}

        {/* Disputed claim transparency */}
        {ev.isDisputed && (
          <div className="rounded-lg bg-amber-50/80 border border-amber-200/80 px-3 py-2 text-xs text-amber-950 leading-relaxed break-words">
            <span className="font-semibold">Disputed: </span>
            {ev.disputedClaimNote ||
              'Elements of this account remain contested and are noted in AEO’s record.'}
          </div>
        )}

        {/* Institutional response or remedy */}
        {hasResp && resp && (
          <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-800 space-y-1 break-words">
            <div className="font-semibold text-[#0B1F3A]">
              Institutional response
              {resp.respondentName ? ` — ${resp.respondentName}` : ''}
            </div>
            <div className="text-slate-600">
              {resp.requested
                ? `Response requested${resp.requestedDate ? ` (${resp.requestedDate})` : ''}`
                : 'Response status recorded'}
              {' · '}
              {resp.received
                ? `Reply received${resp.responseDate ? ` (${resp.responseDate})` : ''}`
                : 'No reply received by cut-off'}
            </div>
            {resp.publicSummary && (
              <p className="m-0 text-slate-700 leading-relaxed">{resp.publicSummary}</p>
            )}
          </div>
        )}

        {/* Safe external source link */}
        {ev.safeSourceUrl && (
          <a
            href={ev.safeSourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#134074] hover:text-[#0B1F3A] underline underline-offset-2 break-all"
          >
            <span>Open source document</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          </a>
        )}
      </article>
    );
  };

  return (
    <aside
      id="dcm-state-popup"
      role="dialog"
      aria-modal="false"
      aria-labelledby="dcm-popup-state-title"
      className={[
        // Mobile: anchored bottom sheet leaving the map & outlined state visible above
        'fixed inset-x-0 bottom-0 z-50 bg-white border-t border-slate-200 rounded-t-2xl',
        'shadow-[0_-14px_42px_rgba(11,31,58,0.20)] flex flex-col overflow-hidden transition-[max-height] duration-200 ease-out',
        mobileExpanded ? 'max-h-[82vh]' : 'max-h-[56vh]',
        // Desktop (lg+): docked side panel beside the map with zero backdrop blocking the map
        'lg:static lg:inset-auto lg:z-10 lg:rounded-xl lg:border lg:border-slate-200',
        'lg:shadow-[0_10px_32px_rgba(11,31,58,0.08)] lg:max-h-[760px] lg:self-start'
      ].join(' ')}
    >
      {/* Top classification hairline (structural indicator, exact canonical colour) */}
      <div
        aria-hidden="true"
        className="h-1.5 w-full shrink-0"
        style={{ backgroundColor: currentView.hex }}
      />

      {/* Mobile bottom-sheet expand/collapse handle */}
      <div className="flex lg:hidden items-center justify-center pt-1.5 pb-0.5 shrink-0">
        <button
          type="button"
          onClick={() => setMobileExpanded((prev) => !prev)}
          aria-label={mobileExpanded ? 'Collapse state panel' : 'Expand state panel'}
          className="inline-flex items-center gap-1 px-4 py-1 text-[11px] font-medium text-slate-500 hover:text-slate-800 bg-transparent border-0 cursor-pointer"
        >
          <span className="w-9 h-1 rounded-full bg-slate-300 inline-block mr-1" aria-hidden="true" />
          {mobileExpanded ? (
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          ) : (
            <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Header: State Name, Classification, Movement Status & Close */}
      <div className="px-4 sm:px-5 pt-2.5 lg:pt-4 pb-3 border-b border-slate-200 shrink-0">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-baseline gap-2 flex-wrap">
              <h2
                id="dcm-popup-state-title"
                className="m-0 text-xl sm:text-[22px] font-bold tracking-tight text-[#0B1F3A] leading-tight"
              >
                {stateName}
              </h2>
              {zone && (
                <span className="text-xs text-slate-500 font-medium">{zone}</span>
              )}
            </div>

            {/* Written classification + colour swatch (never colour-only) */}
            <div className="mt-1.5 flex items-center gap-2 flex-wrap">
              <span
                aria-hidden="true"
                className="w-3.5 h-3.5 rounded-[3px] border border-slate-900/20 shrink-0 inline-block"
                style={{ backgroundColor: currentView.hex }}
              />
              <span className="text-sm font-semibold text-[#0B1F3A]">
                {colourName ? `${colourName}: ` : ''}
                {currentView.classification}
              </span>
            </div>

            {/* Movement status & date */}
            <p className="mt-1 mb-0 text-xs text-slate-600 leading-snug">
              {movementLine}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${stateName} assessment`}
            className="shrink-0 min-h-[44px] min-w-[44px] -mr-2 -mt-1 flex items-center justify-center rounded-lg text-slate-500 hover:text-[#0B1F3A] hover:bg-slate-100 bg-transparent border-0 cursor-pointer transition-colors"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Archived edition reminder inside pop-up when inspecting a historical date */}
        {isArchivedEdition && (
          <div className="mt-2.5 flex items-center justify-between gap-2 text-xs bg-slate-100 text-[#0B1F3A] rounded-md px-2.5 py-1.5">
            <span className="font-medium truncate">
              Archived map · {selectedPeriodLabel}
            </span>
            {onReturnToLatest && (
              <button
                type="button"
                onClick={onReturnToLatest}
                className="shrink-0 font-semibold text-[#134074] hover:text-[#0B1F3A] underline underline-offset-2 bg-transparent border-0 cursor-pointer"
              >
                Return to latest
              </button>
            )}
          </div>
        )}

        {/* Navigation Tabs + One-Tap Share */}
        <div
          role="tablist"
          aria-label={`${stateName} assessment views`}
          className="mt-3 flex items-center justify-between gap-1 border-t border-slate-100 pt-2 -mb-1"
        >
          <div className="flex items-center gap-1 min-w-0 overflow-x-auto">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'overview'}
              onClick={() => handleTabSelect('overview')}
              className={`min-h-[40px] px-2.5 text-xs sm:text-[13px] font-semibold rounded-md border-0 cursor-pointer whitespace-nowrap transition-colors ${
                activeTab === 'overview'
                  ? 'bg-[#0B1F3A] text-white'
                  : 'bg-transparent text-slate-700 hover:bg-slate-100'
              }`}
            >
              Why this colour
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'evidence'}
              onClick={() => handleTabSelect('evidence')}
              className={`min-h-[40px] px-2.5 text-xs sm:text-[13px] font-semibold rounded-md border-0 cursor-pointer whitespace-nowrap transition-colors tabular-nums ${
                activeTab === 'evidence'
                  ? 'bg-[#0B1F3A] text-white'
                  : 'bg-transparent text-slate-700 hover:bg-slate-100'
              }`}
            >
              Evidence
              {totalEvidenceCount > 0 ? ` (${totalEvidenceCount})` : ''}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'history'}
              onClick={() => handleTabSelect('history')}
              className={`min-h-[40px] px-2.5 text-xs sm:text-[13px] font-semibold rounded-md border-0 cursor-pointer whitespace-nowrap transition-colors ${
                activeTab === 'history'
                  ? 'bg-[#0B1F3A] text-white'
                  : 'bg-transparent text-slate-700 hover:bg-slate-100'
              }`}
            >
              History
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopyShareLink}
            aria-label={`Copy permanent link for ${stateName} on ${selectedPeriodLabel}`}
            className="shrink-0 min-h-[40px] px-2.5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#134074] hover:text-[#0B1F3A] hover:bg-slate-100 rounded-md bg-transparent border-0 cursor-pointer transition-colors whitespace-nowrap"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span className="text-emerald-800">Copied</span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Share</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4 text-sm text-slate-800 min-w-0">
        {/* TAB 1: OVERVIEW — DIRECT ANSWER TO "WHY THIS COLOUR?" */}
        {activeTab === 'overview' && (
          <div className="space-y-4">
            {/* Edition Correction Notice if applicable */}
            {isEditionCorrection && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-700 leading-relaxed">
                <span className="font-semibold text-[#0B1F3A]">Dated correction: </span>
                {editionRevisionNote ||
                  'This edition corrects an earlier published record and does not represent a new change in political conditions.'}
              </div>
            )}

            {/* Direct Answer to "Why this colour?" */}
            <section aria-label="Why this colour" className="space-y-1.5">
              <h3 className="m-0 text-xs font-bold uppercase tracking-wider text-slate-500">
                Why this colour?
              </h3>
              {currentView.classification === 'Insufficient evidence' ? (
                <div className="space-y-2">
                  <p className="m-0 text-[14px] leading-relaxed text-slate-800">
                    {hasApprovedChangeOrRetentionReason
                      ? approvedChangeOrRetentionReason
                      : `AEO does not currently hold sufficient verified evidence to assign a substantive classification for ${stateName} in this edition.`}
                  </p>
                  <p className="m-0 text-xs leading-relaxed text-slate-600">
                    {INSUFFICIENT_EVIDENCE_DISCLAIMER}
                  </p>
                </div>
              ) : (
                <p className="m-0 text-[14px] leading-relaxed text-slate-800 break-words">
                  {hasApprovedChangeOrRetentionReason
                    ? approvedChangeOrRetentionReason
                    : currentView.keyFinding}
                </p>
              )}
              {currentView.practicalCompetitivenessEffect && (
                <p className="m-0 pt-1 text-xs leading-relaxed text-slate-700 break-words">
                  <span className="font-semibold text-[#0B1F3A]">Effect on political participation: </span>
                  {currentView.practicalCompetitivenessEffect}
                </p>
              )}
              {currentView.monitoringDomains.length > 0 && (
                <p className="m-0 pt-0.5 text-xs text-slate-500 leading-relaxed">
                  <span className="font-medium text-slate-600">Monitoring domains: </span>
                  {currentView.monitoringDomains.join(' · ')}
                </p>
              )}
            </section>

            {/* The Abia Test: Carried-Forward Clarity (NEVER blank "Supporting evidence (0)") */}
            {isCarriedForwardWithoutNewEvidence && (
              <section
                aria-label="Edition evidence status"
                className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-3 space-y-1.5"
              >
                <div className="text-xs font-semibold text-[#0B1F3A]">
                  No new evidence added in this edition
                </div>
                <p className="m-0 text-xs leading-relaxed text-slate-600">
                  {underlyingAssessmentDateLabel
                    ? `This ${currentView.classification.toLowerCase()} classification rests on AEO’s underlying assessment from ${underlyingAssessmentDateLabel} and remains in force because no verified development has altered conditions by ${evidenceCutoffLabel}.`
                    : `This ${currentView.classification.toLowerCase()} classification is carried forward from an earlier AEO assessment and remains in force as of ${evidenceCutoffLabel}.`}
                </p>
                {inheritedSupportingEvidence.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleTabSelect('evidence')}
                    className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[#134074] hover:text-[#0B1F3A] underline underline-offset-2 bg-transparent border-0 p-0 cursor-pointer"
                  >
                    Inspect earlier supporting sources ({inheritedSupportingEvidence.length}) →
                  </button>
                )}
              </section>
            )}

            {/* Separate Evidence Confidence & Institutional Response (Distinct from State Colour) */}
            <dl className="m-0 grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 text-xs">
              <div>
                <dt className="text-slate-500 font-medium">Evidence confidence</dt>
                <dd className="m-0 mt-0.5 font-semibold text-[#0B1F3A]">
                  {currentView.confidenceLabel}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500 font-medium">Institutional response</dt>
                <dd className="m-0 mt-0.5 font-semibold text-[#0B1F3A]">
                  {institutionalResponse.received
                    ? 'Reply received'
                    : institutionalResponse.requested
                      ? 'Requested'
                      : institutionalResponse.rightOfResponseStatusLabel}
                </dd>
              </div>
            </dl>

            {/* Clean Action Links (Evidence · History · Share) */}
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleTabSelect('evidence')}
                className="min-h-[44px] px-3.5 py-2 rounded-lg bg-[#0B1F3A] hover:bg-[#132B4F] text-white text-xs font-semibold border-0 cursor-pointer transition-colors"
              >
                {totalEvidenceCount > 0
                  ? `Examine evidence (${totalEvidenceCount})`
                  : totalIncidentCount > 0
                    ? `View incident record (${totalIncidentCount})`
                    : 'Examine evidence record'}
              </button>
              <button
                type="button"
                onClick={() => handleTabSelect('history')}
                className="min-h-[44px] px-3.5 py-2 rounded-lg bg-white hover:bg-slate-50 text-[#0B1F3A] border border-slate-300 text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 transition-colors"
              >
                <History className="w-3.5 h-3.5" aria-hidden="true" />
                <span>State history</span>
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: EVIDENCE — SOURCES, DATES, VERIFIED VS DISPUTED, REMEDIES & INCIDENT TIMELINE */}
        {activeTab === 'evidence' && (
          <div className="space-y-4">
            {/* Evidence Confidence Banner (explicitly separate from state colour) */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pb-2 border-b border-slate-100">
              <span>
                Evidence confidence:{' '}
                <strong className="text-[#0B1F3A]">{currentView.confidenceLabel}</strong>
              </span>
              <span className="tabular-nums">Edition cut-off: {evidenceCutoffLabel}</span>
            </div>

            {/* Carried-forward header when showing earlier evidence */}
            {isCarriedForwardWithoutNewEvidence && (
              <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-700 leading-relaxed">
                <strong className="text-[#0B1F3A]">No new evidence added in this edition.</strong>{' '}
                {inheritedSupportingEvidence.length > 0
                  ? `Showing the verified sources from ${
                      underlyingAssessmentDateLabel
                        ? `the ${underlyingAssessmentDateLabel} assessment`
                        : 'AEO’s earlier assessment'
                    } on which this classification rests.`
                  : underlyingAssessmentDateLabel
                    ? `This classification is carried forward from ${underlyingAssessmentDateLabel}. Full itemised source cards for that earlier period are being digitised into the public evidence register.`
                    : 'This classification is carried forward from an earlier AEO edition.'}
                {underlyingPublicationId && (
                  <button
                    type="button"
                    onClick={() => onSelectHistoricalEdition(underlyingPublicationId)}
                    className="ml-1.5 font-semibold text-[#134074] hover:text-[#0B1F3A] underline underline-offset-2 bg-transparent border-0 p-0 cursor-pointer"
                  >
                    Open {underlyingAssessmentDateLabel || 'earlier'} map
                  </button>
                )}
              </div>
            )}

            {/* Supporting Evidence Sources */}
            {effectiveSupportingEvidence.length > 0 ? (
              <div className="space-y-3.5">
                {effectiveSupportingEvidence.map((ev) =>
                  renderEvidenceCard(ev, !hasNewEvidenceInEdition)
                )}
              </div>
            ) : !isCarriedForwardWithoutNewEvidence ? (
              <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-3 text-xs text-slate-600 leading-relaxed">
                {currentView.classification === 'Insufficient evidence'
                  ? `No verified public evidence is recorded for ${stateName} in this edition. ${INSUFFICIENT_EVIDENCE_DISCLAIMER}`
                  : `The approved assessment rationale for ${stateName} is shown on the Why this colour tab. Individual source citations for this edition have not yet been published separately to the evidence register.`}
              </div>
            ) : null}

            {/* Incident Chronology & Remedies (e.g., Benue obstruction -> police response -> access restored) */}
            {effectiveIncidents.length > 0 && (
              <section aria-label="Incident timeline" className="pt-3 border-t border-slate-200 space-y-3">
                <h3 className="m-0 text-xs font-bold uppercase tracking-wider text-slate-500">
                  Incident sequence & follow-up
                </h3>
                {effectiveIncidents.map((inc) => (
                  <div
                    key={inc.id}
                    className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5"
                  >
                    <div className="space-y-0.5">
                      <div className="text-xs text-slate-500 tabular-nums">
                        First recorded: {inc.firstReportedDateDisplay || inc.firstReportedDate}
                        {inc.researchStatusLabel ? ` · ${inc.researchStatusLabel}` : ''}
                      </div>
                      {inc.monitoringDomain && (
                        <div className="text-[11px] font-medium text-slate-500">
                          Domain: {inc.monitoringDomain}
                        </div>
                      )}
                      <h4 className="m-0 text-sm font-semibold text-[#0B1F3A] leading-snug">
                        {inc.title}
                      </h4>
                      <p className="m-0 text-xs text-slate-700 leading-relaxed">{inc.summary}</p>
                      {inc.practicalEffect && (
                        <p className="m-0 pt-0.5 text-xs text-slate-700 leading-relaxed">
                          <span className="font-semibold text-[#0B1F3A]">Effect on political participation: </span>
                          {inc.practicalEffect}
                        </p>
                      )}
                    </div>

                    {inc.developments.length > 0 && (
                      <ol className="m-0 pl-4 space-y-2.5 border-t border-slate-100 pt-2.5 list-decimal">
                        {inc.developments.map((dev) => (
                          <li key={dev.id} className="text-xs text-slate-700 space-y-0.5 pl-1">
                            <div className="font-semibold text-[#0B1F3A]">
                              <span className="tabular-nums text-slate-500 font-medium">
                                {dev.developmentDateDisplay || dev.developmentDate}
                              </span>
                              {' — '}
                              {dev.title}
                              {dev.developmentType && (
                                <span className="ml-1.5 text-[11px] font-medium text-slate-600">
                                  ({dev.developmentType})
                                </span>
                              )}
                              {!dev.developmentType && dev.isRemedyOrFollowUp && (
                                <span className="ml-1.5 text-[11px] font-semibold text-emerald-800">
                                  (Follow-up / remedy)
                                </span>
                              )}
                            </div>
                            <p className="m-0 leading-relaxed">{dev.approvedDescription}</p>
                            {dev.sourceReferences.length > 0 && (
                              <div className="flex flex-wrap gap-x-3 gap-y-1 pt-0.5">
                                {dev.sourceReferences.map((sr, idx) =>
                                  sr.safeUrl ? (
                                    <a
                                      key={idx}
                                      href={sr.safeUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#134074] underline underline-offset-2 break-all"
                                    >
                                      <span>
                                        {sr.sourceName}
                                        {sr.dateDisplay ? ` (${sr.dateDisplay})` : ''}
                                      </span>
                                      <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    </a>
                                  ) : (
                                    <span key={idx} className="text-[11px] text-slate-500">
                                      {sr.sourceName}
                                      {sr.dateDisplay ? ` (${sr.dateDisplay})` : ''}
                                    </span>
                                  )
                                )}
                              </div>
                            )}
                          </li>
                        ))}
                      </ol>
                    )}
                  </div>
                ))}
              </section>
            )}
          </div>
        )}

        {/* TAB 3: STATE HISTORY — CHRONOLOGICAL EDITIONS WITH ONE-TAP DATE JUMP */}
        {activeTab === 'history' && (
          <div className="space-y-3">
            <p className="m-0 text-xs text-slate-600 leading-relaxed">
              Select any earlier edition to inspect {stateName}’s classification and evidence as published on that date.
            </p>
            <ul className="m-0 p-0 list-none divide-y divide-slate-200 border-t border-b border-slate-200">
              {historicalEditions.map((ed) => (
                <li
                  key={ed.publicationId}
                  className={`py-2.5 flex items-start justify-between gap-3 ${
                    ed.isSelected ? 'bg-slate-50/90 -mx-2 px-2 rounded-md' : ''
                  }`}
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span
                        aria-hidden="true"
                        className="w-3 h-3 rounded-[2px] border border-slate-900/20 shrink-0 inline-block"
                        style={{ backgroundColor: ed.hex }}
                      />
                      <span className="text-xs font-semibold text-[#0B1F3A]">
                        {ed.classification}
                      </span>
                      <span className="text-xs text-slate-500 tabular-nums">
                        · {ed.reportingPeriodLabel}
                      </span>
                    </div>
                    {ed.hasApprovedFinding && (
                      <p className="m-0 text-xs text-slate-600 line-clamp-2 leading-relaxed">
                        {ed.keyFindingPreview}
                      </p>
                    )}
                  </div>
                  {ed.isSelected ? (
                    <span className="shrink-0 text-[11px] font-semibold text-[#0B1F3A] py-1">
                      Viewing
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onSelectHistoricalEdition(ed.publicationId)}
                      className="shrink-0 min-h-[36px] px-2.5 text-xs font-semibold text-[#134074] hover:text-[#0B1F3A] hover:bg-slate-100 rounded bg-transparent border border-slate-200 cursor-pointer whitespace-nowrap"
                    >
                      View date
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </aside>
  );
};

export default DcmStatePopupModal;
