import React, { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  GitBranch,
  List,
  RotateCcw,
  Search,
  X
} from 'lucide-react';
import { DCM_GEO } from '../data/dcmGeoData';
import { useCMS } from '../context/CMSContext';
import { INITIAL_DCM_PUBLICATIONS } from '../data/dcmInitialData';
import { DcmPublication } from '../types/dcm';
import {
  buildCanonicalPublicationView,
  CanonicalPublicationView,
  CanonicalStateView,
  DCM_CANONICAL_CODES,
  DCM_CANONICAL_PALETTE,
  DCM_DIRECTION_LABELS,
  resolveJurisdictionMeta,
  resolvePublicDcmPublications,
  resolveSelectedPublication,
  TRANSPARENT_CARRIED_FORWARD_NO_NOTE,
  TRANSPARENT_MISSING_CLASSIFICATION_NOTE,
  TRANSPARENT_MISSING_EVIDENCE_NOTE
} from '../utils/dcmConsistency';
import { resolveStateAssessmentPanelData } from '../utils/dcmEvidence';
import { DcmArchiveSection } from './DcmArchiveSection';
import { DcmPopupTab, DcmStatePopupModal } from './DcmStatePopupModal';
import {
  buildUnifiedPublicationOptions,
  DailyDevelopmentItem,
  DCM_LEGEND_DEFINITIONS,
  INSUFFICIENT_EVIDENCE_DISCLAIMER,
  MAP_SELECTION_INSTRUCTION,
  resolveDailyDevelopments,
  resolveDailyUpdateBanner
} from '../utils/dcmMobile';
import {
  buildAbsoluteDcmPermalink,
  buildDcmPermalinkUrl,
  resolveDcmPermalink,
  resolvePublicationCorrectionChain
} from '../utils/dcmArchive';
import { buildBroadcastMapUrl } from '../utils/dcmWeeklyBrief';

// Classification Categories and Palette (sourced from canonical palette)
export const DCM_CAT: Record<string, { name: string; hex: string }> = {
  G: { name: DCM_CANONICAL_PALETTE.G.name, hex: DCM_CANONICAL_PALETTE.G.hex },
  A: { name: DCM_CANONICAL_PALETTE.A.name, hex: DCM_CANONICAL_PALETTE.A.hex },
  O: { name: DCM_CANONICAL_PALETTE.O.name, hex: DCM_CANONICAL_PALETTE.O.hex },
  R: { name: DCM_CANONICAL_PALETTE.R.name, hex: DCM_CANONICAL_PALETTE.R.hex },
  X: { name: DCM_CANONICAL_PALETTE.X.name, hex: DCM_CANONICAL_PALETTE.X.hex },
  U: { name: DCM_CANONICAL_PALETTE.U.name, hex: DCM_CANONICAL_PALETTE.U.hex }
};

export const DCM_ORDER = DCM_CANONICAL_CODES;

export const DCM_MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export interface DcmStateDetail {
  keyFinding?: string;
  confidence?: 'High' | 'Medium' | 'Low' | string;
  direction?: 'newly-classified' | 'deteriorating' | 'improving' | 'stable' | 'unchanged' | 'insufficient-basis' | string;
  rightOfResponse?: string;
  carriedForward?: boolean;
  lastSubstantiveReviewDate?: string;
}

export interface DcmPubItem {
  id: string;
  year: number;
  month: number;
  half: number;
  publicationFormat?: 'legacy-period' | 'daily';
  assessmentDate?: string;
  evidenceCutoffTimeWat?: string;
  evidenceCutoffDateTimeWat?: string;
  publishedAt?: string;
  isQuietDay?: boolean;
  carriedForwardAllStates?: boolean;
  pubTitle?: string;
  label: string;
  short: string;
  cutoff: string;
  method: string;
  revisions: string;
  summary?: string;
  changesSummary?: string;
  cls: Record<string, string>;
  details?: Record<string, DcmStateDetail>;
  canonicalView?: CanonicalPublicationView;
  rawPublication?: DcmPublication;
}

/**
 * Returns state display metadata strictly from the approved publication record.
 * Never fabricates direction from colour ranks, never fabricates confidence,
 * never substitutes generic classification descriptions for missing findings.
 */
export function getStateDetails(
  pub: DcmPubItem,
  _prevPub: DcmPubItem | null,
  stateName: string
): {
  code: string;
  hex: string;
  classification: string;
  isClassificationUnavailable: boolean;
  direction: string;
  rawDirection: string;
  confidence: string;
  keyFinding: string;
  hasApprovedFinding: boolean;
  rightOfResponse: string;
  carriedForward: boolean;
  lastSubstantiveReviewDate: string;
} {
  const canonical: CanonicalStateView | undefined = pub.canonicalView?.statesByMapName[stateName];
  if (canonical) {
    return {
      code: canonical.code,
      hex: canonical.hex,
      classification: canonical.classification,
      isClassificationUnavailable: canonical.isClassificationUnavailable,
      direction: canonical.directionLabel,
      rawDirection: canonical.rawDirection,
      confidence: canonical.confidenceLabel,
      keyFinding: canonical.keyFinding,
      hasApprovedFinding: canonical.hasApprovedFinding,
      rightOfResponse: canonical.rightOfResponseLabel,
      carriedForward: canonical.carriedForward,
      lastSubstantiveReviewDate: canonical.lastSubstantiveReviewDate
    };
  }

  const explicit = pub.details?.[stateName];
  const rawCode = pub.cls && pub.cls[stateName];
  const catCode = rawCode && DCM_CAT[rawCode] ? rawCode : 'U';
  const catObj = DCM_CAT[catCode] || DCM_CAT.U;
  const isUnavailable = catCode === 'U';
  const isCarriedForward = Boolean(explicit?.carriedForward);

  if (isUnavailable) {
    return {
      code: 'U',
      hex: DCM_CAT.U.hex,
      classification: DCM_CAT.U.name,
      isClassificationUnavailable: true,
      direction: 'Not recorded',
      rawDirection: '',
      confidence: 'Not recorded',
      keyFinding: TRANSPARENT_MISSING_CLASSIFICATION_NOTE,
      hasApprovedFinding: false,
      rightOfResponse: 'Not recorded',
      carriedForward: false,
      lastSubstantiveReviewDate: ''
    };
  }

  const rawDir = (explicit?.direction || '').trim();
  const directionLabel = rawDir
    ? (DCM_DIRECTION_LABELS[rawDir.toLowerCase()] || rawDir)
    : (isCarriedForward ? 'Carried forward (unchanged)' : 'Not specified');

  const confidence = (explicit?.confidence || '').trim() || 'Not specified';
  const approvedFinding = (explicit?.keyFinding || '').trim();
  const hasApprovedFinding = approvedFinding.length > 0;
  const keyFinding = hasApprovedFinding
    ? approvedFinding
    : (isCarriedForward ? TRANSPARENT_CARRIED_FORWARD_NO_NOTE : TRANSPARENT_MISSING_EVIDENCE_NOTE);

  return {
    code: catCode,
    hex: catObj.hex,
    classification: catObj.name,
    isClassificationUnavailable: false,
    direction: directionLabel,
    rawDirection: rawDir,
    confidence,
    keyFinding,
    hasApprovedFinding,
    rightOfResponse: (explicit?.rightOfResponse || '').trim() || 'Not specified',
    carriedForward: isCarriedForward,
    lastSubstantiveReviewDate: explicit?.lastSubstantiveReviewDate || ''
  };
}

// Small state label font size adjustment mapping
export const DCM_SMALL: Record<string, number> = {
  Anambra: 1,
  Imo: 1,
  Abia: 1,
  Ebonyi: 1,
  Lagos: 1,
  Rivers: 1,
  Bayelsa: 1,
  'Akwa Ibom': 1,
  Enugu: 1,
  FCT: 1,
  Ekiti: 1,
  Osun: 1
};

export const SECTORS = [
  { value: 'media', label: 'Media' },
  { value: 'cso', label: 'Civil society organisation' },
  { value: 'research', label: 'Academic or research institution' },
  { value: 'partner', label: 'Development partner or diplomatic mission' },
  { value: 'private', label: 'Private sector' },
  { value: 'party', label: 'Political party, candidate or campaign' },
  { value: 'government', label: 'Government or public institution' },
  { value: 'individual', label: 'Individual or other' }
];

const COLOUR_NAME_BY_CODE: Record<string, string> = {
  G: 'Green',
  A: 'Amber',
  O: 'Orange',
  R: 'Red',
  X: 'Grey'
};

export interface DcmPreviewProps {
  isEmbedded?: boolean;
  hideAside?: boolean;
}

