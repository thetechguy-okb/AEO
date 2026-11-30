import {
  DcmEvidenceRecord,
  DcmIncidentDevelopment,
  DcmIncidentRecord,
  DcmPublication
} from '../types/dcm';
import {
  buildCanonicalPublicationView,
  DCM_CANONICAL_PALETTE,
  resolveJurisdictionMeta,
  resolvePublicationMetadata
} from './dcmConsistency';
import { isDailyPublication } from './dcmDaily';
import {
  formatIsoDateShort,
  isPubliclyDisplayableDevelopment,
  isPubliclyDisplayableEvidence,
  sanitizeExternalUrl
} from './dcmEvidence';

export const MAP_SELECTION_INSTRUCTION =
  'Select a state to see its classification and the evidence behind it.';

export const INSUFFICIENT_EVIDENCE_DISCLAIMER =
  'Insufficient evidence does not mean conditions are open.';

export const TRANSPARENT_MISSING_SUMMARY_MESSAGE =
  'No Research-approved update summary is currently published for this edition.';

export interface DailyUpdateBannerData {
  /** Accurate, non-misleading heading: "What changed today?" ONLY when activePub is today's published daily edition */
  heading: string;
  /** Whether activePub corresponds to today's WAT date as a published daily update */
  isTodayDailyEdition: boolean;
  /** Whether activePub is the latest published edition available */
  isLatestEdition: boolean;
  /** Human-readable assessment or reporting period label */
  dateLabel: string;
  /** Evidence cut-off label (includes WAT time when supplied) */
  evidenceCutoffLabel: string;
  /** Whether this edition is a daily update vs legacy reporting period */
  isDaily: boolean;
  /** Whether this edition is a quiet-day update (Research-supplied flag only) */
  isQuietDay: boolean;
  /** Strictly Research-approved summary paragraphs (never fabricated) */
  summaryParagraphs: string[];
  /** True when at least one approved summary paragraph exists */
  hasApprovedSummary: boolean;
  /** Transparent fallback notice when no approved summary is present */
  unavailableMessage: string;
  /** Validated external URL to the complete published record, when supplied */
  completeRecordUrl: string | null;
}

export interface UnifiedPublicationOption {
  id: string;
  label: string;
  isDaily: boolean;
  isLatest: boolean;
  evidenceCutoffLabel: string;
}

export interface DcmLegendDefinitionItem {
  code: 'G' | 'A' | 'O' | 'R' | 'X';
  colourName: string;
  classification: string;
  hex: string;
  definition: string;
}

/**
 * Canonical five DCM classifications preserving exact palette hex values and AEO definitions.
 * Contains no scores, rankings, or additional substantive classifications.
 */
export const DCM_LEGEND_DEFINITIONS: DcmLegendDefinitionItem[] = [
  {
    code: 'G',
    colourName: 'Green',
    classification: 'Open',
    hex: DCM_CANONICAL_PALETTE.G.hex,
    definition:
      'Affirmative and sufficiently broad evidence indicates broadly equal practical political access during the reporting period, with political actors able to organise, communicate, mobilise and campaign without verified material or discriminatory restrictions. No verified pattern of material restriction remains at the cut-off date. Absence of adverse reporting or insufficient evidence is not, by itself, grounds for a Green classification.'
  },
  {
    code: 'A',
    colourName: 'Amber',
    classification: 'Emerging concern',
    hex: DCM_CANONICAL_PALETTE.A.hex,
    definition:
      'A material incident or early evidence of unequal treatment requires monitoring, but the evidence does not yet establish a sustained or substantial restrictive pattern.'
  },
  {
    code: 'O',
    colourName: 'Orange',
    classification: 'Constrained',
    hex: DCM_CANONICAL_PALETTE.O.hex,
    definition:
      'Multiple verified incidents, an identifiable pattern, or an exceptionally serious and well-documented action materially restricts political competition.'
  },
  {
    code: 'R',
    colourName: 'Red',
    classification: 'Severely constrained',
    hex: DCM_CANONICAL_PALETTE.R.hex,
    definition:
      'Serious, sustained or systemic restrictions substantially impair political competition, taking into account their severity, reach, institutional authority and consequences.'
  },
  {
    code: 'X',
    colourName: 'Grey',
    classification: 'Insufficient evidence',
    hex: DCM_CANONICAL_PALETTE.X.hex,
    definition:
      'Available evidence is inadequate to make a responsible classification. Importantly, insufficient evidence does not mean that political competition is open.'
  }
];

/**
 * Returns the current calendar date in West Africa Time (WAT, UTC+01:00) as YYYY-MM-DD.
 */
