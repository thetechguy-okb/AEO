import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Check, Copy, Eye, EyeOff, Radio } from 'lucide-react';
import { DCM_GEO } from '../data/dcmGeoData';
import { useCMS } from '../context/CMSContext';
import { INITIAL_DCM_PUBLICATIONS } from '../data/dcmInitialData';
import {
  DcmEvidenceRecord,
  DcmIncidentDevelopment,
  DcmIncidentRecord,
  DcmPublication
} from '../types/dcm';
import {
  buildCanonicalPublicationView,
  DCM_CANONICAL_CODES,
  DCM_CANONICAL_PALETTE,
  resolveJurisdictionMeta,
  resolvePublicDcmPublications
} from '../utils/dcmConsistency';
import { resolveDcmPermalink } from '../utils/dcmArchive';
import { resolveStateAssessmentPanelData } from '../utils/dcmEvidence';
import { buildUnifiedPublicationOptions } from '../utils/dcmMobile';
import { buildBroadcastMapUrl } from '../utils/dcmWeeklyBrief';

const COLOUR_NAME_BY_CODE: Record<string, string> = {
  G: 'Green',
  A: 'Amber',
  O: 'Orange',
  R: 'Red',
  X: 'Grey',
  U: 'Unavailable'
};

const SMALL_LABEL_STATES = new Set([
  'Anambra',
  'Imo',
  'Abia',
  'Ebonyi',
  'Lagos',
  'Rivers',
  'Bayelsa',
  'Akwa Ibom',
  'Enugu',
  'FCT',
  'Ekiti',
  'Osun'
]);

