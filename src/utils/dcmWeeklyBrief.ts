import {
  DcmEvidenceRecord,
  DcmIncidentDevelopment,
  DcmIncidentRecord,
  DcmPublication,
  DcmWeeklyBrief,
  NIGERIA_37_JURISDICTIONS
} from '../types/dcm';
import { formatDailyDateLabel, parseIsoDate } from './dcmDaily';
import { getPublicationIsoDate } from './dcmArchive';
import { resolveJurisdictionMeta, resolvePublicDcmPublications } from './dcmConsistency';
import { resolveDailyDevelopments } from './dcmMobile';
import { DEFAULT_DCM_CANONICAL_ORIGIN } from './dcmEditorial';

const VALID_STATE_CODES = new Set(NIGERIA_37_JURISDICTIONS.map((j) => j.code));
const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{3,128}$/;

export function buildWeeklyBriefId(
  reportingStartDate: string,
  reportingEndDate: string,
  existingIds: string[] = []
): string {
  const start = (reportingStartDate || '').trim();
  const end = (reportingEndDate || '').trim();
  const base =
    parseIsoDate(start) && parseIsoDate(end)
      ? `dcm-weekly-${start}-to-${end}`
      : `dcm-weekly-${new Date().toISOString().slice(0, 10)}`;

  const existing = new Set(existingIds);
  if (!existing.has(base)) return base;
  let rev = 2;
  while (existing.has(`${base}-r${rev}`) && rev < 99) {
    rev++;
  }
  return `${base}-r${rev}`;
}

export function formatWeeklyRangeLabel(startIso: string, endIso: string): string {
  const s = parseIsoDate(startIso);
  const e = parseIsoDate(endIso);
  if (!s || !e) return startIso && endIso ? `${startIso} – ${endIso}` : '';
  const startFormatted = formatDailyDateLabel(startIso);
  const endFormatted = formatDailyDateLabel(endIso);
  if (s.year === e.year && s.month === e.month) {
    return `${s.day} – ${endFormatted}`;
  }
  if (s.year === e.year) {
    const startNoYear = startFormatted.replace(new RegExp(`\\s+${s.year}$`), '');
    return `${startNoYear} – ${endFormatted}`;
  }
  return `${startFormatted} – ${endFormatted}`;
}

export function buildWeeklyBriefPermalink(
  briefId: string,
  options?: { origin?: string; relative?: boolean }
): string {
  const cleanId = (briefId || '').trim();
  const relative = cleanId
    ? `/democratic-competitiveness-map/weekly-brief?brief=${encodeURIComponent(cleanId)}`
    : '/democratic-competitiveness-map/weekly-brief';
  if (options?.relative) return relative;
  const origin =
    options?.origin ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : DEFAULT_DCM_CANONICAL_ORIGIN);
  return `${origin.replace(/\/$/, '')}${relative}`;
}

export function buildBroadcastMapUrl(params: {
  publication?: Pick<DcmPublication, 'id' | 'assessmentDate' | 'periodEnd' | 'periodStart'> | null;
  stateName?: string | null;
  origin?: string;
  relative?: boolean;
}): string {
  const search = new URLSearchParams();
  if (params.publication?.id) {
    search.set('publication', params.publication.id);
    const iso =
      params.publication.assessmentDate ||
      params.publication.periodEnd ||
      params.publication.periodStart ||
      '';
    if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso)) {
      search.set('date', iso);
    }
  }
  if (params.stateName) {
    const meta = resolveJurisdictionMeta(params.stateName);
    search.set('state', meta ? meta.name : params.stateName);
  }
  const qs = search.toString();
  const relative = `/democratic-competitiveness-map/broadcast${qs ? `?${qs}` : ''}`;
  if (params.relative) return relative;
  const origin =
    params.origin ||
    (typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : DEFAULT_DCM_CANONICAL_ORIGIN);
  return `${origin.replace(/\/$/, '')}${relative}`;
}

/**
 * Strictly returns published weekly briefs ordered newest reportingEndDate first.
 * Drafts and approved-unpublished briefs are NEVER exposed publicly.
 */