export const DcmPreview: React.FC<DcmPreviewProps> = ({ isEmbedded = false, hideAside = false }) => {
  const {
    dcmPublications,
    dcmEvidence,
    dcmIncidents,
    dcmIncidentDevelopments,
    dcmArchiveError,
    retryDcmArchiveQueries,
    loadDcmPublicationById,
    loadDcmArchiveMonth,
    loadDcmStateEvidence
  } = useCMS();

  const isStandaloneUrlMode = !isEmbedded && !hideAside;

  // Single canonical source of strictly published DCM editions (daily + legacy) sorted chronologically ascending
  const publishedCanonical: DcmPublication[] = useMemo(() => {
    return resolvePublicDcmPublications(dcmPublications, INITIAL_DCM_PUBLICATIONS);
  }, [dcmPublications]);

  // Project each canonical publication through buildCanonicalPublicationView so map, pop-up,
  // search, legend, and daily developments all share the exact same approved publication snapshot.
  const allPubs: DcmPubItem[] = useMemo(() => {
    return publishedCanonical.map((pub) => {
      const view = buildCanonicalPublicationView(pub);
      const clsMap: Record<string, string> = {};
      const detailsMap: Record<string, DcmStateDetail> = {};

      for (const st of view.stateList) {
        clsMap[st.mapName] = st.code;
        detailsMap[st.mapName] = {
          keyFinding: st.hasApprovedFinding ? st.keyFinding : '',
          confidence: st.hasApprovedConfidence ? st.confidenceLabel : '',
          direction: st.hasApprovedDirection ? st.rawDirection : '',
          rightOfResponse: st.rightOfResponseLabel !== 'Not specified' ? st.rightOfResponseLabel : '',
          carriedForward: st.carriedForward,
          lastSubstantiveReviewDate: st.lastSubstantiveReviewDate
        };
      }

      return {
        id: pub.id,
        year: view.meta.year,
        month: view.meta.month - 1,
        half: view.meta.periodIndex === 1 ? 0 : 1,
        publicationFormat: view.meta.isDaily ? 'daily' : 'legacy-period',
        assessmentDate: pub.assessmentDate,
        evidenceCutoffTimeWat: pub.evidenceCutoffTimeWat,
        evidenceCutoffDateTimeWat: pub.evidenceCutoffDateTimeWat,
        publishedAt: pub.publishedAt,
        isQuietDay: view.meta.isQuietDay,
        carriedForwardAllStates: Boolean(pub.carriedForwardAllStates),
        pubTitle: view.meta.title,
        label: view.meta.periodLabel,
        short: view.meta.periodLabel,
        cutoff: view.meta.evidenceCutoffLabel,
        method: view.meta.methodologyVersion,
        revisions: view.meta.revisionNote || 'none',
        summary: pub.summary || '',
        changesSummary: pub.changesSummary || '',
        cls: clsMap,
        details: detailsMap,
        canonicalView: view,
        rawPublication: pub
      };
    });
  }, [publishedCanonical]);

  // Initial URL permalink resolution (standalone DCM page only)
  const initialUrlResolution = useMemo(() => {
    if (!isStandaloneUrlMode || typeof window === 'undefined') return null;
    return resolveDcmPermalink(publishedCanonical, window.location.search, {
      allowOnDemandFetchForUnknownId: true
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Stable publication ID selection (never silently jumps a manually chosen or URL-pinned historical edition to latest)
  const [selectedPubId, setSelectedPubId] = useState<string | null>(() => {
    if (initialUrlResolution?.requiresOnDemandFetchId) {
      return initialUrlResolution.requiresOnDemandFetchId;
    }
    if (initialUrlResolution?.isPermalinkLocked && initialUrlResolution.activePublication) {
      return initialUrlResolution.activePublication.id;
    }
    const latest = publishedCanonical[publishedCanonical.length - 1];
    return latest ? latest.id : null;
  });
  const [hasManualSelection, setHasManualSelection] = useState<boolean>(() =>
    Boolean(initialUrlResolution?.isPermalinkLocked)
  );
  const [permalinkNotice, setPermalinkNotice] = useState<{
    message: string;
    tone: 'warning' | 'info';
  } | null>(() =>
    initialUrlResolution?.notice && initialUrlResolution.noticeTone !== 'none'
      ? { message: initialUrlResolution.notice, tone: initialUrlResolution.noticeTone }
      : null
  );

  const fetchedDeepIdsRef = useRef<Set<string>>(new Set());
  const fetchedStateEvidenceRef = useRef<Set<string>>(new Set());
  const isApplyingPopstateRef = useRef<boolean>(false);
  const hasHydratedUrlAfterLoadRef = useRef<boolean>(false);

  // Selected state on map/search (normalized across all 36 states + FCT when specified in URL)
  const [sel, setSel] = useState<string | null>(() => {
    if (initialUrlResolution?.selectedStateName) {
      return initialUrlResolution.selectedStateName;
    }
    if (typeof window !== 'undefined' && !isStandaloneUrlMode) {
      const params = new URLSearchParams(window.location.search);
      const st = params.get('state');
      if (st) return resolveJurisdictionMeta(st)?.name || null;
    }
    return null;
  });

  // Tab to open when the one-tap state pop-up opens ('overview' on map/search tap, 'evidence' on daily development tap)
  const [popupInitialTab, setPopupInitialTab] = useState<DcmPopupTab>('overview');

  // On-demand fetch for deep historical permalinks not in the initial bounded window
  useEffect(() => {
    if (!isStandaloneUrlMode || typeof window === 'undefined') return;
    const res = resolveDcmPermalink(publishedCanonical, window.location.search, {
      allowOnDemandFetchForUnknownId: true
    });

    if (res.requiresOnDemandFetchId && !fetchedDeepIdsRef.current.has(res.requiresOnDemandFetchId)) {
      const targetId = res.requiresOnDemandFetchId;
      fetchedDeepIdsRef.current.add(targetId);
      loadDcmPublicationById(targetId).then((loaded) => {
        if (loaded) {
          setHasManualSelection(true);
          setSelectedPubId(loaded.id);
          setPermalinkNotice(null);
        } else {
          const fallbackRes = resolveDcmPermalink(publishedCanonical, window.location.search, {
            allowOnDemandFetchForUnknownId: false
          });
          setHasManualSelection(false);
          if (fallbackRes.activePublication) {
            setSelectedPubId(fallbackRes.activePublication.id);
          }
          if (fallbackRes.notice && fallbackRes.noticeTone !== 'none') {
            setPermalinkNotice({ message: fallbackRes.notice, tone: fallbackRes.noticeTone });
          }
        }
      });
      return;
    }

    if (!hasHydratedUrlAfterLoadRef.current && res.parsed.hasAnyDcmParam) {
      if (res.isPermalinkLocked && res.activePublication) {
        hasHydratedUrlAfterLoadRef.current = true;
        setHasManualSelection(true);
        setSelectedPubId(res.activePublication.id);
        if (res.selectedStateName) setSel(res.selectedStateName);
        if (res.notice && res.noticeTone !== 'none') {
          setPermalinkNotice({ message: res.notice, tone: res.noticeTone });
        } else {
          setPermalinkNotice(null);
        }
      } else if (res.notice && res.noticeTone !== 'none') {
        setPermalinkNotice({ message: res.notice, tone: res.noticeTone });
      }
    }
  }, [isStandaloneUrlMode, publishedCanonical, loadDcmPublicationById]);

  // Sync default selection to the latest released edition ONLY on homepage (hideAside) or before manual/permalink lock
  useEffect(() => {
    if (publishedCanonical.length === 0) return;
    const latestId = publishedCanonical[publishedCanonical.length - 1].id;
    const selectionStillExists = Boolean(selectedPubId && publishedCanonical.some((p) => p.id === selectedPubId));
    const isPendingOnDemandFetch = Boolean(
      selectedPubId && fetchedDeepIdsRef.current.has(selectedPubId) && !selectionStillExists
    );
    if (hideAside || !hasManualSelection || (!selectionStillExists && !isPendingOnDemandFetch)) {
      if (selectedPubId !== latestId) {
        setSelectedPubId(latestId);
      }
    }
  }, [hideAside, hasManualSelection, publishedCanonical, selectedPubId]);

  // Trigger on-demand state-scoped evidence fetch whenever a state is selected
  useEffect(() => {
    if (!sel) return;
    const meta = resolveJurisdictionMeta(sel);
    if (!meta || fetchedStateEvidenceRef.current.has(meta.code)) return;
    fetchedStateEvidenceRef.current.add(meta.code);
    loadDcmStateEvidence(meta.code).catch(() => {});
  }, [sel, loadDcmStateEvidence]);

  // Synchronise browser address bar cleanly preserving unrelated query parameters
  const syncBrowserUrl = useCallback(
    (pub: DcmPublication | null | undefined, stateName: string | null) => {
      if (!isStandaloneUrlMode || typeof window === 'undefined' || !pub) return;
      if (isApplyingPopstateRef.current) return;

      const nextUrl = buildDcmPermalinkUrl({
        publication: pub,
        stateName,
        pathname: window.location.pathname,
        existingSearch: window.location.search
      });
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (nextUrl !== currentUrl) {
        window.history.pushState({ dcmPubId: pub.id, dcmState: stateName }, '', nextUrl);
      }
    },
    [isStandaloneUrlMode]
  );

  // Handle browser Back / Forward navigation cleanly
  useEffect(() => {
    if (!isStandaloneUrlMode || typeof window === 'undefined') return;

    const handlePopState = () => {
      isApplyingPopstateRef.current = true;
      const res = resolveDcmPermalink(publishedCanonical, window.location.search, {
        allowOnDemandFetchForUnknownId: false
      });
      if (res.activePublication) {
        setSelectedPubId(res.activePublication.id);
      }
      setHasManualSelection(res.isPermalinkLocked);
      setSel(res.selectedStateName);
      setPermalinkNotice(
        res.notice && res.noticeTone !== 'none'
          ? { message: res.notice, tone: res.noticeTone }
          : null
      );
      setTimeout(() => {
        isApplyingPopstateRef.current = false;
      }, 0);
    };

    window.addEventListener('popstate', handlePopState);
    return () => {
      window.removeEventListener('popstate', handlePopState);
    };
  }, [isStandaloneUrlMode, publishedCanonical]);

  // Map interactive states
  const [hoveredState, setHoveredState] = useState<{
    name: string;
    cx: number;
    cy: number;
  } | null>(null);
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isGestureActive, setIsGestureActive] = useState<boolean>(false);
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [showTwoFingerHint, setShowTwoFingerHint] = useState<boolean>(false);
  const [showMapLabels, setShowMapLabels] = useState<boolean>(true);

  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const hintTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Find a state combobox (top control bar)
  const [findQuery, setFindQuery] = useState<string>('');
  const [findDropdownOpen, setFindDropdownOpen] = useState<boolean>(false);
  const [findActiveIndex, setFindActiveIndex] = useState<number>(0);

  // Accessible all-37-states list disclosure & full daily record toggle
  const [stateListOpen, setStateListOpen] = useState<boolean>(false);
  const [showAllDailyDevs, setShowAllDailyDevs] = useState<boolean>(false);
  const [openExplanatoryMobile, setOpenExplanatoryMobile] = useState<Record<string, boolean>>({});
  const toggleExplanatoryMobile = useCallback((sectionKey: string) => {
    setOpenExplanatoryMobile((prev) => ({ ...prev, [sectionKey]: !prev[sectionKey] }));
  }, []);

  // Close search dropdown on outside click
  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setFindDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  // Helper to select a publication by ID and sync shareable URL
  const selectEditionAndSyncUrl = useCallback(
    (pubId: string, nextStateOverride?: string | null, shouldScrollToTop = false) => {
      const targetPub = publishedCanonical.find((p) => p.id === pubId);
      if (!targetPub) return;
      const latestId = publishedCanonical[publishedCanonical.length - 1]?.id;
      const resolvedState = nextStateOverride !== undefined ? nextStateOverride : sel;
      setHasManualSelection(targetPub.id !== latestId);
      setSelectedPubId(targetPub.id);
      setShowAllDailyDevs(false);
      if (nextStateOverride !== undefined) {
        setSel(nextStateOverride);
      }
      setPermalinkNotice(null);
      syncBrowserUrl(targetPub, resolvedState);
      if (shouldScrollToTop && typeof window !== 'undefined') {
        const mapEl = document.getElementById('dcm-map-section');
        if (mapEl) {
          mapEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    },
    [publishedCanonical, sel, syncBrowserUrl]
  );

  // One-tap state selection: outlines the state and immediately opens the pop-up modal (NO long-page scrolling!)
  const selectState = useCallback(
    (stateName: string | null, targetTab: DcmPopupTab = 'overview', scrollToMap = false) => {
      setHoveredState(null);
      const normalizedState = stateName ? resolveJurisdictionMeta(stateName)?.name || stateName : null;
      setPopupInitialTab(targetTab);
      setSel(normalizedState);
      setPermalinkNotice(null);

      const currentPub =
        publishedCanonical.find((p) => p.id === selectedPubId) ||
        publishedCanonical[publishedCanonical.length - 1] ||
        null;
      if (currentPub) {
        syncBrowserUrl(currentPub, normalizedState);
      }

      if (scrollToMap && typeof window !== 'undefined') {
        const mapEl = document.getElementById('dcm-map-section');
        if (mapEl) {
          mapEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    },
    [publishedCanonical, selectedPubId, syncBrowserUrl]
  );

  // Zoom & Pan gesture refs
  const touchDataRef = useRef<{
    startDist: number;
    startCenter: { x: number; y: number };
    startPan: { x: number; y: number };
    startZoom: number;
    isTwoFinger: boolean;
    singleTouchStart: { x: number; y: number; time: number } | null;
  }>({
    startDist: 0,
    startCenter: { x: 0, y: 0 },
    startPan: { x: 0, y: 0 },
    startZoom: 1,
    isTwoFinger: false,
    singleTouchStart: null
  });

  const mouseDragRef = useRef<{
    isDown: boolean;
    startX: number;
    startY: number;
    startPan: { x: number; y: number };
    hasDragged: boolean;
  }>({
    isDown: false,
    startX: 0,
    startY: 0,
    startPan: { x: 0, y: 0 },
    hasDragged: false
  });

  const clampPan = useCallback((newPan: { x: number; y: number }, currentZoom: number, containerW: number, containerH: number) => {
    if (currentZoom <= 1.02) return { x: 0, y: 0 };
    const maxPanX = (containerW * (currentZoom - 1)) / 2 + 50;
    const maxPanY = (containerH * (currentZoom - 1)) / 2 + 40;
    return {
      x: Math.max(-maxPanX, Math.min(maxPanX, newPan.x)),
      y: Math.max(-maxPanY, Math.min(maxPanY, newPan.y))
    };
  }, []);

  const handleZoomIn = useCallback(() => {
    setZoom((prev) => {
      const next = Math.min(4.5, Number((prev * 1.35).toFixed(2)));
      if (mapContainerRef.current) {
        const rect = mapContainerRef.current.getBoundingClientRect();
        setPan((p) => clampPan(p, next, rect.width, rect.height));
      }
      return next;
    });
  }, [clampPan]);

  const handleZoomOut = useCallback(() => {
    setZoom((prev) => {
      const next = Math.max(1, Number((prev / 1.35).toFixed(2)));
      if (next <= 1.05) {
        setPan({ x: 0, y: 0 });
        return 1;
      }
      if (mapContainerRef.current) {
        const rect = mapContainerRef.current.getBoundingClientRect();
        setPan((p) => clampPan(p, next, rect.width, rect.height));
      }
      return next;
    });
  }, [clampPan]);

  const handleResetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    const onWheel = (e: WheelEvent) => {
      if (zoom <= 1.01 && e.deltaY > 0 && !e.ctrlKey) return;
      e.preventDefault();
      setIsGestureActive(true);
      const rect = container.getBoundingClientRect();
      const mouseX = e.clientX - rect.left - rect.width / 2;
      const mouseY = e.clientY - rect.top - rect.height / 2;
      const zoomFactor = e.deltaY < 0 ? 1.15 : 0.87;
      const nextZoom = Math.min(4.5, Math.max(1, zoom * zoomFactor));

      if (nextZoom <= 1.02) {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      } else {
        const scaleRatio = nextZoom / zoom;
        const nextPanX = mouseX - (mouseX - pan.x) * scaleRatio;
        const nextPanY = mouseY - (mouseY - pan.y) * scaleRatio;
        setZoom(nextZoom);
        setPan(clampPan({ x: nextPanX, y: nextPanY }, nextZoom, rect.width, rect.height));
      }

      if (hintTimeoutRef.current) clearTimeout(hintTimeoutRef.current);
      hintTimeoutRef.current = setTimeout(() => setIsGestureActive(false), 120);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length === 2) {
        e.preventDefault();
        setIsGestureActive(true);
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        touchDataRef.current = {
          startDist: dist,
          startCenter: { x: (t1.clientX + t2.clientX) / 2, y: (t1.clientY + t2.clientY) / 2 },
          startPan: { ...pan },
          startZoom: zoom,
          isTwoFinger: true,
          singleTouchStart: null
        };
      } else if (e.touches.length === 1) {
        touchDataRef.current = {
          startDist: 0,
          startCenter: { x: 0, y: 0 },
          startPan: { ...pan },
          startZoom: zoom,
          isTwoFinger: false,
          singleTouchStart: { x: e.touches[0].clientX, y: e.touches[0].clientY, time: Date.now() }
        };
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length === 2 && touchDataRef.current.isTwoFinger) {
        e.preventDefault();
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
        const center = { x: (t1.clientX + t2.clientX) / 2, y: (t1.clientY + t2.clientY) / 2 };
        const rect = container.getBoundingClientRect();
        const initialDist = touchDataRef.current.startDist || dist;
        const nextZoom = Math.min(4.5, Math.max(1, touchDataRef.current.startZoom * (dist / initialDist)));
        const rawPan = {
          x: touchDataRef.current.startPan.x + (center.x - touchDataRef.current.startCenter.x),
          y: touchDataRef.current.startPan.y + (center.y - touchDataRef.current.startCenter.y)
        };
        setZoom(nextZoom);
        setPan(clampPan(rawPan, nextZoom, rect.width, rect.height));
      } else if (e.touches.length === 1 && zoom > 1.1) {
        const st = touchDataRef.current.singleTouchStart;
        if (st) {
          const dx = Math.abs(e.touches[0].clientX - st.x);
          const dy = Math.abs(e.touches[0].clientY - st.y);
          if (dx > 25 && dx > dy) {
            setShowTwoFingerHint(true);
            if (hintTimeoutRef.current) clearTimeout(hintTimeoutRef.current);
            hintTimeoutRef.current = setTimeout(() => setShowTwoFingerHint(false), 2000);
          }
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (touchDataRef.current.isTwoFinger && e.touches.length < 2) {
        touchDataRef.current.isTwoFinger = false;
        setIsGestureActive(false);
        if (zoom <= 1.05) {
          setZoom(1);
          setPan({ x: 0, y: 0 });
        }
      }
    };

    container.addEventListener('wheel', onWheel, { passive: false });
    container.addEventListener('touchstart', onTouchStart, { passive: false });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    container.addEventListener('touchend', onTouchEnd);
    container.addEventListener('touchcancel', onTouchEnd);

    return () => {
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
      container.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [zoom, pan, clampPan]);

  // Request DCM Brief modal states (preserved Microsoft Graph /api/dcm-brief-request workflow)
  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [formDone, setFormDone] = useState<boolean>(false);
  const [formSubmitting, setFormSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fName, setFName] = useState<string>('');
  const [fEmail, setFEmail] = useState<string>('');
  const [fOrg, setFOrg] = useState<string>('');
  const [fSector, setFSector] = useState<string>('');
  const [fUse, setFUse] = useState<string>('');
  const [fConsent, setFConsent] = useState<boolean>(false);
  const [fWebsite, setFWebsite] = useState<string>('');

  const selectionResolution = useMemo(() => {
    return resolveSelectedPublication(publishedCanonical, selectedPubId, hideAside || !hasManualSelection);
  }, [publishedCanonical, selectedPubId, hideAside, hasManualSelection]);

  const safePi = Math.max(0, selectionResolution.activeIndex);
  const activePub = allPubs[safePi] || allPubs[allPubs.length - 1];
  const activeView = activePub?.canonicalView || null;
  const curCls = activePub.cls;
  const latestPublishedCanonical = useMemo(() => {
    return publishedCanonical.length > 0 ? publishedCanonical[publishedCanonical.length - 1] : null;
  }, [publishedCanonical]);

  const isArchivedEdition = Boolean(
    latestPublishedCanonical &&
      selectionResolution.activePublication &&
      selectionResolution.activePublication.id !== latestPublishedCanonical.id
  );

  const getCatCode = (map: Record<string, string> | null, name: string): string => {
    if (!map) return 'U';
    const code = map[name];
    return code && DCM_CAT[code] ? code : 'U';
  };

  // Unified newest-first publication options for the single date selector
  const unifiedPubOptions = useMemo(() => {
    return buildUnifiedPublicationOptions(publishedCanonical);
  }, [publishedCanonical]);

  // Daily update heading + approved summary + up to 3 featured developments
  const dailyUpdateBanner = useMemo(() => {
    return resolveDailyUpdateBanner(selectionResolution.activePublication, latestPublishedCanonical);
  }, [selectionResolution.activePublication, latestPublishedCanonical]);

  const dailyDevelopments = useMemo(() => {
    return resolveDailyDevelopments({
      activePub: selectionResolution.activePublication,
      previousPub: selectionResolution.previousPublication,
      evidenceRecords: dcmEvidence,
      incidentRecords: dcmIncidents,
      developmentRecords: dcmIncidentDevelopments
    });
  }, [
    selectionResolution.activePublication,
    selectionResolution.previousPublication,
    dcmEvidence,
    dcmIncidents,
    dcmIncidentDevelopments
  ]);

  // All 37 jurisdictions sorted alphabetically (with Abuja alias matching FCT)
  const stateOpts = useMemo(() => {
    return DCM_GEO.states.map((s) => s.name).sort((a, b) => a.localeCompare(b));
  }, []);

  const filteredFindStates = useMemo(() => {
    const q = findQuery.trim().toLowerCase();
    if (!q) return stateOpts;
    return stateOpts.filter((name) => {
      if (name.toLowerCase().includes(q)) return true;
      if (name === 'FCT' && ('abuja'.includes(q) || 'federal capital territory'.includes(q))) {
        return true;
      }
      return false;
    });
  }, [stateOpts, findQuery]);

  // Correction chain & permanent dated share URL
  const activeCorrectionChain = useMemo(() => {
    return resolvePublicationCorrectionChain(publishedCanonical, selectionResolution.activePublication);
  }, [publishedCanonical, selectionResolution.activePublication]);

  const activeAbsoluteStatePermalink = useMemo(() => {
    if (!selectionResolution.activePublication || !sel) return '';
    return buildAbsoluteDcmPermalink({
      publication: selectionResolution.activePublication,
      stateName: sel
    });
  }, [selectionResolution.activePublication, sel]);

  // Full State Assessment data (including Stage 1 carried-forward Abia inheritance)
  const selectedStatePanelData = useMemo(() => {
    if (!sel || !selectionResolution.activePublication) return null;
    return resolveStateAssessmentPanelData({
      selectedPub: selectionResolution.activePublication,
      previousPub: selectionResolution.previousPublication,
      allPublishedSortedAsc: publishedCanonical,
      stateKey: sel,
      evidenceRecords: dcmEvidence,
      incidentRecords: dcmIncidents,
      developmentRecords: dcmIncidentDevelopments
    });
  }, [
    sel,
    selectionResolution.activePublication,
    selectionResolution.previousPublication,
    publishedCanonical,
    dcmEvidence,
    dcmIncidents,
    dcmIncidentDevelopments
  ]);

  // Classification counts derived strictly from canonical view (for legend clarity — never rankings)
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { G: 0, A: 0, O: 0, R: 0, X: 0 };
    for (const s of DCM_GEO.states) {
      const code = getCatCode(curCls, s.name);
      if (code in counts) counts[code] += 1;
    }
    return counts;
  }, [curCls]);

  // Render map shapes: ZERO COLOUR WASH-OUT! Every state keeps full opacity: 1 at all times.
  // Selected state renders on top with a crisp navy + white double outline so its colour stays true.
  const renderedShapes = useMemo(() => {
    return DCM_GEO.states
      .map((s) => {
        const c = getCatCode(curCls, s.name);
        const catMeta = DCM_CAT[c] || DCM_CAT.U;
        const isSel = s.name === sel;
        const isHovered = !isSel && hoveredState?.name === s.name;

        let rank = 0;
        if (isHovered) rank = 1;
        if (isSel) rank = 2;

        return {
          ...s,
          cCode: c,
          fill: catMeta.hex,
          isSel,
          isHovered,
          rank,
          title: `${s.name}: ${catMeta.name}`
        };
      })
      .sort((a, b) => a.rank - b.rank);
  }, [curCls, sel, hoveredState]);

  const handleReturnToLatest = useCallback(() => {
    if (latestPublishedCanonical) {
      selectEditionAndSyncUrl(latestPublishedCanonical.id, sel, false);
    }
  }, [latestPublishedCanonical, selectEditionAndSyncUrl, sel]);

  const handleSelectDevelopment = (item: DailyDevelopmentItem) => {
    if (!item.stateName || item.stateCode === '') return;
    selectState(item.stateName, 'evidence', true);
  };

  // DCM Brief form handlers
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const isEmailValid = emailRegex.test(fEmail.trim());
  const canSubmit = Boolean(fName.trim().length >= 2 && isEmailValid && fSector && fConsent);

  const handleSubmitBrief = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || formSubmitting) return;
    setFormSubmitting(true);
    setFormError(null);

    try {
      const response = await fetch('/api/dcm-brief-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fName.trim(),
          email: fEmail.trim(),
          organisation: fOrg.trim(),
          sector: fSector,
          intendedUse: fUse.trim(),
          consent: fConsent,
          publicationTitle: activePub.pubTitle || 'Democratic Competitiveness Map',
          reportingPeriod: activePub.short || activePub.label,
          selectedState: sel || 'All States',
          submittedAt: new Date().toISOString(),
          website: fWebsite
        })
      });
      const data = await response.json().catch(() => null);
      if (!response.ok || !data?.success) {
        setFormError(data?.error || 'Unable to submit your DCM Brief request right now. Please try again later.');
        return;
      }
      setFormDone(true);
    } catch {
      setFormError('Network error while sending your request. Your entries have been preserved — please try again.');
    } finally {
      setFormSubmitting(false);
    }
  };

  const handleCloseBriefModal = () => {
    if (formSubmitting) return;
    const wasDone = formDone;
    setFormOpen(false);
    setFormDone(false);
    setFormError(null);
    if (wasDone) {
      setFName('');
      setFEmail('');
      setFOrg('');
      setFSector('');
      setFUse('');
      setFConsent(false);
      setFWebsite('');
    }
  };

  const visibleDevelopments = showAllDailyDevs
    ? dailyDevelopments.all
    : dailyDevelopments.featured;

  const editionDateDisplay = activePub.cutoff || activePub.label;

  return (
    <div
      className={`overflow-x-hidden ${isEmbedded ? 'bg-transparent min-h-0' : 'bg-[#F8FAFC] min-h-screen'}`}
      style={{
        fontFamily: "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        color: '#0B1F3A'
      }}
    >
      {/* Compact AEO Navy & White First-Screen Masthead Band (Standalone DCM Page Only) */}
      {!isEmbedded && (
        <header className="bg-[#0B1F3A] text-white border-b border-[#1A355C]">
          <div className="max-w-[1320px] mx-auto px-3.5 sm:px-6 py-3.5 sm:py-4 flex flex-col gap-2 min-w-0">
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1.5 min-w-0">
              <h1 className="m-0 text-xl sm:text-[26px] font-bold tracking-tight text-white leading-tight">
                Democratic Competitiveness Map
              </h1>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-[13px] text-slate-200 tabular-nums">
                <span>
                  {isArchivedEdition ? 'Archived map' : 'Latest approved edition'}:{' '}
                  <strong className="font-semibold text-white">{editionDateDisplay}</strong>
                </span>
                {isArchivedEdition && (
                  <button
                    type="button"
                    onClick={handleReturnToLatest}
                    className="inline-flex items-center gap-1 min-h-[32px] px-2.5 py-1 rounded bg-white text-[#0B1F3A] hover:bg-slate-100 text-xs font-semibold border-0 cursor-pointer transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Return to latest</span>
                  </button>
                )}
              </div>
            </div>
            <p className="m-0 text-xs sm:text-sm text-slate-300 leading-snug max-w-[780px]">
              Can parties and candidates organise, move, speak, assemble and campaign on reasonably fair terms across Nigeria’s 36 states and the FCT?
            </p>
          </div>
        </header>
      )}

      {/* Main Content Container */}
      <div
        className={`mx-auto box-border flex flex-col gap-4 sm:gap-5 min-w-0 ${
          isEmbedded
            ? 'max-w-full pb-4'
            : `max-w-[1320px] px-3 sm:px-6 pt-3.5 sm:pt-5 ${sel ? 'pb-[62vh] lg:pb-12' : 'pb-10 sm:pb-14'}`
        }`}
      >
        {/* Embedded Header (Homepage / Publications Embed) */}
        {isEmbedded && (
          <div className="flex items-start justify-between flex-wrap gap-3 pb-1 min-w-0">
            <div className="flex flex-col gap-1 min-w-0">
              <span className="text-[11px] font-mono font-bold tracking-wider text-[#134074] uppercase">
                Athena Election Observatory
              </span>
              <h2 className="m-0 text-2xl sm:text-[26px] font-bold text-[#0B1F3A] tracking-tight leading-tight">
                Democratic Competitiveness Map
              </h2>
              <p className="mt-0.5 mb-0 text-sm text-slate-600 max-w-[760px] leading-relaxed">
                Latest approved edition: <strong className="text-[#0B1F3A]">{editionDateDisplay}</strong>. Tap any state to inspect AEO’s assessment and verified evidence.
              </p>
            </div>
            <a
              href="/democratic-competitiveness-map"
              onClick={(e) => {
                e.preventDefault();
                window.history.pushState({}, '', '/democratic-competitiveness-map');
                window.dispatchEvent(new PopStateEvent('popstate'));
                window.scrollTo(0, 0);
              }}
              className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 bg-[#0B1F3A] hover:bg-[#132B4F] text-white rounded-lg text-[13px] font-semibold no-underline transition-colors whitespace-nowrap"
            >
              <span>Open Full Map</span>
              <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
            </a>
          </div>
        )}

        {/* Transparent Permalink Notice (e.g., draft or unknown state in shared link) */}
        {!isEmbedded && permalinkNotice && (
          <div
            role="alert"
            className={`rounded-lg border px-3.5 py-2.5 text-xs sm:text-sm flex items-start justify-between gap-3 min-w-0 ${
              permalinkNotice.tone === 'warning'
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-blue-50 border-blue-200 text-slate-900'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-800" aria-hidden="true" />
              <span className="break-words leading-relaxed">{permalinkNotice.message}</span>
            </div>
            <button
              type="button"
              onClick={() => setPermalinkNotice(null)}
              aria-label="Dismiss notice"
              className="shrink-0 min-h-[32px] min-w-[32px] flex items-center justify-center bg-transparent border-0 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Stage 7 Archive Error & Retry Banner (Preserved) */}
        {!isEmbedded && dcmArchiveError && (
          <div
            role="alert"
            className="rounded-lg border border-red-300 bg-red-50 px-3.5 py-2.5 text-xs sm:text-sm text-red-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" aria-hidden="true" />
              <span className="break-words leading-relaxed">{dcmArchiveError.message}</span>
            </div>
            {dcmArchiveError.canRetry && (
              <button
                type="button"
                onClick={retryDcmArchiveQueries}
                className="shrink-0 min-h-[44px] px-3.5 py-2 rounded-lg bg-white border border-red-300 text-xs font-semibold text-red-900 hover:bg-red-100 cursor-pointer"
              >
                Retry loading archive
              </button>
            )}
          </div>
        )}

        {/* Archived Map Banner + Correction Chain Notice (when viewing a non-latest or corrected edition) */}
        {!hideAside && (isArchivedEdition || activeCorrectionChain.isCorrectedVersion || activeCorrectionChain.hasSubsequentCorrection) && (
          <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg bg-slate-100 border border-slate-200 px-3.5 py-2.5 text-xs sm:text-sm text-[#0B1F3A]">
            <div className="flex items-start gap-2 min-w-0">
              <GitBranch className="w-4 h-4 shrink-0 mt-0.5 text-[#134074]" aria-hidden="true" />
              <div className="min-w-0 leading-snug">
                {isArchivedEdition && (
                  <span>
                    <strong>Archived map:</strong> Viewing {activePub.label} ({activePub.cutoff}).
                  </span>
                )}
                {activeCorrectionChain.hasSubsequentCorrection && activeCorrectionChain.latestCorrection && (
                  <span className="ml-1.5 text-slate-700">
                    A dated correction was later published for this edition.{' '}
                    <button
                      type="button"
                      onClick={() => selectEditionAndSyncUrl(activeCorrectionChain.latestCorrection!.id)}
                      className="font-semibold text-[#134074] underline underline-offset-2 bg-transparent border-0 p-0 cursor-pointer"
                    >
                      View corrected record
                    </button>
                  </span>
                )}
                {activeCorrectionChain.isCorrectedVersion && (
                  <span className="ml-1.5 text-slate-700">
                    Correction revision (not a change in political conditions)
                    {activeCorrectionChain.revisionNote ? ` — ${activeCorrectionChain.revisionNote}` : ''}.
                  </span>
                )}
              </div>
            </div>
            {isArchivedEdition && (
              <button
                type="button"
                onClick={handleReturnToLatest}
                className="shrink-0 min-h-[36px] px-3 py-1 rounded-md bg-[#0B1F3A] hover:bg-[#132B4F] text-white text-xs font-semibold border-0 cursor-pointer inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Return to latest</span>
              </button>
            )}
          </div>
        )}

        {/* Primary First-Screen Controls: Find a state + One Unified Date Control */}
        {!hideAside && (
          <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_minmax(240px,320px)] gap-2.5 sm:gap-3 items-stretch min-w-0">
            {/* Find a state (opens the exact same one-tap state pop-up as tapping the map) */}
            <div ref={searchBoxRef} className="relative min-w-0">
              <label htmlFor="dcm-find-state" className="sr-only">
                Find a state (36 states and the FCT)
              </label>
              <div className="relative flex items-center bg-white border border-slate-300 rounded-lg focus-within:border-[#0B1F3A] focus-within:ring-2 focus-within:ring-[#0B1F3A]/15 transition-shadow">
                <Search
                  className="w-4 h-4 text-slate-400 ml-3 shrink-0 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  id="dcm-find-state"
                  type="text"
                  role="combobox"
                  aria-expanded={findDropdownOpen}
                  aria-controls="dcm-find-state-listbox"
                  aria-autocomplete="list"
                  value={findQuery}
                  onFocus={() => {
                    setFindDropdownOpen(true);
                    setFindActiveIndex(0);
                  }}
                  onChange={(e) => {
                    setFindQuery(e.target.value);
                    setFindDropdownOpen(true);
                    setFindActiveIndex(0);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'ArrowDown') {
                      e.preventDefault();
                      setFindDropdownOpen(true);
                      setFindActiveIndex((i) =>
                        filteredFindStates.length > 0 ? (i + 1) % filteredFindStates.length : 0
                      );
                    } else if (e.key === 'ArrowUp') {
                      e.preventDefault();
                      setFindDropdownOpen(true);
                      setFindActiveIndex((i) =>
                        filteredFindStates.length > 0
                          ? (i - 1 + filteredFindStates.length) % filteredFindStates.length
                          : 0
                      );
                    } else if (e.key === 'Enter' && findDropdownOpen && filteredFindStates[findActiveIndex]) {
                      e.preventDefault();
                      const chosen = filteredFindStates[findActiveIndex];
                      selectState(chosen, 'overview', false);
                      setFindQuery('');
                      setFindDropdownOpen(false);
                    } else if (e.key === 'Escape') {
                      setFindDropdownOpen(false);
                    }
                  }}
                  placeholder="Find a state (e.g. Abia, Benue, FCT, Lagos)..."
                  className="w-full min-h-[44px] px-2.5 py-2 text-sm text-[#0B1F3A] placeholder:text-slate-400 bg-transparent border-0 outline-none"
                />
                {findQuery && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => {
                      setFindQuery('');
                      setFindActiveIndex(0);
                    }}
                    className="min-h-[36px] min-w-[36px] mr-1 flex items-center justify-center bg-transparent border-0 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              {findDropdownOpen && (
                <ul
                  id="dcm-find-state-listbox"
                  role="listbox"
                  aria-label="All 37 Nigeria jurisdictions"
                  className="absolute left-0 right-0 top-full mt-1 z-40 max-h-64 overflow-y-auto bg-white border border-slate-200 rounded-lg shadow-lg m-0 p-1 list-none"
                >
                  {filteredFindStates.length > 0 ? (
                    filteredFindStates.map((st, idx) => {
                      const code = getCatCode(curCls, st);
                      const cat = DCM_CAT[code] || DCM_CAT.U;
                      const isActive = idx === findActiveIndex;
                      const isSelected = sel === st;
                      return (
                        <li key={st} role="option" aria-selected={isSelected}>
                          <button
                            type="button"
                            onMouseEnter={() => setFindActiveIndex(idx)}
                            onClick={() => {
                              selectState(st, 'overview', false);
                              setFindQuery('');
                              setFindDropdownOpen(false);
                            }}
                            className={`w-full min-h-[40px] px-3 py-2 rounded-md border-0 text-left flex items-center justify-between gap-3 cursor-pointer text-sm transition-colors ${
                              isSelected
                                ? 'bg-[#0B1F3A] text-white'
                                : isActive
                                  ? 'bg-slate-100 text-[#0B1F3A]'
                                  : 'bg-transparent text-[#0B1F3A]'
                            }`}
                          >
                            <span className="font-semibold truncate">
                              {st === 'FCT' ? 'FCT (Abuja)' : st}
                            </span>
                            <span className="inline-flex items-center gap-1.5 text-xs shrink-0">
                              <span
                                aria-hidden="true"
                                className="w-2.5 h-2.5 rounded-[2px] border border-black/15 shrink-0"
                                style={{ backgroundColor: cat.hex }}
                              />
                              <span className={isSelected ? 'text-slate-200' : 'text-slate-600'}>
                                {cat.name}
                              </span>
                            </span>
                          </button>
                        </li>
                      );
                    })
                  ) : (
                    <li className="px-3 py-2.5 text-xs text-slate-500">
                      No matching state or territory.
                    </li>
                  )}
                </ul>
              )}
            </div>

            {/* One Unified Date Control (updates Map + Pop-up + Daily Developments together) */}
            <div className="flex items-center bg-white border border-slate-300 rounded-lg focus-within:border-[#0B1F3A] focus-within:ring-2 focus-within:ring-[#0B1F3A]/15 min-w-0">
              <label
                htmlFor="dcm-date-selector"
                className="pl-3 pr-1.5 text-xs font-semibold text-slate-500 whitespace-nowrap shrink-0"
              >
                Edition
              </label>
              <select
                id="dcm-date-selector"
                aria-label="Change map edition date"
                value={activePub.id}
                onChange={(e) => selectEditionAndSyncUrl(e.target.value)}
                className="w-full min-h-[44px] pr-3 py-2 text-sm font-medium text-[#0B1F3A] bg-transparent border-0 outline-none cursor-pointer truncate"
              >
                {unifiedPubOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}{opt.isLatest ? ' — Latest' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>
        )}

        {/* MAP STAGE + ONE-TAP STATE POP-UP (Side-by-side on desktop when a state is selected, Bottom Sheet on mobile) */}
        <div
          className={`grid grid-cols-1 gap-4 items-start min-w-0 ${
            !hideAside && sel && selectedStatePanelData
              ? 'lg:grid-cols-[minmax(0,1fr)_410px] xl:grid-cols-[minmax(0,1fr)_430px]'
              : ''
          }`}
        >
          {/* Interactive Nigeria Map Card (Largest Share of Screen) */}
          <section
            id="dcm-map-section"
            aria-label="Interactive Nigeria Democratic Competitiveness Map"
            className="bg-white border border-slate-200 rounded-xl p-2.5 sm:p-4 flex flex-col gap-3 min-w-0 shadow-[0_1px_3px_rgba(11,31,58,0.04)]"
          >
            {/* Interactive SVG Map Canvas */}
            <div
              ref={mapContainerRef}
              className="relative w-full overflow-hidden rounded-lg bg-[#F1F5F9] select-none"
              style={{ touchAction: 'pan-y' }}
              onMouseDown={(e) => {
                if (zoom > 1) {
                  mouseDragRef.current = {
                    isDown: true,
                    startX: e.clientX,
                    startY: e.clientY,
                    startPan: { ...pan },
                    hasDragged: false
                  };
                  setIsPanning(true);
                  setIsGestureActive(true);
                }
              }}
              onMouseMove={(e) => {
                if (mouseDragRef.current.isDown && zoom > 1) {
                  const dx = e.clientX - mouseDragRef.current.startX;
                  const dy = e.clientY - mouseDragRef.current.startY;
                  if (Math.hypot(dx, dy) > 5) mouseDragRef.current.hasDragged = true;
                  const container = mapContainerRef.current;
                  if (container) {
                    const rect = container.getBoundingClientRect();
                    setPan(
                      clampPan(
                        {
                          x: mouseDragRef.current.startPan.x + dx,
                          y: mouseDragRef.current.startPan.y + dy
                        },
                        zoom,
                        rect.width,
                        rect.height
                      )
                    );
                  }
                }
              }}
              onMouseUp={() => {
                if (mouseDragRef.current.isDown) {
                  mouseDragRef.current.isDown = false;
                  setIsPanning(false);
                  setIsGestureActive(false);
                }
              }}
              onMouseLeave={() => {
                if (mouseDragRef.current.isDown) {
                  mouseDragRef.current.isDown = false;
                  setIsPanning(false);
                  setIsGestureActive(false);
                }
              }}
              onDoubleClick={(e) => {
                e.preventDefault();
                const container = mapContainerRef.current;
                if (!container) return;
                if (zoom > 1.8) {
                  handleResetZoom();
                } else {
                  const rect = container.getBoundingClientRect();
                  const mouseX = e.clientX - rect.left - rect.width / 2;
                  const mouseY = e.clientY - rect.top - rect.height / 2;
                  const nextZoom = 2.2;
                  const ratio = nextZoom / zoom;
                  setZoom(nextZoom);
                  setPan(
                    clampPan(
                      {
                        x: mouseX - (mouseX - pan.x) * ratio,
                        y: mouseY - (mouseY - pan.y) * ratio
                      },
                      nextZoom,
                      rect.width,
                      rect.height
                    )
                  );
                }
              }}
            >
              {/* Compact Zoom & Label Controls (44px mobile touch targets) */}
              <div className="absolute top-2.5 right-2.5 z-30 flex flex-col gap-1 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-lg shadow-sm p-1">
                <button
                  type="button"
                  onClick={handleZoomIn}
                  disabled={zoom >= 4.5}
                  title="Zoom in"
                  aria-label="Zoom in"
                  className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center border-0 bg-transparent text-lg font-bold text-[#0B1F3A] rounded hover:bg-slate-100 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  +
                </button>
                <button
                  type="button"
                  onClick={handleZoomOut}
                  disabled={zoom <= 1}
                  title="Zoom out"
                  aria-label="Zoom out"
                  className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center border-0 bg-transparent text-lg font-bold text-[#0B1F3A] rounded hover:bg-slate-100 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed transition-colors"
                >
                  –
                </button>
                {zoom > 1 && (
                  <button
                    type="button"
                    onClick={handleResetZoom}
                    title="Reset zoom"
                    aria-label="Reset map zoom"
                    className="w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center border-0 bg-slate-100 hover:bg-slate-200 text-xs font-bold text-[#0B1F3A] rounded cursor-pointer transition-colors"
                  >
                    ↺
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowMapLabels((prev) => !prev)}
                  title={showMapLabels ? 'Hide state names' : 'Show state names'}
                  aria-label={showMapLabels ? 'Hide state names on map' : 'Show state names on map'}
                  className={`w-10 h-10 sm:w-8 sm:h-8 flex items-center justify-center border-0 text-[11px] font-bold rounded cursor-pointer transition-colors ${
                    showMapLabels
                      ? 'bg-[#0B1F3A] text-white'
                      : 'bg-transparent text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Aa
                </button>
              </div>

              {/* Zoom Percentage Indicator (only while zoomed) */}
              {zoom > 1 && (
                <div className="absolute top-2.5 left-2.5 z-30 bg-white/95 border border-slate-200 px-2 py-1 rounded text-[11px] font-semibold text-slate-700 tabular-nums pointer-events-none">
                  {Math.round(zoom * 100)}%
                </div>
              )}

              {/* Two-finger pan hint on mobile when zoomed */}
              {showTwoFingerHint && (
                <div className="absolute inset-0 z-40 bg-[#0B1F3A]/45 flex items-center justify-center pointer-events-none">
                  <div className="bg-[#0B1F3A] text-white px-4 py-2 rounded-lg text-xs font-semibold shadow-lg">
                    Use two fingers to pan and zoom the map
                  </div>
                </div>
              )}

              {/* SVG Wrapper */}
              <div
                style={{
                  width: '100%',
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  transformOrigin: 'center center',
                  transition: isGestureActive ? 'none' : 'transform 0.2s cubic-bezier(0.2, 0, 0, 1)',
                  cursor: zoom > 1 ? (isPanning ? 'grabbing' : 'grab') : 'default'
                }}
              >
                <svg
                  viewBox="0 0 760 617"
                  role="img"
                  aria-label={`Democratic Competitiveness Map of Nigeria, ${activePub.label}`}
                  className={`block w-full h-auto mx-auto ${
                    !hideAside && sel ? 'max-h-[52vh] lg:max-h-[640px]' : 'max-h-[64vh] sm:max-h-[660px]'
                  }`}
                >
                  <g>
                    {renderedShapes.map((s) => (
                      <g
                        key={s.name}
                        role="button"
                        tabIndex={0}
                        aria-label={`${s.name}, ${DCM_CAT[s.cCode]?.name || 'Unrecorded'}. Activate to inspect assessment.`}
                        aria-pressed={s.isSel}
                        onClick={() => {
                          if (mouseDragRef.current.hasDragged) {
                            mouseDragRef.current.hasDragged = false;
                            return;
                          }
                          if (s.isSel) {
                            selectState(null);
                          } else {
                            selectState(s.name, 'overview', false);
                          }
                        }}
                        onMouseEnter={() => {
                          if (!isPanning) {
                            setHoveredState({ name: s.name, cx: s.cx, cy: s.cy });
                          }
                        }}
                        onMouseLeave={() => {
                          setHoveredState((prev) => (prev?.name === s.name ? null : prev));
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            selectState(s.isSel ? null : s.name, 'overview', false);
                          }
                        }}
                        style={{ cursor: 'pointer', outline: 'none' }}
                      >
                        <title>{s.title}</title>

                        {/* Base polygon: ALWAYS opacity 1 — never wash out classification colours! */}
                        <path
                          d={s.d}
                          fill={s.fill}
                          fillOpacity={1}
                          stroke={s.isSel ? '#0B1F3A' : s.isHovered ? '#0B1F3A' : '#1E293B'}
                          strokeWidth={s.isSel ? 5.2 : s.isHovered ? 2.4 : 0.9}
                          strokeLinejoin="round"
                        />

                        {/* Crisp inner white highlight ring on selected state so outline reads cleanly against every colour */}
                        {s.isSel && (
                          <path
                            d={s.d}
                            fill="none"
                            stroke="#FFFFFF"
                            strokeWidth={2}
                            strokeLinejoin="round"
                            pointerEvents="none"
                          />
                        )}
                      </g>
                    ))}
                  </g>

                  {/* State Name Labels (Full opacity, crisp halo for legibility on all 5 colours) */}
                  {showMapLabels && (
                    <g pointerEvents="none">
                      {DCM_GEO.states.map((s) => {
                        const isSmall = Boolean(DCM_SMALL[s.name]);
                        const isSel = s.name === sel;
                        return (
                          <text
                            key={`lbl-${s.name}`}
                            x={s.cx}
                            y={s.cy}
                            textAnchor="middle"
                            dominantBaseline="central"
                            style={{
                              fontSize: isSel
                                ? (isSmall ? '10.5px' : '12.5px')
                                : (isSmall ? '9.2px' : '11px'),
                              fontWeight: isSel ? 800 : 600,
                              fill: '#0B1F3A',
                              paintOrder: 'stroke',
                              stroke: '#FFFFFF',
                              strokeWidth: isSel ? '3.8px' : '3px',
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

              {/* Subtle Desktop Hover Readout (Pointer devices only, clamped cleanly inside map) */}
              {hoveredState && !isPanning && hoveredState.name !== sel && (() => {
                const hCode = getCatCode(curCls, hoveredState.name);
                const hCat = DCM_CAT[hCode] || DCM_CAT.U;
                return (
                  <div
                    aria-hidden="true"
                    className="hidden sm:flex items-center gap-2 absolute bottom-3 left-3 z-30 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-lg px-3 py-1.5 shadow-sm pointer-events-none text-xs text-[#0B1F3A]"
                  >
                    <span
                      className="w-3 h-3 rounded-[2px] border border-black/15 shrink-0"
                      style={{ backgroundColor: hCat.hex }}
                    />
                    <span className="font-bold">{hoveredState.name}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-700 font-medium">{hCat.name}</span>
                    <span className="text-slate-400">·</span>
                    <span className="text-[#134074] font-medium">Tap to inspect</span>
                  </div>
                );
              })()}
            </div>

            {/* Compact Approved Legend Directly Attached to the Map */}
            <div className="px-1 space-y-2 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  aria-label="Classification colour legend"
                  className="flex flex-wrap items-center gap-x-4 gap-y-1.5"
                >
                  {DCM_ORDER.map((k) => {
                    const item = DCM_CAT[k];
                    const colourName = COLOUR_NAME_BY_CODE[k];
                    const count = categoryCounts[k] ?? 0;
                    return (
                      <span
                        key={k}
                        className="inline-flex items-center gap-1.5 text-xs sm:text-[13px] text-[#0B1F3A]"
                      >
                        <span
                          aria-hidden="true"
                          className="w-3.5 h-3.5 rounded-[3px] border border-slate-900/20 shrink-0 inline-block"
                          style={{ backgroundColor: item.hex }}
                        />
                        <span>
                          <strong className="font-semibold">{colourName}:</strong> {item.name}
                        </span>
                        <span className="text-[11px] text-slate-500 tabular-nums">({count})</span>
                      </span>
                    );
                  })}
                  {activeView && activeView.unavailableCount > 0 && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
                      <span
                        aria-hidden="true"
                        className="w-3.5 h-3.5 rounded-[3px] border border-dashed border-slate-400 shrink-0 inline-block"
                        style={{ backgroundColor: DCM_CAT.U.hex }}
                      />
                      <span>{DCM_CAT.U.name}</span>
                    </span>
                  )}
                </div>

                {!hideAside && (
                  <button
                    type="button"
                    onClick={() => setStateListOpen((prev) => !prev)}
                    aria-expanded={stateListOpen}
                    aria-controls="dcm-accessible-state-list"
                    className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#0B1F3A] cursor-pointer whitespace-nowrap"
                  >
                    <List className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{stateListOpen ? 'Hide 37-state list' : 'Browse all 37 states'}</span>
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-slate-600 leading-snug">
                <p className="m-0">
                  Grey is a statement about available evidence, not a judgement that conditions are open.
                  <span className="sr-only"> {INSUFFICIENT_EVIDENCE_DISCLAIMER}</span>
                </p>
                {!sel && (
                  <span className="text-slate-500">{MAP_SELECTION_INSTRUCTION}</span>
                )}
              </div>

              {/* Accessible Keyboard & Screen-Reader State List (All 37 Jurisdictions) */}
              {!hideAside && stateListOpen && (
                <div
                  id="dcm-accessible-state-list"
                  className="pt-2.5 border-t border-slate-200"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-1.5">
                    {stateOpts.map((st) => {
                      const code = getCatCode(curCls, st);
                      const cat = DCM_CAT[code] || DCM_CAT.U;
                      const isSel = sel === st;
                      return (
                        <button
                          key={st}
                          type="button"
                          onClick={() => selectState(st, 'overview', false)}
                          className={`min-h-[40px] px-2.5 py-1.5 rounded-md border text-left flex items-center justify-between gap-2 cursor-pointer text-xs transition-colors ${
                            isSel
                              ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                              : 'bg-white hover:bg-slate-50 text-[#0B1F3A] border-slate-200'
                          }`}
                        >
                          <span className="font-semibold truncate">
                            {st === 'FCT' ? 'FCT (Abuja)' : st}
                          </span>
                          <span className="inline-flex items-center gap-1.5 shrink-0">
                            <span
                              aria-hidden="true"
                              className="w-2.5 h-2.5 rounded-[2px] border border-black/15"
                              style={{ backgroundColor: cat.hex }}
                            />
                            <span className={isSel ? 'text-slate-200' : 'text-slate-600'}>
                              {cat.name}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* ONE-TAP STATE POP-UP MODAL (Mobile Bottom Sheet / Desktop Docked Side Panel) */}
          {!hideAside && sel && selectedStatePanelData && (
            <DcmStatePopupModal
              panelData={selectedStatePanelData}
              selectedPeriodLabel={activePub.label}
              evidenceCutoffLabel={activePub.cutoff}
              isArchivedEdition={isArchivedEdition}
              shareUrl={activeAbsoluteStatePermalink}
              initialTab={popupInitialTab}
              onClose={() => selectState(null)}
              onSelectHistoricalEdition={(pubId) => selectEditionAndSyncUrl(pubId, sel, false)}
              onReturnToLatest={isArchivedEdition ? handleReturnToLatest : undefined}
            />
          )}
        </div>

        {/* DAILY DEVELOPMENTS IMMEDIATELY BELOW THE MAP (Up to 3 editor-selected items + full daily record) */}
        {!hideAside && (
          <section
            id="dcm-daily-update"
            aria-label={dailyUpdateBanner.heading}
            className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3.5 min-w-0 shadow-[0_1px_3px_rgba(11,31,58,0.04)]"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
              <div className="min-w-0">
                <h2 className="m-0 text-base sm:text-lg font-bold text-[#0B1F3A] leading-snug">
                  {dailyUpdateBanner.heading}
                </h2>
                <p className="m-0 mt-0.5 text-xs text-slate-500 tabular-nums">
                  {dailyUpdateBanner.dateLabel} · Evidence cut-off: {dailyUpdateBanner.evidenceCutoffLabel}
                </p>
              </div>
              {dailyDevelopments.all.length > 0 && (
                <div className="text-xs text-slate-600 tabular-nums">
                  {dailyDevelopments.colourChangeCount > 0 && (
                    <span>
                      <strong className="text-[#0B1F3A]">{dailyDevelopments.colourChangeCount}</strong>{' '}
                      colour {dailyDevelopments.colourChangeCount === 1 ? 'change' : 'changes'}
                    </span>
                  )}
                  {dailyDevelopments.firstAssessmentCount > 0 && (
                    <span>
                      {dailyDevelopments.colourChangeCount > 0 ? ' · ' : ''}
                      <strong className="text-[#0B1F3A]">{dailyDevelopments.firstAssessmentCount}</strong>{' '}
                      first {dailyDevelopments.firstAssessmentCount === 1 ? 'assessment' : 'assessments'}
                    </span>
                  )}
                  {dailyDevelopments.newEvidenceOnlyCount > 0 && (
                    <span>
                      {dailyDevelopments.colourChangeCount > 0 || dailyDevelopments.firstAssessmentCount > 0 ? ' · ' : ''}
                      <strong className="text-[#0B1F3A]">{dailyDevelopments.newEvidenceOnlyCount}</strong>{' '}
                      new evidence (no colour change)
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Up to 3 Short Developments (Tapping any opens that state's pop-up directly on Evidence) */}
            {visibleDevelopments.length > 0 ? (
              <div className="space-y-2">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {visibleDevelopments.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectDevelopment(item)}
                      className="text-left bg-slate-50 hover:bg-slate-100/90 border border-slate-200 hover:border-slate-300 rounded-lg p-3 flex flex-col justify-between gap-2 cursor-pointer transition-colors min-w-0"
                    >
                      <div className="space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0B1F3A] truncate">
                            <span
                              aria-hidden="true"
                              className="w-3 h-3 rounded-[2px] border border-black/15 shrink-0"
                              style={{ backgroundColor: item.hex }}
                            />
                            <span className="truncate">{item.stateName}</span>
                          </span>
                          <span className="text-[11px] font-medium text-slate-500 shrink-0 tabular-nums">
                            {item.dateLabel}
                          </span>
                        </div>

                        <div className="text-xs font-semibold text-[#134074]">
                          {item.categoryLabel}
                          {item.previousClassification
                            ? ` (${item.previousClassification} → ${item.classification})`
                            : item.stateCode
                              ? ` · ${item.classification}`
                              : ''}
                        </div>

                        <p className="m-0 text-xs text-slate-700 leading-relaxed line-clamp-2 break-words">
                          {item.headline}
                        </p>
                      </div>

                      <span className="text-xs font-semibold text-[#0B1F3A] inline-flex items-center gap-1">
                        <span>Inspect dated evidence</span>
                        <span aria-hidden="true">→</span>
                      </span>
                    </button>
                  ))}
                </div>

                {dailyDevelopments.all.length > 3 && (
                  <button
                    type="button"
                    onClick={() => setShowAllDailyDevs((prev) => !prev)}
                    className="min-h-[40px] px-3 py-1.5 text-xs font-semibold text-[#134074] hover:text-[#0B1F3A] bg-transparent border border-slate-200 hover:bg-slate-50 rounded-md cursor-pointer"
                  >
                    {showAllDailyDevs
                      ? 'Show top 3 developments'
                      : `View full daily record (${dailyDevelopments.all.length} developments)`}
                  </button>
                )}
              </div>
            ) : (
              /* Quiet-Day Editorial Review Note (Never fabricates changes or refreshes timestamp) */
              <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-3 text-sm text-slate-700 leading-relaxed">
                {dailyDevelopments.quietDayNote}
              </div>
            )}

            {/* Approved Editorial Summary Paragraphs (if distinct from quiet-day note) */}
            {dailyUpdateBanner.hasApprovedSummary && visibleDevelopments.length > 0 && (
              <div className="pt-2.5 border-t border-slate-100 space-y-2 text-sm text-slate-700 leading-relaxed">
                {dailyUpdateBanner.summaryParagraphs.map((para, idx) => (
                  <p key={idx} className="m-0 break-words">
                    {para}
                  </p>
                ))}
              </div>
            )}

            {/* External Complete Record Link, Weekly Brief, Broadcast View & Request Brief Action */}
            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <a
                  href="/democratic-competitiveness-map/weekly-brief"
                  onClick={(e) => {
                    e.preventDefault();
                    window.history.pushState({}, '', '/democratic-competitiveness-map/weekly-brief');
                    window.dispatchEvent(new PopStateEvent('popstate'));
                    window.scrollTo(0, 0);
                  }}
                  className="inline-flex items-center gap-1 font-semibold text-[#0B1F3A] hover:text-[#134074] underline underline-offset-2"
                >
                  <span>Weekly Analytical Brief</span>
                  <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
                {dailyUpdateBanner.completeRecordUrl && (
                  <a
                    href={dailyUpdateBanner.completeRecordUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-[#134074] hover:text-[#0B1F3A] underline underline-offset-2"
                  >
                    <span>Read full published brief</span>
                    <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </a>
                )}
                <a
                  href="#dcm-archive-section"
                  className="font-semibold text-[#134074] hover:text-[#0B1F3A] underline underline-offset-2"
                >
                  Browse archive
                </a>
                <a
                  href={buildBroadcastMapUrl({
                    publication: selectionResolution.activePublication,
                    stateName: sel,
                    relative: true
                  })}
                  onClick={(e) => {
                    e.preventDefault();
                    const target = buildBroadcastMapUrl({
                      publication: selectionResolution.activePublication,
                      stateName: sel,
                      relative: true
                    });
                    window.history.pushState({}, '', target);
                    window.dispatchEvent(new PopStateEvent('popstate'));
                    window.scrollTo(0, 0);
                  }}
                  className="font-semibold text-slate-600 hover:text-[#0B1F3A] underline underline-offset-2"
                >
                  Broadcast view
                </a>
                <button
                  type="button"
                  onClick={() => setFormOpen(true)}
                  className="font-semibold text-[#0B1F3A] hover:text-[#134074] underline underline-offset-2 bg-transparent border-0 p-0 cursor-pointer"
                >
                  Request the DCM Brief
                </button>
              </div>
              <span className="text-xs text-slate-500">
                Methodology {activePub.method} · Athena Election Observatory
              </span>
            </div>
          </section>
        )}

        {/* HISTORICAL ARCHIVE SECTION (Preserved Stage 5 Archive Browser) */}
        {!hideAside && (
          <DcmArchiveSection
            publishedPublications={publishedCanonical}
            activePublicationId={activePub.id}
            activeYear={activePub.year}
            activeMonth={activePub.month + 1}
            selectedStateName={sel}
            onSelectArchiveEdition={(pubId, stateName) =>
              selectEditionAndSyncUrl(pubId, stateName !== undefined ? stateName : sel, true)
            }
            onLoadArchiveMonth={loadDcmArchiveMonth}
          />
        )}

        {/* BELOW THE FOLD: HOW THE COLOURS WORK & ABOUT THE MAP (Clean Collapsible Institutional Reference) */}
        {!hideAside && (
          <section
            id="dcm-colour-legend"
            aria-label="How the colours work and methodology"
            className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-5 min-w-0"
          >
            <div className="space-y-1">
              <h2 className="m-0 text-lg sm:text-xl font-bold text-[#0B1F3A]">
                How do the colours work?
              </h2>
              <p className="m-0 text-sm text-slate-600 leading-relaxed max-w-[780px]">
                Each state is assigned one of five evidence-based editorial classifications. AEO does not publish scores, rankings, league tables, or election predictions.
              </p>
            </div>

            {/* Clean 5-Classification Reference Table (Desktop) / Stacked Cards (Mobile) */}
            <div className="hidden md:block overflow-x-auto border border-slate-200 rounded-lg">
              <table className="w-full border-collapse text-left text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs uppercase tracking-wider text-slate-600">
                    <th className="py-2.5 px-3.5 font-semibold w-48">Classification</th>
                    <th className="py-2.5 px-3.5 font-semibold">Editorial Standard</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {DCM_LEGEND_DEFINITIONS.map((item) => (
                    <tr key={item.code}>
                      <td className="py-3 px-3.5 align-top">
                        <span className="inline-flex items-center gap-2 font-semibold text-[#0B1F3A]">
                          <span
                            aria-hidden="true"
                            className="w-4 h-4 rounded-[3px] border border-slate-900/20 shrink-0"
                            style={{ backgroundColor: item.hex }}
                          />
                          <span>
                            {item.colourName}: {item.classification}
                          </span>
                        </span>
                      </td>
                      <td className="py-3 px-3.5 text-slate-700 leading-relaxed">
                        {item.definition}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="md:hidden space-y-2.5">
              {DCM_LEGEND_DEFINITIONS.map((item) => (
                <div
                  key={item.code}
                  className="rounded-lg border border-slate-200 p-3 space-y-1"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#0B1F3A]">
                    <span
                      aria-hidden="true"
                      className="w-3.5 h-3.5 rounded-[3px] border border-slate-900/20 shrink-0"
                      style={{ backgroundColor: item.hex }}
                    />
                    <span>
                      {item.colourName}: {item.classification}
                    </span>
                  </div>
                  <p className="m-0 text-xs text-slate-700 leading-relaxed">{item.definition}</p>
                </div>
              ))}
            </div>

            <p className="m-0 text-xs sm:text-sm font-medium text-slate-700">
              {INSUFFICIENT_EVIDENCE_DISCLAIMER}
            </p>

            {/* Concise Collapsible Methodology Q&A */}
            <div className="border-t border-slate-200 pt-4 grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-5">
              {[
                {
                  key: 'whatIsDcm',
                  title: 'What is DCM?',
                  body: 'The Democratic Competitiveness Map (DCM) is a public monitoring tool of the Athena Election Observatory (AEO). It assesses whether political parties and candidates can organise, move, speak, assemble and campaign on reasonably fair terms across Nigeria’s 36 states and the FCT.'
                },
                {
                  key: 'whatDoesItTrack',
                  title: 'What does it track?',
                  body: 'AEO monitors five core domains: political space (association and movement), freedom of speech and expression, administrative and regulatory neutrality, security neutrality, and political intimidation and violence.'
                },
                {
                  key: 'whatDoesItAchieve',
                  title: 'What does it seek to achieve?',
                  body: 'By publishing verified, dated evidence alongside clear classifications, the DCM creates a transparent public record that encourages institutional remedies, fair access, and informed civic debate ahead of elections.'
                },
                {
                  key: 'whatIsItNot',
                  title: 'What is it not?',
                  body: 'The DCM is not a score, ranking, league table, opinion poll, or election prediction. Classifications reflect verified evidence reviewed by AEO editors — never automated incident counts or media volume.'
                }
              ].map((sec) => {
                const isOpen = Boolean(openExplanatoryMobile[sec.key]);
                return (
                  <div key={sec.key} className="border border-slate-200 rounded-lg p-3.5">
                    <button
                      type="button"
                      onClick={() => toggleExplanatoryMobile(sec.key)}
                      aria-expanded={isOpen}
                      className="w-full flex items-center justify-between gap-2 text-left bg-transparent border-0 p-0 cursor-pointer lg:cursor-default"
                    >
                      <h3 className="m-0 text-sm font-bold text-[#0B1F3A]">{sec.title}</h3>
                      <span className="lg:hidden text-slate-500">
                        {isOpen ? (
                          <ChevronUp className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="w-4 h-4" aria-hidden="true" />
                        )}
                      </span>
                    </button>
                    <p
                      className={`${
                        isOpen ? 'block mt-2' : 'hidden'
                      } lg:block lg:mt-2 mb-0 text-xs sm:text-sm text-slate-700 leading-relaxed`}
                    >
                      {sec.body}
                    </p>
                  </div>
                );
              })}
            </div>
          </section>
        )}

        {/* REQUEST DCM BRIEF MODAL (Preserved /api/dcm-brief-request Microsoft Graph Flow) */}
        {formOpen && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="dcm-form-title"
            className="fixed inset-0 z-50 bg-[#0B1F3A]/55 flex items-center justify-center p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) handleCloseBriefModal();
            }}
          >
            <div className="bg-white rounded-xl max-w-[540px] w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-slate-200">
              {!formDone ? (
                <form onSubmit={handleSubmitBrief} className="flex flex-col gap-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 id="dcm-form-title" className="m-0 text-xl font-bold text-[#0B1F3A]">
                        Request the DCM Brief
                      </h2>
                      <p className="m-0 mt-1 text-xs sm:text-sm text-slate-600">
                        Edition: {activePub.label}
                        {sel ? ` · ${sel}` : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={formSubmitting}
                      onClick={handleCloseBriefModal}
                      aria-label="Close request form"
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-transparent border-0 text-slate-500 hover:bg-slate-100 cursor-pointer"
                    >
                      <X className="w-5 h-5" aria-hidden="true" />
                    </button>
                  </div>

                  {/* Honeypot field */}
                  <div className="sr-only" aria-hidden="true">
                    <label htmlFor="dcm-f-website">Website</label>
                    <input
                      id="dcm-f-website"
                      name="website"
                      type="text"
                      tabIndex={-1}
                      autoComplete="off"
                      value={fWebsite}
                      onChange={(e) => setFWebsite(e.target.value)}
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="dcm-f-name" className="text-sm font-semibold text-[#0B1F3A]">
                      Full name <span className="text-red-700">*</span>
                    </label>
                    <input
                      id="dcm-f-name"
                      type="text"
                      required
                      disabled={formSubmitting}
                      autoComplete="name"
                      value={fName}
                      onChange={(e) => setFName(e.target.value)}
                      placeholder="e.g. Amina Bello"
                      className="min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0B1F3A]"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="dcm-f-email" className="text-sm font-semibold text-[#0B1F3A]">
                      Email address <span className="text-red-700">*</span>
                    </label>
                    <input
                      id="dcm-f-email"
                      type="email"
                      required
                      disabled={formSubmitting}
                      autoComplete="email"
                      value={fEmail}
                      onChange={(e) => setFEmail(e.target.value)}
                      placeholder="name@organisation.org"
                      className="min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0B1F3A]"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="dcm-f-org" className="text-sm font-semibold text-[#0B1F3A]">
                      Organisation (optional)
                    </label>
                    <input
                      id="dcm-f-org"
                      type="text"
                      disabled={formSubmitting}
                      autoComplete="organization"
                      value={fOrg}
                      onChange={(e) => setFOrg(e.target.value)}
                      placeholder="e.g. Centre for Democracy"
                      className="min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0B1F3A]"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="dcm-f-sector" className="text-sm font-semibold text-[#0B1F3A]">
                      Which best describes you? <span className="text-red-700">*</span>
                    </label>
                    <select
                      id="dcm-f-sector"
                      required
                      disabled={formSubmitting}
                      value={fSector}
                      onChange={(e) => setFSector(e.target.value)}
                      className="min-h-[44px] px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-[#0B1F3A]"
                    >
                      <option value="">Select one</option>
                      {SECTORS.map((s) => (
                        <option key={s.value} value={s.value}>
                          {s.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <label htmlFor="dcm-f-use" className="text-sm font-semibold text-[#0B1F3A]">
                      How will you use the brief? (optional)
                    </label>
                    <textarea
                      id="dcm-f-use"
                      rows={3}
                      disabled={formSubmitting}
                      value={fUse}
                      onChange={(e) => setFUse(e.target.value)}
                      placeholder="e.g. Research, civic voter awareness, news reporting..."
                      className="px-3 py-2 text-sm border border-slate-300 rounded-lg text-[#0B1F3A]"
                    />
                  </div>

                  <label className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-700 leading-relaxed cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={formSubmitting}
                      checked={fConsent}
                      onChange={(e) => setFConsent(e.target.checked)}
                      className="w-4 h-4 mt-0.5 shrink-0"
                    />
                    <span>
                      I agree that AEO may use these details to review my request and contact me regarding the brief, as set out in the privacy notice.
                    </span>
                  </label>

                  {formError && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg border border-red-200 bg-red-50 text-red-900 text-xs sm:text-sm"
                    >
                      {formError}
                    </div>
                  )}

                  <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                    <button
                      type="button"
                      disabled={formSubmitting}
                      onClick={handleCloseBriefModal}
                      className="min-h-[44px] px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-[#0B1F3A] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={!canSubmit || formSubmitting}
                      className="min-h-[44px] px-4 py-2 rounded-lg border-0 bg-[#0B1F3A] hover:bg-[#132B4F] disabled:bg-slate-400 text-sm font-semibold text-white cursor-pointer disabled:cursor-not-allowed"
                    >
                      {formSubmitting ? 'Sending request...' : 'Request the brief'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  <h2 id="dcm-form-title" className="m-0 text-xl font-bold text-[#0B1F3A]">
                    Request received
                  </h2>
                  <p className="m-0 text-sm text-slate-700 leading-relaxed">
                    Thank you. Your DCM Brief request has been received. The AEO team will contact you using the email address provided.
                  </p>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={handleCloseBriefModal}
                      className="min-h-[44px] px-4 py-2 rounded-lg border-0 bg-[#0B1F3A] text-sm font-semibold text-white cursor-pointer"
                    >
                      Close
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default DcmPreview;