export function getTodayWatIsoDate(now: Date = new Date()): string {
  const watMs = now.getTime() + 60 * 60 * 1000;
  const watDate = new Date(watMs);
  const y = watDate.getUTCFullYear();
  const m = String(watDate.getUTCMonth() + 1).padStart(2, '0');
  const d = String(watDate.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Resolves the concise "What changed today?" / "Latest published update" section immediately below the map.
 * - Uses "What changed today?" ONLY when activePub is a published daily update dated today (WAT).
 * - Uses "Latest published update" when viewing the newest published edition from an earlier date or legacy period.
 * - Uses an accurately dated heading ("Published update — <period>") when viewing an older historical edition.
 * - Never fabricates incidents, movements, or no-change statements when no approved summary exists.
 */
export function resolveDailyUpdateBanner(
  activePub: DcmPublication | null | undefined,
  latestPub: DcmPublication | null | undefined,
  now: Date = new Date()
): DailyUpdateBannerData {
  if (!activePub || activePub.status !== 'published') {
    return {
      heading: 'Latest published update',
      isTodayDailyEdition: false,
      isLatestEdition: false,
      dateLabel: 'No published edition selected',
      evidenceCutoffLabel: 'Not recorded',
      isDaily: false,
      isQuietDay: false,
      summaryParagraphs: [],
      hasApprovedSummary: false,
      unavailableMessage: TRANSPARENT_MISSING_SUMMARY_MESSAGE,
      completeRecordUrl: null
    };
  }

  const meta = resolvePublicationMetadata(activePub);
  const daily = isDailyPublication(activePub);
  const todayWat = getTodayWatIsoDate(now);
  const isTodayDailyEdition = Boolean(daily && activePub.assessmentDate === todayWat);
  const isLatestEdition = Boolean(latestPub && latestPub.id === activePub.id);

  let heading: string;
  if (isTodayDailyEdition) {
    heading = 'What changed today?';
  } else if (isLatestEdition) {
    heading = 'Latest published update';
  } else {
    heading = `Published update — ${meta.periodLabel}`;
  }

  const urlCheck = sanitizeExternalUrl(activePub.supportingDocumentUrl);
  const completeRecordUrl = urlCheck.valid ? urlCheck.sanitizedUrl : null;

  return {
    heading,
    isTodayDailyEdition,
    isLatestEdition,
    dateLabel: meta.periodLabel,
    evidenceCutoffLabel: meta.evidenceCutoffLabel,
    isDaily: daily,
    isQuietDay: Boolean(activePub.isQuietDay),
    summaryParagraphs: meta.summaryParagraphs,
    hasApprovedSummary: meta.summaryParagraphs.length > 0,
    unavailableMessage: TRANSPARENT_MISSING_SUMMARY_MESSAGE,
    completeRecordUrl
  };
}

/**
 * Builds clean, complete, non-clipped full-width publication selector options.
 * Ordered newest-first so the latest published edition is immediately reachable, while
 * preserving stable publication IDs for both daily updates and legacy reporting periods.
 */
export function buildUnifiedPublicationOptions(
  publishedSortedAsc: DcmPublication[]
): UnifiedPublicationOption[] {
  if (!Array.isArray(publishedSortedAsc) || publishedSortedAsc.length === 0) return [];
  const latestId = publishedSortedAsc[publishedSortedAsc.length - 1]?.id;

  return [...publishedSortedAsc]
    .reverse()
    .map((pub) => {
      const meta = resolvePublicationMetadata(pub);
      const daily = isDailyPublication(pub);
      const label = daily ? `${meta.periodLabel} (Daily)` : meta.periodLabel;
      return {
        id: pub.id,
        label,
        isDaily: daily,
        isLatest: pub.id === latestId,
        evidenceCutoffLabel: meta.evidenceCutoffLabel
      };
    });
}

export type DailyDevelopmentCategory =
  | 'first-assessment'
  | 'colour-change'
  | 'new-evidence-no-change'
  | 'correction';

export interface DailyDevelopmentItem {
  id: string;
  stateCode: string;
  stateName: string;
  classification: string;
  previousClassification: string | null;
  hex: string;
  category: DailyDevelopmentCategory;
  categoryLabel: string;
  headline: string;
  dateLabel: string;
  /** True only when the state's classification colour changed vs the previous edition */
  countsAsColourChange: boolean;
}

export interface ResolvedDailyDevelopments {
  /** Up to 3 highest-priority developments shown immediately below the map */
  featured: DailyDevelopmentItem[];
  /** Full daily record for this edition */
  all: DailyDevelopmentItem[];
  /** True when the edition is a quiet-day review or has zero verified state developments */
  isQuietDay: boolean;
  /** Dated editorial note for quiet-day editions */
  quietDayNote: string;
  /** Count of states whose classification colour actually changed in this edition */
  colourChangeCount: number;
  /** Count of states assessed for the first time in this edition */
  firstAssessmentCount: number;
  /** Count of states with new verified evidence that did not change colour */
  newEvidenceOnlyCount: number;
}

const DEVELOPMENT_CATEGORY_LABELS: Record<DailyDevelopmentCategory, string> = {
  'first-assessment': 'First assessment',
  'colour-change': 'Change of colour',
  'new-evidence-no-change': 'New evidence — no colour change',
  correction: 'Correction'
};

const DEVELOPMENT_PRIORITY: Record<DailyDevelopmentCategory, number> = {
  correction: 0,
  'colour-change': 1,
  'first-assessment': 2,
  'new-evidence-no-change': 3
};

/**
 * Derives up to 3 featured developments plus the full daily record for the selected published edition.
 * - Clearly distinguishes first assessments, colour changes, new evidence without a colour change, and corrections.
 * - Never counts new evidence without a colour change as a colour movement.
 * - Strictly draws text from approved published records (never fabricates incidents).
 */
export function resolveDailyDevelopments(params: {
  activePub: DcmPublication | null | undefined;
  previousPub: DcmPublication | null | undefined;
  evidenceRecords?: DcmEvidenceRecord[];
  incidentRecords?: DcmIncidentRecord[];
  developmentRecords?: DcmIncidentDevelopment[];
}): ResolvedDailyDevelopments {
  const { activePub, previousPub, evidenceRecords = [], developmentRecords = [] } = params;

  if (!activePub || activePub.status !== 'published') {
    return {
      featured: [],
      all: [],
      isQuietDay: true,
      quietDayNote: 'No published edition selected.',
      colourChangeCount: 0,
      firstAssessmentCount: 0,
      newEvidenceOnlyCount: 0
    };
  }

  const activeMeta = resolvePublicationMetadata(activePub);
  const activeView = buildCanonicalPublicationView(activePub);
  const prevView = previousPub ? buildCanonicalPublicationView(previousPub) : null;

  // Public evidence & incident developments explicitly linked to this edition
  const linkedEvidenceByState = new Map<string, DcmEvidenceRecord[]>();
  for (const ev of evidenceRecords) {
    if (!isPubliclyDisplayableEvidence(ev)) continue;
    const links = Array.isArray(ev.linkedPublicationIds) ? ev.linkedPublicationIds : [];
    if (!links.includes(activePub.id)) continue;
    const list = linkedEvidenceByState.get(ev.stateCode) || [];
    list.push(ev);
    linkedEvidenceByState.set(ev.stateCode, list);
  }

  const linkedDevsByState = new Map<string, DcmIncidentDevelopment[]>();
  for (const dev of developmentRecords) {
    if (!isPubliclyDisplayableDevelopment(dev)) continue;
    const links = Array.isArray(dev.linkedPublicationIds) ? dev.linkedPublicationIds : [];
    if (!links.includes(activePub.id)) continue;
    const list = linkedDevsByState.get(dev.stateCode) || [];
    list.push(dev);
    linkedDevsByState.set(dev.stateCode, list);
  }

  const items: DailyDevelopmentItem[] = [];
  const isCorrectionEdition = Boolean(activePub.supersedesPublicationId);

  for (const st of activeView.stateList) {
    if (st.isClassificationUnavailable) continue;

    const prevSt = prevView ? prevView.statesByCode[st.stateCode] : null;
    const stateEv = linkedEvidenceByState.get(st.stateCode) || [];
    const stateDevs = linkedDevsByState.get(st.stateCode) || [];
    const hasLinkedNewEvidence = stateEv.length > 0 || stateDevs.length > 0;

    const wasInsufficient = !prevSt || prevSt.classification === 'Insufficient evidence' || prevSt.isClassificationUnavailable;
    const isSubstantive = st.classification !== 'Insufficient evidence';
    const colourChanged = Boolean(
      prevSt &&
        !prevSt.isClassificationUnavailable &&
        prevSt.classification !== st.classification
    );

    let category: DailyDevelopmentCategory | null = null;
    if (isCorrectionEdition && hasLinkedNewEvidence && !colourChanged) {
      category = 'correction';
    } else if (isSubstantive && wasInsufficient && colourChanged) {
      category = 'first-assessment';
    } else if (colourChanged) {
      category = 'colour-change';
    } else if (!prevSt && isSubstantive && !st.carriedForward) {
      category = 'first-assessment';
    } else if (hasLinkedNewEvidence) {
      category = 'new-evidence-no-change';
    }

    if (!category) continue;

    const latestDev = stateDevs[0];
    const latestEv = stateEv[0];
    const headline =
      (latestDev?.title || '').trim() ||
      (latestEv?.title || '').trim() ||
      (category === 'correction' && activeMeta.revisionNote ? activeMeta.revisionNote : '') ||
      (st.hasApprovedFinding ? st.keyFinding : `${st.stateName} assessed as ${st.classification}.`);

    const dateLabel =
      (latestDev?.developmentDate ? formatIsoDateShort(latestDev.developmentDate) : '') ||
      (latestEv?.sourcePublicationDate ? formatIsoDateShort(latestEv.sourcePublicationDate) : '') ||
      activeMeta.periodLabel;

    items.push({
      id: `${activePub.id}-${st.stateCode}`,
      stateCode: st.stateCode,
      stateName: resolveJurisdictionMeta(st.stateCode)?.name || st.stateName,
      classification: st.classification,
      previousClassification: prevSt && colourChanged ? prevSt.classification : null,
      hex: st.hex,
      category,
      categoryLabel: DEVELOPMENT_CATEGORY_LABELS[category],
      headline,
      dateLabel,
      countsAsColourChange: category === 'colour-change'
    });
  }

  // If this is a correction edition with a revision note but no per-state diff, surface the correction explicitly
  if (isCorrectionEdition && items.length === 0 && activeMeta.revisionNote) {
    items.push({
      id: `${activePub.id}-correction`,
      stateCode: '',
      stateName: 'Edition correction',
      classification: 'Editorial correction',
      previousClassification: null,
      hex: '#0B1F3A',
      category: 'correction',
      categoryLabel: DEVELOPMENT_CATEGORY_LABELS.correction,
      headline: activeMeta.revisionNote,
      dateLabel: activeMeta.periodLabel,
      countsAsColourChange: false
    });
  }

  items.sort((a, b) => {
    const pDiff = DEVELOPMENT_PRIORITY[a.category] - DEVELOPMENT_PRIORITY[b.category];
    if (pDiff !== 0) return pDiff;
    return a.stateName.localeCompare(b.stateName);
  });

  // Support up to 3 editor-selected featured developments configured in the CMS
  const curatedRaw = Array.isArray(activePub.featuredDevelopments)
    ? activePub.featuredDevelopments.slice(0, 3)
    : [];
  const curatedItems: DailyDevelopmentItem[] = [];
  for (let i = 0; i < curatedRaw.length; i++) {
    const cur = curatedRaw[i];
    if (!cur || !cur.stateCode || !(cur.headline || '').trim()) continue;
    const st = activeView.statesByCode[cur.stateCode];
    if (!st || st.isClassificationUnavailable) continue;
    const prevSt = prevView ? prevView.statesByCode[cur.stateCode] : null;
    const colourChanged = Boolean(
      prevSt && !prevSt.isClassificationUnavailable && prevSt.classification !== st.classification
    );
    const cat: DailyDevelopmentCategory = DEVELOPMENT_CATEGORY_LABELS[cur.category]
      ? cur.category
      : 'new-evidence-no-change';

    curatedItems.push({
      id: `${activePub.id}-featured-${i}-${cur.stateCode}`,
      stateCode: st.stateCode,
      stateName: resolveJurisdictionMeta(st.stateCode)?.name || st.stateName,
      classification: st.classification,
      previousClassification: prevSt && colourChanged ? prevSt.classification : null,
      hex: st.hex,
      category: cat,
      categoryLabel: DEVELOPMENT_CATEGORY_LABELS[cat],
      headline: cur.headline.trim(),
      dateLabel: (cur.dateLabel || '').trim() || activeMeta.periodLabel,
      countsAsColourChange: cat === 'colour-change'
    });
  }

  // Merge any curated state items not already in `all`
  const mergedAll = [...items];
  const existingStateCodes = new Set(items.map((x) => x.stateCode));
  for (const cItem of curatedItems) {
    if (!existingStateCodes.has(cItem.stateCode)) {
      mergedAll.push(cItem);
      existingStateCodes.add(cItem.stateCode);
    }
  }

  const featured = curatedItems.length > 0 ? curatedItems.slice(0, 3) : mergedAll.slice(0, 3);

  const colourChangeCount = mergedAll.filter((i) => i.countsAsColourChange).length;
  const firstAssessmentCount = mergedAll.filter((i) => i.category === 'first-assessment').length;
  const newEvidenceOnlyCount = mergedAll.filter((i) => i.category === 'new-evidence-no-change').length;
  const isQuietDay = Boolean(activePub.isQuietDay) || mergedAll.length === 0;

  const quietDayNote =
    activeMeta.summaryParagraphs[0] ||
    `AEO’s review for ${activeMeta.periodLabel} found no verified development warranting a change to the map.`;

  return {
    featured,
    all: mergedAll,
    isQuietDay,
    quietDayNote,
    colourChangeCount,
    firstAssessmentCount,
    newEvidenceOnlyCount
  };
}