export function resolvePublicWeeklyBriefs(briefs: DcmWeeklyBrief[]): DcmWeeklyBrief[] {
  return (briefs || [])
    .filter((b) => Boolean(b && b.id && b.status === 'published'))
    .sort((a, b) => {
      const endCmp = (b.reportingEndDate || '').localeCompare(a.reportingEndDate || '');
      if (endCmp !== 0) return endCmp;
      const pubCmp = (b.publishedAt || '').localeCompare(a.publishedAt || '');
      if (pubCmp !== 0) return pubCmp;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
}

export interface WeeklyBriefSelectionResolution {
  activeBrief: DcmWeeklyBrief | null;
  requestedBriefId: string | null;
  isPermalinkLocked: boolean;
  notice: string | null;
}

export function resolveSelectedWeeklyBrief(
  publicBriefs: DcmWeeklyBrief[],
  search: string
): WeeklyBriefSelectionResolution {
  const params = new URLSearchParams(search || '');
  const requested = (params.get('brief') || '').trim() || null;

  if (publicBriefs.length === 0) {
    return {
      activeBrief: null,
      requestedBriefId: requested,
      isPermalinkLocked: false,
      notice: requested
        ? 'The requested weekly analytical brief is not currently published.'
        : null
    };
  }

  if (requested) {
    const found = publicBriefs.find((b) => b.id === requested);
    if (found) {
      return {
        activeBrief: found,
        requestedBriefId: requested,
        isPermalinkLocked: true,
        notice: null
      };
    }
    return {
      activeBrief: publicBriefs[0],
      requestedBriefId: requested,
      isPermalinkLocked: false,
      notice: `Weekly brief "${requested}" was not found among published editions. Showing the latest published weekly analytical brief instead.`
    };
  }

  return {
    activeBrief: publicBriefs[0],
    requestedBriefId: null,
    isPermalinkLocked: false,
    notice: null
  };
}

export interface WeeklyBriefValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateWeeklyBrief(
  brief: Partial<DcmWeeklyBrief>,
  options?: {
    isAuthorizedAdmin?: boolean;
    actorUid?: string | null;
  }
): WeeklyBriefValidationResult {
  const errors: string[] = [];

  if (options?.isAuthorizedAdmin === false) {
    errors.push('Only signed-in authorised AEO administrators may save or publish Weekly Analytical Briefs.');
  }

  if (!brief.id || !VALID_ID_REGEX.test(brief.id)) {
    errors.push('Weekly brief ID must be 3–128 alphanumeric, hyphen, or underscore characters.');
  }

  const title = (brief.title || '').trim();
  if (title.length < 5 || title.length > 240) {
    errors.push('Title must be between 5 and 240 characters.');
  }

  const start = parseIsoDate(brief.reportingStartDate || '');
  const end = parseIsoDate(brief.reportingEndDate || '');
  if (!start) {
    errors.push('Reporting start date must be a valid YYYY-MM-DD date.');
  }
  if (!end) {
    errors.push('Reporting end date must be a valid YYYY-MM-DD date.');
  }
  if (start && end && (brief.reportingStartDate || '') > (brief.reportingEndDate || '')) {
    errors.push('Reporting start date cannot be after reporting end date.');
  }

  const status = brief.status || 'draft';
  if (!['draft', 'approved', 'published'].includes(status)) {
    errors.push('Status must be draft, approved, or published.');
  }

  const summary = (brief.summary || '').trim();
  const keyPatterns = (brief.keyPatterns || '').trim();
  const crossState = (brief.crossStateComparison || '').trim();
  const remedies = (brief.remediesAndResponses || '').trim();

  if (summary.length > 10000) errors.push('Executive summary must not exceed 10,000 characters.');
  if (keyPatterns.length > 12000) errors.push('Key patterns section must not exceed 12,000 characters.');
  if (crossState.length > 12000) errors.push('Cross-state comparison must not exceed 12,000 characters.');
  if (remedies.length > 10000) errors.push('Remedies and responses section must not exceed 10,000 characters.');

  if (status === 'approved' || status === 'published') {
    if (summary.length < 20) {
      errors.push('Approved or published Weekly Briefs require an executive summary answering what mattered across the week (at least 20 characters).');
    }
    if (keyPatterns.length < 20) {
      errors.push('Approved or published Weekly Briefs must explain cross-week patterns (at least 20 characters in Key Patterns).');
    }
    if (!brief.approvalRecord || brief.approvalRecord.approved !== true) {
      errors.push('Documented editorial approval is required before approving or publishing a Weekly Analytical Brief.');
    } else if (options?.actorUid && brief.approvalRecord.recordedByUid !== options.actorUid) {
      errors.push('Approval recorder UID must match the signed-in administrator.');
    }
  }

  if (status === 'published' && (!brief.publishedAt || brief.publishedAt.trim().length < 10)) {
    errors.push('Published Weekly Briefs require an ISO publication timestamp.');
  }

  const stateCodes = brief.highlightedStateCodes || [];
  if (stateCodes.length > 37) {
    errors.push('Highlighted state codes cannot exceed 37 jurisdictions.');
  }
  for (const code of stateCodes) {
    if (!VALID_STATE_CODES.has(code)) {
      errors.push(`Invalid state code in highlighted states: "${code}".`);
    }
  }

  const linkedIds = brief.linkedPublicationIds || [];
  if (linkedIds.length > 60) {
    errors.push('Linked publication IDs cannot exceed 60 editions.');
  }

  return { valid: errors.length === 0, errors };
}

export interface WeeklyApprovedSourceDigest {
  editionsInWindow: DcmPublication[];
  colourChanges: {
    dateIso: string;
    publicationId: string;
    stateCode: string;
    stateName: string;
    previousClassification: string | null;
    classification: string;
    headline: string;
  }[];
  newEvidenceStates: {
    dateIso: string;
    publicationId: string;
    stateCode: string;
    stateName: string;
    classification: string;
    headline: string;
  }[];
  remediesInWindow: {
    dateIso: string;
    stateCode: string;
    stateName: string;
    incidentTitle: string;
    title: string;
    description: string;
  }[];
  suggestedStateCodes: string[];
  suggestedPublicationIds: string[];
}

/**
 * Inspects strictly approved, published daily/period DCM records within the reporting window
 * so editors can synthesize cross-state patterns, remedies, and links without manually
 * concatenating 7 daily updates.
 */
export function summarizeApprovedDailyRecordsInWindow(params: {
  allPublications: DcmPublication[];
  evidenceRecords: DcmEvidenceRecord[];
  incidentRecords: DcmIncidentRecord[];
  developmentRecords: DcmIncidentDevelopment[];
  startDateIso: string;
  endDateIso: string;
}): WeeklyApprovedSourceDigest {
  const { allPublications, evidenceRecords, incidentRecords, developmentRecords, startDateIso, endDateIso } = params;
  const publishedAsc = resolvePublicDcmPublications(allPublications);

  const editionsInWindow: DcmPublication[] = [];
  const colourChanges: WeeklyApprovedSourceDigest['colourChanges'] = [];
  const newEvidenceStates: WeeklyApprovedSourceDigest['newEvidenceStates'] = [];
  const stateCodeSet = new Set<string>();

  for (let i = 0; i < publishedAsc.length; i++) {
    const pub = publishedAsc[i];
    const iso = getPublicationIsoDate(pub);
    if (!iso || iso < startDateIso || iso > endDateIso) continue;

    editionsInWindow.push(pub);
    const prevPub = i > 0 ? publishedAsc[i - 1] : null;
    const devs = resolveDailyDevelopments({
      activePub: pub,
      previousPub: prevPub,
      evidenceRecords,
      incidentRecords,
      developmentRecords
    });

    for (const item of devs.all) {
      if (item.stateCode) stateCodeSet.add(item.stateCode);
      if (item.category === 'colour-change' || item.category === 'first-assessment') {
        colourChanges.push({
          dateIso: iso,
          publicationId: pub.id,
          stateCode: item.stateCode,
          stateName: item.stateName,
          previousClassification: item.previousClassification || null,
          classification: item.classification,
          headline: item.headline
        });
      } else if (item.category === 'new-evidence-no-change') {
        newEvidenceStates.push({
          dateIso: iso,
          publicationId: pub.id,
          stateCode: item.stateCode,
          stateName: item.stateName,
          classification: item.classification,
          headline: item.headline
        });
      }
    }
  }

  const incidentById = new Map(
    (incidentRecords || [])
      .filter((inc) => inc.status === 'published' && inc.visibility === 'public')
      .map((inc) => [inc.id, inc])
  );

  const remediesInWindow: WeeklyApprovedSourceDigest['remediesInWindow'] = [];
  for (const dev of developmentRecords || []) {
    if (dev.status !== 'published' || dev.visibility !== 'public') continue;
    if (!dev.isRemedyOrFollowUp && dev.developmentType !== 'Subsequent access / remedy') continue;
    if (!dev.developmentDate || dev.developmentDate < startDateIso || dev.developmentDate > endDateIso) continue;
    const inc = incidentById.get(dev.incidentId);
    const meta = resolveJurisdictionMeta(dev.stateCode);
    if (meta) stateCodeSet.add(meta.code);
    remediesInWindow.push({
      dateIso: dev.developmentDate,
      stateCode: dev.stateCode,
      stateName: meta?.name || dev.stateCode,
      incidentTitle: inc?.title || dev.incidentId,
      title: dev.title,
      description: dev.approvedDescription
    });
  }

  remediesInWindow.sort((a, b) => b.dateIso.localeCompare(a.dateIso));

  return {
    editionsInWindow: [...editionsInWindow].reverse(),
    colourChanges,
    newEvidenceStates,
    remediesInWindow,
    suggestedStateCodes: Array.from(stateCodeSet).sort(),
    suggestedPublicationIds: editionsInWindow.map((p) => p.id)
  };
}