function navigateInApp(to: string) {
  if (typeof window === 'undefined') return;
  window.history.pushState({}, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}

export interface DcmBroadcastMapCanvasProps {
  publications: DcmPublication[];
  evidenceRecords: DcmEvidenceRecord[];
  incidentRecords: DcmIncidentRecord[];
  developmentRecords: DcmIncidentDevelopment[];
  initialSearch?: string;
}

/**
 * Broadcast-ready ClearPath ("Electoral Matters on ClearPath") Map View.
 * Driven strictly from the same canonical published DCM records as the public map —
 * zero duplicated evidence or separate classification state.
 */
export const DcmBroadcastMapCanvas: React.FC<DcmBroadcastMapCanvasProps> = ({
  publications,
  evidenceRecords,
  incidentRecords,
  developmentRecords,
  initialSearch
}) => {
  const publishedAsc = useMemo(
    () => resolvePublicDcmPublications(publications, INITIAL_DCM_PUBLICATIONS),
    [publications]
  );

  const searchStr =
    initialSearch !== undefined
      ? initialSearch
      : typeof window !== 'undefined'
        ? window.location.search
        : '';

  const initialResolution = useMemo(
    () => resolveDcmPermalink(publishedAsc, searchStr),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const [selectedPubId, setSelectedPubId] = useState<string>(() => {
    if (initialResolution.activePublication) return initialResolution.activePublication.id;
    return publishedAsc[publishedAsc.length - 1]?.id || '';
  });

  const [selectedStateName, setSelectedStateName] = useState<string>(() => {
    return initialResolution.selectedStateName || 'Abia';
  });

  const [showLabels, setShowLabels] = useState<boolean>(true);
  const [cleanCaptureMode, setCleanCaptureMode] = useState<boolean>(false);
  const [copiedUrl, setCopiedUrl] = useState<boolean>(false);

  // Sync valid publication ID if live Firestore loads after initial render
  useEffect(() => {
    if (publishedAsc.length === 0) return;
    if (!selectedPubId || !publishedAsc.some((p) => p.id === selectedPubId)) {
      const res = resolveDcmPermalink(publishedAsc, searchStr);
      setSelectedPubId(res.activePublication?.id || publishedAsc[publishedAsc.length - 1].id);
      if (res.selectedStateName) {
        setSelectedStateName(res.selectedStateName);
      }
    }
  }, [publishedAsc, selectedPubId, searchStr]);

  // Press Escape to exit clean capture mode cleanly
  useEffect(() => {
    if (!cleanCaptureMode || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCleanCaptureMode(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [cleanCaptureMode]);

  const activeIndex = useMemo(() => {
    const idx = publishedAsc.findIndex((p) => p.id === selectedPubId);
    return idx >= 0 ? idx : Math.max(0, publishedAsc.length - 1);
  }, [publishedAsc, selectedPubId]);

  const activePub = publishedAsc[activeIndex] || null;
  const previousPub = activeIndex > 0 ? publishedAsc[activeIndex - 1] : null;
  const canonicalView = useMemo(
    () => (activePub ? buildCanonicalPublicationView(activePub) : null),
    [activePub]
  );

  const pubOptions = useMemo(
    () => buildUnifiedPublicationOptions(publishedAsc),
    [publishedAsc]
  );

  const stateNamesSorted = useMemo(
    () => DCM_GEO.states.map((s) => s.name).sort((a, b) => a.localeCompare(b)),
    []
  );

  const panelData = useMemo(() => {
    if (!activePub || !selectedStateName) return null;
    return resolveStateAssessmentPanelData({
      selectedPub: activePub,
      previousPub,
      allPublishedSortedAsc: publishedAsc,
      stateKey: selectedStateName,
      evidenceRecords,
      incidentRecords,
      developmentRecords
    });
  }, [
    activePub,
    previousPub,
    publishedAsc,
    selectedStateName,
    evidenceRecords,
    incidentRecords,
    developmentRecords
  ]);

  const broadcastPermalink = useMemo(
    () =>
      buildBroadcastMapUrl({
        publication: activePub,
        stateName: selectedStateName
      }),
    [activePub, selectedStateName]
  );

  const syncBroadcastUrl = (pub: DcmPublication | null, stateName: string) => {
    if (typeof window === 'undefined' || !pub) return;
    const rel = buildBroadcastMapUrl({
      publication: pub,
      stateName,
      relative: true
    });
    window.history.replaceState({}, '', rel);
  };

  const handleSelectPub = (pubId: string) => {
    setSelectedPubId(pubId);
    const nextPub = publishedAsc.find((p) => p.id === pubId) || null;
    syncBroadcastUrl(nextPub, selectedStateName);
  };

  const handleSelectState = (stateName: string) => {
    const normalized = resolveJurisdictionMeta(stateName)?.name || stateName;
    setSelectedStateName(normalized);
    syncBroadcastUrl(activePub, normalized);
  };

  const handleCopyBroadcastLink = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(broadcastPermalink);
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 2500);
      }
    } catch {
      // Clipboard blocked
    }
  };

  const renderedShapes = useMemo(() => {
    if (!canonicalView) return [];
    return DCM_GEO.states
      .map((s) => {
        const st = canonicalView.statesByMapName[s.name];
        const code = st?.code || 'U';
        const palette = DCM_CANONICAL_PALETTE[code] || DCM_CANONICAL_PALETTE.U;
        const isSel = s.name === selectedStateName;
        return {
          ...s,
          code,
          fill: palette.hex,
          classification: palette.name,
          isSel,
          rank: isSel ? 2 : 0
        };
      })
      .sort((a, b) => a.rank - b.rank);
  }, [canonicalView, selectedStateName]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { G: 0, A: 0, O: 0, R: 0, X: 0 };
    for (const s of renderedShapes) {
      if (s.code in counts) counts[s.code] += 1;
    }
    return counts;
  }, [renderedShapes]);

  const selectedView = panelData?.currentView || null;
  const selectedColourName = selectedView ? COLOUR_NAME_BY_CODE[selectedView.code] || 'Grey' : 'Grey';

  return (
    <div
      className="min-h-screen bg-[#0B1F3A] text-white flex flex-col"
      style={{
        fontFamily: "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
      }}
      data-testid="dcm-broadcast-map-view"
    >
      {/* Discreet Producer Controls Toolbar (Toggleable for Clean Broadcast Capture) */}
      {!cleanCaptureMode ? (
        <div className="bg-[#071528] border-b border-[#1E3A5F] px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <a
              href="/democratic-competitiveness-map"
              onClick={(e) => {
                e.preventDefault();
                navigateInApp('/democratic-competitiveness-map');
              }}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-2.5 rounded-md bg-white/10 hover:bg-white/15 text-white font-semibold whitespace-nowrap transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Public Map</span>
            </a>

            <span className="inline-flex items-center gap-1.5 font-semibold text-slate-200 whitespace-nowrap">
              <Radio className="w-3.5 h-3.5 text-slate-300" aria-hidden="true" />
              <span>Broadcast View — Electoral Matters on ClearPath</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="broadcast-edition-select">
              Select published edition
            </label>
            <select
              id="broadcast-edition-select"
              value={activePub?.id || ''}
              onChange={(e) => handleSelectPub(e.target.value)}
              className="min-h-[38px] px-2.5 py-1.5 rounded-md bg-white text-[#0B1F3A] font-medium text-xs border-0"
            >
              {pubOptions.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <label className="sr-only" htmlFor="broadcast-state-select">
              Select state
            </label>
            <select
              id="broadcast-state-select"
              value={selectedStateName}
              onChange={(e) => handleSelectState(e.target.value)}
              className="min-h-[38px] px-2.5 py-1.5 rounded-md bg-white text-[#0B1F3A] font-semibold text-xs border-0"
            >
              {stateNamesSorted.map((st) => (
                <option key={st} value={st}>
                  {st === 'FCT' ? 'FCT (Abuja)' : st}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setShowLabels((prev) => !prev)}
              className="min-h-[38px] px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer whitespace-nowrap"
            >
              {showLabels ? 'Labels: On' : 'Labels: Off'}
            </button>

            <button
              type="button"
              onClick={handleCopyBroadcastLink}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white font-semibold cursor-pointer whitespace-nowrap"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{copiedUrl ? 'Copied' : 'Copy link'}</span>
            </button>

            <button
              type="button"
              onClick={() => setCleanCaptureMode(true)}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-md bg-white text-[#0B1F3A] hover:bg-slate-100 font-semibold cursor-pointer whitespace-nowrap"
            >
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Hide controls for broadcast</span>
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setCleanCaptureMode(false)}
          title="Show producer controls (Esc)"
          className="fixed top-3 right-3 z-50 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#0B1F3A]/85 hover:bg-[#0B1F3A] text-white/90 text-xs font-medium border border-white/20 cursor-pointer opacity-35 hover:opacity-100 transition-opacity"
        >
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Controls</span>
        </button>
      )}

      {/* Main 16:9-Friendly Broadcast Canvas */}
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6 lg:p-8">
        <div className="w-full max-w-[1360px] bg-white text-[#0B1F3A] rounded-2xl overflow-hidden shadow-2xl border border-white/15 grid grid-cols-1 lg:grid-cols-12">
          {/* Left 7 Columns: Clean High-Contrast Map Frame */}
          <div className="lg:col-span-7 bg-white p-5 sm:p-7 flex flex-col justify-between gap-4 border-b lg:border-b-0 lg:border-r border-slate-200">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="m-0 text-xs font-semibold text-[#134074] tracking-wide uppercase">
                  Athena Election Observatory
                </p>
                <h1 className="m-0 text-xl sm:text-2xl font-bold text-[#0B1F3A] tracking-tight">
                  Democratic Competitiveness Map
                </h1>
              </div>
              {canonicalView && (
                <div className="text-right text-xs sm:text-sm text-slate-600 tabular-nums">
                  <span className="font-semibold text-[#0B1F3A] block">
                    {canonicalView.meta.periodLabel}
                  </span>
                  <span className="text-xs text-slate-500">
                    Cut-off: {canonicalView.meta.evidenceCutoffLabel}
                  </span>
                </div>
              )}
            </div>

            {/* Nigeria SVG Map — Zero Wash-Out, Bold Double Outline on Selected State */}
            <div className="w-full flex items-center justify-center">
              <svg
                viewBox="0 0 760 617"
                role="img"
                aria-label={`Broadcast Democratic Competitiveness Map — ${selectedStateName}`}
                className="w-full max-h-[540px] h-auto block"
              >
                <g>
                  {renderedShapes.map((s) => (
                    <g
                      key={s.name}
                      onClick={() => handleSelectState(s.name)}
                      style={{ cursor: 'pointer' }}
                    >
                      <title>{`${s.name}: ${s.classification}`}</title>
                      <path
                        d={s.d}
                        fill={s.fill}
                        fillOpacity={1}
                        stroke={s.isSel ? '#0B1F3A' : '#1E293B'}
                        strokeWidth={s.isSel ? 6 : 1}
                        strokeLinejoin="round"
                      />
                      {s.isSel && (
                        <path
                          d={s.d}
                          fill="none"
                          stroke="#FFFFFF"
                          strokeWidth={2.4}
                          strokeLinejoin="round"
                          pointerEvents="none"
                        />
                      )}
                    </g>
                  ))}
                </g>

                {showLabels && (
                  <g pointerEvents="none">
                    {DCM_GEO.states.map((s) => {
                      const isSel = s.name === selectedStateName;
                      const isSmall = SMALL_LABEL_STATES.has(s.name);
                      return (
                        <text
                          key={`b-lbl-${s.name}`}
                          x={s.cx}
                          y={s.cy}
                          textAnchor="middle"
                          dominantBaseline="central"
                          style={{
                            fontSize: isSel
                              ? isSmall
                                ? '12px'
                                : '14px'
                              : isSmall
                                ? '9.2px'
                                : '11px',
                            fontWeight: isSel ? 800 : 600,
                            fill: '#0B1F3A',
                            paintOrder: 'stroke',
                            stroke: '#FFFFFF',
                            strokeWidth: isSel ? '4.2px' : '3px',
                            strokeLinejoin: 'round',
                            userSelect: 'none'
                          }}
                        >
                          {s.name}
                        </text>
                      );
                    })}
                  </g>
                )}
              </svg>
            </div>

            {/* Approved 5-Colour Legend Bar */}
            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                {DCM_CANONICAL_CODES.map((code) => {
                  const p = DCM_CANONICAL_PALETTE[code];
                  return (
                    <span key={code} className="inline-flex items-center gap-1.5 text-[#0B1F3A]">
                      <span
                        aria-hidden="true"
                        className="w-3.5 h-3.5 rounded-[3px] border border-slate-900/20 inline-block"
                        style={{ backgroundColor: p.hex }}
                      />
                      <strong className="font-semibold">{COLOUR_NAME_BY_CODE[code]}:</strong>
                      <span>{p.name}</span>
                      <span className="text-slate-500 tabular-nums">({categoryCounts[code] ?? 0})</span>
                    </span>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right 5 Columns: Broadcast State Slate (AEO Navy & Crisp White) */}
          <div className="lg:col-span-5 bg-[#0B1F3A] text-white p-6 sm:p-8 flex flex-col justify-between gap-6">
            {panelData && selectedView ? (
              <div className="space-y-6">
                {/* State Identity */}
                <div className="space-y-1 pb-5 border-b border-white/15">
                  <p className="m-0 text-xs font-semibold text-slate-300 uppercase tracking-wider">
                    Selected Jurisdiction · {selectedView.zone}
                  </p>
                  <h2 className="m-0 text-3xl sm:text-4xl font-bold tracking-tight text-white">
                    {selectedView.mapName === 'FCT' ? 'FCT (Abuja)' : selectedView.mapName}
                  </h2>
                </div>

                {/* Large Legible Classification Readout (Colour + Written Label) */}
                <div className="bg-white text-[#0B1F3A] rounded-xl p-5 space-y-2.5">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Approved AEO Classification
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      aria-hidden="true"
                      className="w-7 h-7 rounded-md border border-slate-900/20 shrink-0"
                      style={{ backgroundColor: selectedView.hex }}
                    />
                    <div>
                      <div className="text-xl sm:text-2xl font-bold leading-tight text-[#0B1F3A]">
                        {selectedView.classification}
                      </div>
                      <div className="text-xs font-medium text-slate-600">
                        {selectedColourName} classification
                      </div>
                    </div>
                  </div>
                  <div className="pt-2 border-t border-slate-200 text-xs font-semibold text-[#134074]">
                    {panelData.movementCategory === 'colour-change' && panelData.previousView
                      ? `Changed from ${panelData.previousView.classification} to ${selectedView.classification}`
                      : panelData.movementCategory === 'first-assessment'
                        ? 'First published assessment'
                        : panelData.movementCategory === 'new-evidence-no-change'
                          ? 'New evidence added (colour unchanged)'
                          : panelData.movementCategory === 'correction'
                            ? 'Editorial correction (not a change in political conditions)'
                            : panelData.movementCategory === 'insufficient-evidence'
                              ? 'Insufficient evidence'
                              : 'Carried forward (unchanged)'}
                  </div>
                </div>

                {/* Why This Colour? */}
                <div className="space-y-2">
                  <h3 className="m-0 text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Why this colour
                  </h3>
                  <p className="m-0 text-sm sm:text-base text-slate-100 leading-relaxed">
                    {panelData.approvedChangeOrRetentionReason}
                  </p>
                  {!panelData.hasNewEvidenceInEdition && panelData.movementCategory === 'carried-forward' && (
                    <p className="m-0 text-xs text-slate-300 pt-1">
                      No new evidence added in this edition
                      {panelData.underlyingAssessmentDateLabel
                        ? ` · Underlying assessment: ${panelData.underlyingAssessmentDateLabel}`
                        : ''}
                    </p>
                  )}
                </div>

                {/* Verified Evidence & Date Metadata */}
                <dl className="grid grid-cols-2 gap-4 pt-4 border-t border-white/15 text-xs">
                  <div>
                    <dt className="text-slate-400">Edition Date</dt>
                    <dd className="m-0 mt-0.5 font-semibold text-white tabular-nums">
                      {canonicalView?.meta.periodLabel}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-400">Supporting Evidence</dt>
                    <dd className="m-0 mt-0.5 font-semibold text-white tabular-nums">
                      {panelData.effectiveSupportingEvidence.length} verified{' '}
                      {panelData.effectiveSupportingEvidence.length === 1 ? 'record' : 'records'}
                    </dd>
                  </div>
                </dl>
              </div>
            ) : (
              <div className="text-sm text-slate-300">
                Select a state on the map to display its broadcast slate.
              </div>
            )}

            {/* Mandatory Broadcast Source Credit Footer */}
            <footer className="pt-5 border-t border-white/20 space-y-1">
              <p className="m-0 text-xs sm:text-sm font-semibold text-white">
                Source: Athena Election Observatory (AEO) — Democratic Competitiveness Map
              </p>
              <p className="m-0 text-xs text-slate-300 tabular-nums">
                {canonicalView?.meta.evidenceCutoffLabel} · Grey indicates insufficient evidence, not open conditions.
              </p>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
};

export const DcmBroadcastMapView: React.FC = () => {
  const { dcmPublications, dcmEvidence, dcmIncidents, dcmIncidentDevelopments } = useCMS();
  return (
    <DcmBroadcastMapCanvas
      publications={dcmPublications}
      evidenceRecords={dcmEvidence}
      incidentRecords={dcmIncidents}
      developmentRecords={dcmIncidentDevelopments}
    />
  );
};

export default DcmBroadcastMapView;
