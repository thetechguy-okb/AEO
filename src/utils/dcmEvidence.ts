import {
  DcmApprovalRecord,
  DcmEvidenceRecord,
  DcmEvidenceVerificationStatus,
  DcmIncidentDevelopment,
  DcmIncidentDevelopmentType,
  DcmIncidentRecord,
  DcmInstitutionalResponse,
  DcmMonitoringDomain,
  DcmPrivateNoteRecord,
  DcmPublication,
  DcmSourceReference,
  DcmTariffVenueRecord,
  DCM_DEVELOPMENT_TYPES,
  DCM_EVIDENCE_VERIFICATION_STATUSES,
  DCM_MONITORING_DOMAINS,
  DCM_TARIFF_RECORD_TYPES,
  NIGERIA_37_JURISDICTIONS
} from '../types/dcm';
import {
  CanonicalStateView,
  resolveJurisdictionMeta,
  resolvePublicationMetadata,
  resolveCanonicalStateView
} from './dcmConsistency';
import { getDcmChronoTimestamp } from './dcmComparison';
import { parseIsoDate, validateApprovalRecord } from './dcmDaily';

const DOC_ID_REGEX = /^[a-zA-Z0-9_-]{3,128}$/;
const CANONICAL_STATE_CODES = new Set(NIGERIA_37_JURISDICTIONS.map((j) => j.code));

export interface Stage3ValidationOptions {
  isAuthorizedAdmin: boolean;
  actorUid?: string;
  existingDoc?: { id: string; status: string } | null;
}

export interface Stage3ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Strictly validates and normalizes external source URLs.
 * Only `https://` and `http://` URLs with a valid hostname are accepted.
 * Blocks `javascript:`, `data:`, `vbscript:`, `file:`, and malformed links.
 */
export function sanitizeExternalUrl(rawUrl: string | undefined | null): {
  valid: boolean;
  sanitizedUrl: string | null;
  error?: string;
} {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    return { valid: true, sanitizedUrl: null };
  }
  if (trimmed.length > 2048) {
    return { valid: false, sanitizedUrl: null, error: 'Source URL exceeds maximum length (2048 characters).' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return {
        valid: false,
        sanitizedUrl: null,
        error: `Unsafe URL protocol "${parsed.protocol}". Only https:// and http:// source URLs are permitted.`
      };
    }
    if (!parsed.hostname || !parsed.hostname.includes('.')) {
      return {
        valid: false,
        sanitizedUrl: null,
        error: 'Source URL must include a valid public domain name.'
      };
    }
    return { valid: true, sanitizedUrl: parsed.toString() };
  } catch {
    return {
      valid: false,
      sanitizedUrl: null,
      error: 'Source URL is not a valid web address (must start with https:// or http://).'
    };
  }
}

export function formatIsoDateShort(isoDate: string | undefined): string {
  if (!isoDate) return '';
  const parsed = parseIsoDate(isoDate);
  if (!parsed) return isoDate;
  const months = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'
  ];
  return `${parsed.day} ${months[parsed.month - 1]} ${parsed.year}`;
}

export function buildVersionedRecordId(baseId: string, existingIds: string[] = []): string {
  const cleanRoot = baseId.replace(/-r\d+$/, '');
  const idSet = new Set(existingIds);
  if (!idSet.has(baseId)) return baseId;
  let rev = 2;
  while (idSet.has(`${cleanRoot}-r${rev}`)) {
    rev++;
  }
  return `${cleanRoot}-r${rev}`;
}

function getNextRevisionNumber(currentRevision: number | undefined, newId: string): number {
  const match = /-r(\d+)$/.exec(newId);
  if (match) return Math.max(2, Number(match[1]));
  return (currentRevision || 1) + 1;
}

// ============================================================================
// PRIVACY & PUBLIC DISPLAY GATES
// ============================================================================

function hasValidPublicApproval(approval: DcmApprovalRecord | undefined): boolean {
  if (!approval || approval.approved !== true) return false;
  const recorder = (approval.recordedByUid || approval.approvedByUid || '').trim();
  return recorder.length > 0;
}

/**
 * Returns true ONLY when an evidence record is explicitly approved, published, marked public,
 * and NOT an unverified private lead.
 */
export function isPubliclyDisplayableEvidence(ev: DcmEvidenceRecord | null | undefined): boolean {
  if (!ev) return false;
  if (ev.status !== 'published') return false;
  if (ev.visibility !== 'public') return false;
  if (ev.verificationStatus === 'Unverified Lead (Private)') return false;
  if (!hasValidPublicApproval(ev.approvalRecord)) return false;
  return true;
}

export function isPubliclyDisplayableIncident(inc: DcmIncidentRecord | null | undefined): boolean {
  if (!inc) return false;
  if (inc.status !== 'published') return false;
  if (inc.visibility !== 'public') return false;
  if (!hasValidPublicApproval(inc.approvalRecord)) return false;
  return true;
}

export function isPubliclyDisplayableDevelopment(dev: DcmIncidentDevelopment | null | undefined): boolean {
  if (!dev) return false;
  if (dev.status !== 'published') return false;
  if (dev.visibility !== 'public') return false;
  if (!hasValidPublicApproval(dev.approvalRecord)) return false;
  return true;
}

// ============================================================================
// VERSIONED CORRECTION DRAFT FACTORIES (PRESERVE PUBLISHED ORIGINALS)
// ============================================================================

export function createEvidenceCorrectionDraft(
  publishedEvidence: DcmEvidenceRecord,
  existingIds: string[],
  actorUid?: string
): DcmEvidenceRecord {
  const now = Date.now();
  const nextId = buildVersionedRecordId(publishedEvidence.id, existingIds);
  return {
    ...publishedEvidence,
    id: nextId,
    status: 'draft',
    supersedesEvidenceId: publishedEvidence.id,
    revisionNumber: getNextRevisionNumber(publishedEvidence.revisionNumber, nextId),
    approvalRecord: undefined,
    publishedAt: undefined,
    createdAt: now,
    updatedAt: now,
    createdByUid: actorUid || publishedEvidence.createdByUid,
    updatedByUid: actorUid || publishedEvidence.updatedByUid
  };
}

export function createIncidentCorrectionDraft(
  publishedIncident: DcmIncidentRecord,
  existingIds: string[],
  actorUid?: string
): DcmIncidentRecord {
  const now = Date.now();
  const nextId = buildVersionedRecordId(publishedIncident.id, existingIds);
  return {
    ...publishedIncident,
    id: nextId,
    status: 'draft',
    supersedesIncidentId: publishedIncident.id,
    revisionNumber: getNextRevisionNumber(publishedIncident.revisionNumber, nextId),
    approvalRecord: undefined,
    publishedAt: undefined,
    createdAt: now,
    updatedAt: now,
    createdByUid: actorUid || publishedIncident.createdByUid,
    updatedByUid: actorUid || publishedIncident.updatedByUid
  };
}

export function createDevelopmentCorrectionDraft(
  publishedDev: DcmIncidentDevelopment,
  existingIds: string[],
  actorUid?: string
): DcmIncidentDevelopment {
  const now = Date.now();
  const nextId = buildVersionedRecordId(publishedDev.id, existingIds);
  return {
    ...publishedDev,
    id: nextId,
    status: 'draft',
    supersedesDevelopmentId: publishedDev.id,
    revisionNumber: getNextRevisionNumber(publishedDev.revisionNumber, nextId),
    approvalRecord: undefined,
    publishedAt: undefined,
    createdAt: now,
    updatedAt: now,
    createdByUid: actorUid || publishedDev.createdByUid,
    updatedByUid: actorUid || publishedDev.updatedByUid
  };
}

// ============================================================================
// STRICT VALIDATORS (CMS ADMIN + PUBLISHING SAFEGUARDS)
// ============================================================================

export function validateEvidenceRecord(
  record: Partial<DcmEvidenceRecord>,
  options: Stage3ValidationOptions
): Stage3ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!options.isAuthorizedAdmin) {
    errors.push('Unauthorised action: Only an authorised AEO administrator can create, edit, or publish evidence records.');
  }

  if (options.existingDoc && options.existingDoc.status === 'published') {
    errors.push(
      `Historical protection: Published evidence record "${options.existingDoc.id}" is immutable and cannot be overwritten. Issue a versioned correction instead.`
    );
  }

  if (!record.id || !DOC_ID_REGEX.test(record.id)) {
    errors.push('A valid unique evidence ID (3–128 alphanumeric, hyphen, or underscore characters) is required.');
  }

  if (!record.stateCode || !CANONICAL_STATE_CODES.has(record.stateCode)) {
    errors.push('A valid Nigerian state or FCT jurisdiction code is required.');
  }

  if (!record.title || record.title.trim().length < 3 || record.title.trim().length > 240) {
    errors.push('Evidence title (3–240 characters) is required.');
  }

  if (!record.publicDescription || record.publicDescription.trim().length < 10 || record.publicDescription.trim().length > 5000) {
    errors.push('Approved public description (10–5000 characters) is required.');
  }

  if (!record.sourceName || record.sourceName.trim().length < 2 || record.sourceName.trim().length > 200) {
    errors.push('Source name (2–200 characters) is required.');
  }

  if (!record.sourcePublicationDate || !parseIsoDate(record.sourcePublicationDate)) {
    errors.push('A valid source publication date (YYYY-MM-DD) is required.');
  }

  if (record.eventDate && !parseIsoDate(record.eventDate)) {
    errors.push('Event date must be a valid YYYY-MM-DD date.');
  }

  if (record.aeoReviewDate && !parseIsoDate(record.aeoReviewDate)) {
    errors.push('AEO review date must be a valid YYYY-MM-DD date.');
  }

  if (
    record.monitoringDomain &&
    !DCM_MONITORING_DOMAINS.includes(record.monitoringDomain as DcmMonitoringDomain)
  ) {
    errors.push('Monitoring domain must be one of the 5 approved AEO monitoring domains.');
  }

  if (record.practicalEffect && record.practicalEffect.trim().length > 2000) {
    errors.push('Practical effect on political participation must be 2000 characters or fewer.');
  }

  if (record.tariffRecord) {
    const tr = record.tariffRecord;
    if (!tr.recordType || !DCM_TARIFF_RECORD_TYPES.includes(tr.recordType)) {
      errors.push(
        'Tariff / venue record type must be Published tariff, Invoice, Payment, Waiver, or Refusal.'
      );
    }
    if (!tr.authority || tr.authority.trim().length < 2 || tr.authority.trim().length > 200) {
      errors.push('Tariff / venue record requires the issuing authority (2–200 characters).');
    }
    if (!tr.transactionDate || !parseIsoDate(tr.transactionDate)) {
      errors.push('Tariff / venue record requires a valid date (YYYY-MM-DD).');
    }
    if (!tr.category || tr.category.trim().length < 2 || tr.category.trim().length > 120) {
      errors.push('Tariff / venue record requires a category (2–120 characters, e.g. Billboard or Public venue).');
    }
    if (tr.amountOrTerms && tr.amountOrTerms.trim().length > 240) {
      errors.push('Tariff / venue amount or terms must be 240 characters or fewer.');
    }
    if (tr.comparableTransaction && tr.comparableTransaction.trim().length > 500) {
      errors.push('Comparable within-state transaction note must be 500 characters or fewer.');
    }
    if (!tr.practicalEffect || tr.practicalEffect.trim().length < 5 || tr.practicalEffect.trim().length > 1000) {
      errors.push('Tariff / venue record requires a practical effect description (5–1000 characters).');
    }
  }

  const urlCheck = sanitizeExternalUrl(record.sourceUrl);
  if (!urlCheck.valid) {
    errors.push(urlCheck.error || 'Invalid source URL.');
  }

  const hasDocRef = Boolean((record.documentReference || '').trim());
  if (!urlCheck.sanitizedUrl && !hasDocRef) {
    errors.push('Either a valid external source URL (https://) or an approved document reference is required.');
  }

  if (
    !record.verificationStatus ||
    !DCM_EVIDENCE_VERIFICATION_STATUSES.includes(record.verificationStatus as DcmEvidenceVerificationStatus)
  ) {
    errors.push('A valid Research-supplied evidence verification status is required.');
  }

  if (record.visibility !== 'public' && record.visibility !== 'private') {
    errors.push('Visibility status must be explicitly set to "public" or "private".');
  }

  if (!record.status || !['draft', 'approved', 'published'].includes(record.status)) {
    errors.push('Publication status must be Draft, Approved, or Published.');
  }

  // Strictly block unverified leads from ever being marked public or published
  if (
    record.verificationStatus === 'Unverified Lead (Private)' &&
    (record.visibility === 'public' || record.status === 'published' || record.status === 'approved')
  ) {
    errors.push(
      'Privacy safeguard: Unverified leads cannot be marked Public, Approved, or Published. Keep unverified leads as Private Drafts or in Confidential Notes.'
    );
  }

  // Disputed claim transparency
  if (record.isDisputed && (!record.disputedClaimNote || record.disputedClaimNote.trim().length < 5)) {
    warnings.push('Evidence is flagged as disputed; consider adding a brief Research-approved disputed claim note.');
  }

  // Institutional response date validation if provided
  if (record.institutionalResponse) {
    const resp = record.institutionalResponse;
    if (resp.requestedDate && !parseIsoDate(resp.requestedDate)) {
      errors.push('Institutional response request date must be a valid YYYY-MM-DD date.');
    }
    if (resp.responseDate && !parseIsoDate(resp.responseDate)) {
      errors.push('Institutional response date must be a valid YYYY-MM-DD date.');
    }
    if (resp.received && (!resp.publicSummary || resp.publicSummary.trim().length < 5)) {
      warnings.push('Institutional response is marked received; include the approved public response summary where available.');
    }
  }

  // Mandatory Research approval reference + admin recorder identity before approval or publication
  if (record.status === 'approved' || record.status === 'published') {
    errors.push(...validateApprovalRecord(record.approvalRecord, options.actorUid));
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings
  };
}

export function validateIncidentRecord(
  record: Partial<DcmIncidentRecord>,
  options: Stage3ValidationOptions
): Stage3ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!options.isAuthorizedAdmin) {
    errors.push('Unauthorised action: Only an authorised AEO administrator can create, edit, or publish incident records.');
  }

  if (options.existingDoc && options.existingDoc.status === 'published') {
    errors.push(
      `Historical protection: Published incident record "${options.existingDoc.id}" is immutable and cannot be overwritten. Issue a versioned correction instead.`
    );
  }

  if (!record.id || !DOC_ID_REGEX.test(record.id)) {
    errors.push('A valid unique incident ID (3–128 alphanumeric, hyphen, or underscore characters) is required.');
  }

  if (!record.stateCode || !CANONICAL_STATE_CODES.has(record.stateCode)) {
    errors.push('A valid Nigerian state or FCT jurisdiction code is required.');
  }

  if (!record.title || record.title.trim().length < 3 || record.title.trim().length > 240) {
    errors.push('Incident title (3–240 characters) is required.');
  }

  if (!record.summary || record.summary.trim().length < 10 || record.summary.trim().length > 5000) {
    errors.push('Approved incident overview (10–5000 characters) is required.');
  }

  if (!record.researchStatusLabel || record.researchStatusLabel.trim().length < 2 || record.researchStatusLabel.trim().length > 120) {
    errors.push('Research-supplied incident status label (2–120 characters) is required.');
  }

  if (!record.firstReportedDate || !parseIsoDate(record.firstReportedDate)) {
    errors.push('A valid first reported date (YYYY-MM-DD) is required.');
  }

  if (
    record.monitoringDomain &&
    !DCM_MONITORING_DOMAINS.includes(record.monitoringDomain as DcmMonitoringDomain)
  ) {
    errors.push('Incident monitoring domain must be one of the 5 approved AEO monitoring domains.');
  }

  if (record.practicalEffect && record.practicalEffect.trim().length > 2000) {
    errors.push('Incident practical effect must be 2000 characters or fewer.');
  }

  if (record.visibility !== 'public' && record.visibility !== 'private') {
    errors.push('Visibility status must be explicitly set to "public" or "private".');
  }

  if (!record.status || !['draft', 'approved', 'published'].includes(record.status)) {
    errors.push('Publication status must be Draft, Approved, or Published.');
  }

  if (record.status === 'approved' || record.status === 'published') {
    errors.push(...validateApprovalRecord(record.approvalRecord, options.actorUid));
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function validateIncidentDevelopment(
  dev: Partial<DcmIncidentDevelopment>,
  options: Stage3ValidationOptions
): Stage3ValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!options.isAuthorizedAdmin) {
    errors.push('Unauthorised action: Only an authorised AEO administrator can manage incident developments.');
  }

  if (options.existingDoc && options.existingDoc.status === 'published') {
    errors.push(
      `Historical protection: Published incident development "${options.existingDoc.id}" is immutable and cannot be overwritten. Issue a versioned correction instead.`
    );
  }

  if (!dev.id || !DOC_ID_REGEX.test(dev.id)) {
    errors.push('A valid unique development ID (3–128 characters) is required.');
  }

  if (!dev.incidentId || !DOC_ID_REGEX.test(dev.incidentId)) {
    errors.push('A parent Incident ID is required to associate this development.');
  }

  if (!dev.stateCode || !CANONICAL_STATE_CODES.has(dev.stateCode)) {
    errors.push('A valid Nigerian state or FCT jurisdiction code is required.');
  }

  if (!dev.developmentDate || !parseIsoDate(dev.developmentDate)) {
    errors.push('A valid development date (YYYY-MM-DD) is required.');
  }

  if (!dev.title || dev.title.trim().length < 3 || dev.title.trim().length > 240) {
    errors.push('Development title (3–240 characters) is required.');
  }

  if (!dev.approvedDescription || dev.approvedDescription.trim().length < 10 || dev.approvedDescription.trim().length > 5000) {
    errors.push('Approved development description (10–5000 characters) is required.');
  }

  if (!dev.researchStatusLabel || dev.researchStatusLabel.trim().length < 2 || dev.researchStatusLabel.trim().length > 120) {
    errors.push('Research-supplied development status label is required.');
  }

  if (
    dev.developmentType &&
    !DCM_DEVELOPMENT_TYPES.includes(dev.developmentType as DcmIncidentDevelopmentType)
  ) {
    errors.push('Development type must be Initial incident, Institutional / police response, Subsequent access / remedy, or Editorial update.');
  }

  if (dev.visibility !== 'public' && dev.visibility !== 'private') {
    errors.push('Visibility status must be explicitly set to "public" or "private".');
  }

  if (!dev.status || !['draft', 'approved', 'published'].includes(dev.status)) {
    errors.push('Publication status must be Draft, Approved, or Published.');
  }

  const refs = Array.isArray(dev.sourceReferences) ? dev.sourceReferences : [];
  if (dev.status === 'published' && refs.length === 0) {
    errors.push('At least one dated source reference (URL or approved document reference) is required before publishing a development.');
  }

  refs.forEach((ref, idx) => {
    if (!ref.sourceName || !ref.sourceName.trim()) {
      errors.push(`Source reference #${idx + 1} is missing a source name.`);
    }
    if (!ref.publicationDate || !parseIsoDate(ref.publicationDate)) {
      errors.push(`Source reference #${idx + 1} requires a valid publication date (YYYY-MM-DD).`);
    }
    const check = sanitizeExternalUrl(ref.url);
    if (!check.valid) {
      errors.push(`Source reference #${idx + 1}: ${check.error}`);
    }
    if (!check.sanitizedUrl && !(ref.documentReference || '').trim()) {
      errors.push(`Source reference #${idx + 1} must provide either a valid https:// URL or a document reference.`);
    }
  });

  if (dev.status === 'approved' || dev.status === 'published') {
    errors.push(...validateApprovalRecord(dev.approvalRecord, options.actorUid));
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function validatePrivateNoteRecord(
  note: Partial<DcmPrivateNoteRecord>,
  options: { isAuthorizedAdmin: boolean; actorUid?: string }
): Stage3ValidationResult {
  const errors: string[] = [];
  if (!options.isAuthorizedAdmin || !options.actorUid) {
    errors.push('Unauthorised action: Only an authorised AEO administrator can access or save confidential notes.');
  }
  if (!note.id || !DOC_ID_REGEX.test(note.id)) {
    errors.push('A valid private note ID is required.');
  }
  if (!note.targetId || !DOC_ID_REGEX.test(note.targetId)) {
    errors.push('A target record ID is required for the confidential note.');
  }
  if (!note.stateCode || !CANONICAL_STATE_CODES.has(note.stateCode)) {
    errors.push('A valid jurisdiction code is required.');
  }
  const hasContent = Boolean(
    (note.confidentialNotes || '').trim() ||
      (note.confidentialContacts || '').trim() ||
      (note.unverifiedLeads || '').trim()
  );
  if (!hasContent) {
    errors.push('Confidential note must contain at least one note, contact, or unverified lead entry.');
  }
  return { valid: errors.length === 0, errors, warnings: [] };
}

// ============================================================================
// CANONICAL STATE ASSESSMENT PANEL RESOLVER (SECTIONS A, B, C, D, E)
// ============================================================================

export interface ResolvedEvidenceDisplayItem {
  id: string;
  stateCode: string;
  incidentId?: string;
  title: string;
  publicDescription: string;
  sourceName: string;
  sourcePublicationDate: string;
  sourceDateDisplay: string;
  eventDate?: string;
  eventDateDisplay: string;
  aeoReviewDate?: string;
  aeoReviewDateDisplay: string;
  monitoringDomain?: DcmMonitoringDomain;
  practicalEffect: string;
  tariffRecord: DcmTariffVenueRecord | null;
  safeSourceUrl: string | null;
  documentReference: string;
  verificationStatus: DcmEvidenceVerificationStatus;
  isDisputed: boolean;
  disputedClaimNote: string;
  institutionalResponse: DcmInstitutionalResponse | null;
  approvalReference: string;
  revisionNumber: number;
  supersedesEvidenceId?: string;
  publishedAt?: string;
  reviewDateDisplay: string;
}

export interface ResolvedDevelopmentDisplayItem {
  id: string;
  incidentId: string;
  developmentDate: string;
  developmentDateDisplay: string;
  title: string;
  approvedDescription: string;
  researchStatusLabel: string;
  developmentType?: DcmIncidentDevelopmentType;
  isRemedyOrFollowUp: boolean;
  sourceReferences: Array<{
    sourceName: string;
    publicationDate: string;
    dateDisplay: string;
    safeUrl: string | null;
    documentReference: string;
  }>;
  approvalReference: string;
  revisionNumber: number;
  supersedesDevelopmentId?: string;
}

export interface ResolvedIncidentDisplayItem {
  id: string;
  stateCode: string;
  title: string;
  summary: string;
  researchStatusLabel: string;
  firstReportedDate: string;
  firstReportedDateDisplay: string;
  monitoringDomain?: DcmMonitoringDomain;
  practicalEffect: string;
  approvalReference: string;
  revisionNumber: number;
  supersedesIncidentId?: string;
  developments: ResolvedDevelopmentDisplayItem[];
}

export interface ResolvedInstitutionalResponseSummary {
  hasAnyResponseData: boolean;
  requested: boolean | null;
  requestedDateDisplay: string;
  received: boolean | null;
  responseDateDisplay: string;
  rightOfResponseStatusLabel: string;
  responses: Array<{
    evidenceId: string;
    evidenceTitle: string;
    respondentName: string;
    requested: boolean;
    requestedDateDisplay: string;
    received: boolean;
    responseDateDisplay: string;
    publicSummary: string;
  }>;
}

export interface HistoricalStateEditionEntry {
  publicationId: string;
  reportingPeriodLabel: string;
  evidenceCutoffLabel: string;
  isDaily: boolean;
  isSelected: boolean;
  classification: string;
  hex: string;
  hasApprovedFinding: boolean;
  keyFindingPreview: string;
  publishedEvidenceCount: number;
  evidenceTitles: string[];
}

export type DcmStateMovementCategory =
  | 'first-assessment'
  | 'colour-change'
  | 'new-evidence-no-change'
  | 'carried-forward'
  | 'correction'
  | 'insufficient-evidence';

export interface StateAssessmentPanelData {
  stateCode: string;
  stateName: string;
  mapName: string;
  zone: string;
  // A. Classification Overview
  currentView: CanonicalStateView;
  previousView: CanonicalStateView | null;
  previousPeriodLabel: string | null;
  classificationChangedFromPrevious: boolean;
  approvedChangeOrRetentionReason: string;
  hasApprovedChangeOrRetentionReason: boolean;
  movementCategory: DcmStateMovementCategory;
  isEditionCorrection: boolean;
  editionRevisionNote: string;
  // B. Supporting Evidence (edition-scoped + carried-forward inheritance for Abia test)
  supportingEvidence: ResolvedEvidenceDisplayItem[];
  hasNewEvidenceInEdition: boolean;
  inheritedSupportingEvidence: ResolvedEvidenceDisplayItem[];
  effectiveSupportingEvidence: ResolvedEvidenceDisplayItem[];
  underlyingAssessmentDateLabel: string | null;
  underlyingPublicationId: string | null;
  // C. Institutional Response
  institutionalResponse: ResolvedInstitutionalResponseSummary;
  // D. Incident History (edition-scoped + carried-forward inheritance)
  incidents: ResolvedIncidentDisplayItem[];
  inheritedIncidents: ResolvedIncidentDisplayItem[];
  effectiveIncidents: ResolvedIncidentDisplayItem[];
  // E. Historical Information
  historicalEditions: HistoricalStateEditionEntry[];
}

/**
 * Resolves the canonical active versions of published records for a given publication snapshot.
 * - Preserves historical fidelity: if a correction revision (`-r2`) was explicitly linked to a
 *   specific publication OR issued for that publication, it supersedes the prior version (`-r1`)
 *   for that publication while allowing older publications linked exclusively to `-r1` to keep `-r1`!
 */
function filterScopedActiveVersions<
  T extends {
    id: string;
    stateCode: string;
    linkedPublicationIds?: string[];
    publishedAt?: string;
    revisionNumber?: number;
  }
>(
  items: T[],
  stateCode: string,
  targetPub: DcmPublication,
  getSupersededId: (item: T) => string | undefined,
  getAnchorIsoDate: (item: T) => string | undefined
): T[] {
  const targetCutoffTs = getDcmChronoTimestamp(targetPub);

  // Step 1: Scope records belonging to this state and visible as of targetPub
  const scoped = items.filter((item) => {
    if (item.stateCode !== stateCode) return false;
    const links = Array.isArray(item.linkedPublicationIds) ? item.linkedPublicationIds.filter(Boolean) : [];
    if (links.length > 0) {
      return links.includes(targetPub.id);
    }
    // If not explicitly pinned to specific publication IDs, include if dated on or before targetPub's cut-off
    const anchor = getAnchorIsoDate(item);
    if (!anchor) return true;
    const anchorTs = new Date(`${anchor}T00:00:00+01:00`).getTime();
    if (Number.isNaN(anchorTs)) return true;
    return anchorTs <= targetCutoffTs;
  });

  // Step 2: Within this scoped snapshot, suppress any original ID superseded by another item IN THE SAME SNAPSHOT
  const supersededIdsInScope = new Set<string>();
  for (const item of scoped) {
    const sup = getSupersededId(item);
    if (sup) supersededIdsInScope.add(sup);
  }

  return scoped.filter((item) => !supersededIdsInScope.has(item.id));
}

function toSafeSourceRefDisplay(ref: DcmSourceReference) {
  const urlCheck = sanitizeExternalUrl(ref.url);
  return {
    sourceName: ref.sourceName.trim(),
    publicationDate: ref.publicationDate,
    dateDisplay: formatIsoDateShort(ref.publicationDate),
    safeUrl: urlCheck.valid ? urlCheck.sanitizedUrl : null,
    documentReference: (ref.documentReference || '').trim()
  };
}

function mapEvidenceToDisplayItem(ev: DcmEvidenceRecord): ResolvedEvidenceDisplayItem {
  const urlCheck = sanitizeExternalUrl(ev.sourceUrl);
  const explicitReviewIso = (ev.aeoReviewDate || '').trim();
  const fallbackReviewIso = (ev.approvalRecord?.approvedAt || ev.publishedAt || '').slice(0, 10);
  const resolvedReviewIso = explicitReviewIso || fallbackReviewIso;
  const eventIso = (ev.eventDate || '').trim();

  return {
    id: ev.id,
    stateCode: ev.stateCode,
    incidentId: ev.incidentId,
    title: ev.title.trim(),
    publicDescription: ev.publicDescription.trim(),
    sourceName: ev.sourceName.trim(),
    sourcePublicationDate: ev.sourcePublicationDate,
    sourceDateDisplay: formatIsoDateShort(ev.sourcePublicationDate),
    eventDate: eventIso || undefined,
    eventDateDisplay: eventIso ? formatIsoDateShort(eventIso) : '',
    aeoReviewDate: explicitReviewIso || undefined,
    aeoReviewDateDisplay: explicitReviewIso ? formatIsoDateShort(explicitReviewIso) : '',
    monitoringDomain: ev.monitoringDomain,
    practicalEffect: (ev.practicalEffect || '').trim(),
    tariffRecord: ev.tariffRecord || null,
    safeSourceUrl: urlCheck.valid ? urlCheck.sanitizedUrl : null,
    documentReference: (ev.documentReference || '').trim(),
    verificationStatus: ev.verificationStatus,
    isDisputed: Boolean(ev.isDisputed),
    disputedClaimNote: (ev.disputedClaimNote || '').trim(),
    institutionalResponse: ev.institutionalResponse || null,
    approvalReference: ev.approvalRecord?.approvalReference || '',
    revisionNumber: ev.revisionNumber || 1,
    supersedesEvidenceId: ev.supersedesEvidenceId,
    publishedAt: ev.publishedAt,
    reviewDateDisplay: resolvedReviewIso ? formatIsoDateShort(resolvedReviewIso) : ''
  };
}

function mapIncidentsWithDevelopments(
  scopedIncidents: DcmIncidentRecord[],
  scopedDevs: DcmIncidentDevelopment[]
): ResolvedIncidentDisplayItem[] {
  return scopedIncidents.map((inc) => {
    const matchingIds = new Set<string>([inc.id]);
    if (inc.supersedesIncidentId) matchingIds.add(inc.supersedesIncidentId);
    matchingIds.add(inc.id.replace(/-r\d+$/, ''));

    const devsForIncident = scopedDevs
      .filter((d) => matchingIds.has(d.incidentId) || matchingIds.has(d.incidentId.replace(/-r\d+$/, '')))
      .sort((a, b) => {
        const dCmp = (a.developmentDate || '').localeCompare(b.developmentDate || '');
        if (dCmp !== 0) return dCmp;
        return (a.createdAt || 0) - (b.createdAt || 0);
      })
      .map((d): ResolvedDevelopmentDisplayItem => ({
        id: d.id,
        incidentId: d.incidentId,
        developmentDate: d.developmentDate,
        developmentDateDisplay: formatIsoDateShort(d.developmentDate),
        title: d.title.trim(),
        approvedDescription: d.approvedDescription.trim(),
        researchStatusLabel: d.researchStatusLabel.trim(),
        developmentType: d.developmentType,
        isRemedyOrFollowUp: Boolean(d.isRemedyOrFollowUp),
        sourceReferences: (d.sourceReferences || []).map(toSafeSourceRefDisplay),
        approvalReference: d.approvalRecord?.approvalReference || '',
        revisionNumber: d.revisionNumber || 1,
        supersedesDevelopmentId: d.supersedesDevelopmentId
      }));

    return {
      id: inc.id,
      stateCode: inc.stateCode,
      title: inc.title.trim(),
      summary: inc.summary.trim(),
      researchStatusLabel: inc.researchStatusLabel.trim(),
      firstReportedDate: inc.firstReportedDate,
      firstReportedDateDisplay: formatIsoDateShort(inc.firstReportedDate),
      monitoringDomain: inc.monitoringDomain,
      practicalEffect: (inc.practicalEffect || '').trim(),
      approvalReference: inc.approvalRecord?.approvalReference || '',
      revisionNumber: inc.revisionNumber || 1,
      supersedesIncidentId: inc.supersedesIncidentId,
      developments: devsForIncident
    };
  });
}

/**
 * Resolves all five Stage 3 state assessment sections (A–E) plus Stage 1 carried-forward
 * evidence inheritance (the Abia test) from the canonical selected publication and public
 * approved evidence, incidents, and developments. Never invents data or alters classifications.
 */
export function resolveStateAssessmentPanelData(params: {
  selectedPub: DcmPublication;
  previousPub: DcmPublication | null;
  allPublishedSortedAsc: DcmPublication[];
  stateKey: string;
  evidenceRecords: DcmEvidenceRecord[];
  incidentRecords: DcmIncidentRecord[];
  developmentRecords: DcmIncidentDevelopment[];
}): StateAssessmentPanelData {
  const {
    selectedPub,
    previousPub,
    allPublishedSortedAsc,
    stateKey,
    evidenceRecords,
    incidentRecords,
    developmentRecords
  } = params;

  const meta = resolveJurisdictionMeta(stateKey);
  const currentView = resolveCanonicalStateView(selectedPub, stateKey);
  const previousView = previousPub ? resolveCanonicalStateView(previousPub, stateKey) : null;
  const previousPeriodLabel = previousPub ? resolvePublicationMetadata(previousPub).periodLabel : null;

  const stateCode = meta?.code || currentView.stateCode;

  const classificationChangedFromPrevious = Boolean(
    previousView &&
      !currentView.isClassificationUnavailable &&
      !previousView.isClassificationUnavailable &&
      currentView.classification !== previousView.classification
  );

  // Approved reason for changing or retaining classification (strictly from approved state record fields)
  const approvedReason = (
    currentView.classificationRationale ||
    (currentView.hasApprovedFinding ? currentView.keyFinding : '')
  ).trim();
  const hasApprovedChangeOrRetentionReason = approvedReason.length > 0;

  // B. Supporting Evidence (strictly approved public records only)
  const publicEvidenceOnly = (evidenceRecords || []).filter(isPubliclyDisplayableEvidence);
  const scopedEvidence = filterScopedActiveVersions(
    publicEvidenceOnly,
    stateCode,
    selectedPub,
    (ev) => ev.supersedesEvidenceId,
    (ev) => ev.sourcePublicationDate
  ).sort((a, b) => {
    const dateCmp = (b.sourcePublicationDate || '').localeCompare(a.sourcePublicationDate || '');
    if (dateCmp !== 0) return dateCmp;
    return (b.revisionNumber || 1) - (a.revisionNumber || 1);
  });

  const supportingEvidence: ResolvedEvidenceDisplayItem[] = scopedEvidence.map(mapEvidenceToDisplayItem);
  const hasNewEvidenceInEdition = supportingEvidence.length > 0;

  // Carried-forward evidence inheritance (Abia test):
  // When no new evidence was added in the current edition, walk earlier published editions (<= selectedPub)
  // to surface the underlying assessment's approved public evidence instead of showing a blank "0".
  const selectedIndexInAll = (allPublishedSortedAsc || []).findIndex((p) => p.id === selectedPub.id);
  const priorEditionsDesc =
    selectedIndexInAll > 0
      ? [...allPublishedSortedAsc.slice(0, selectedIndexInAll)].reverse()
      : [...(allPublishedSortedAsc || [])]
          .filter((p) => p.id !== selectedPub.id && getDcmChronoTimestamp(p) <= getDcmChronoTimestamp(selectedPub))
          .reverse();

  let inheritedSupportingEvidence: ResolvedEvidenceDisplayItem[] = [];
  let underlyingAssessmentDateLabel: string | null = null;
  let underlyingPublicationId: string | null = null;

  // First check explicit carriedForwardFromPublicationId or lastSubstantiveReviewDate on the state record
  const rawStateRecord =
    selectedPub.classifications?.[stateCode] ||
    selectedPub.classifications?.[currentView.stateName] ||
    selectedPub.classifications?.[currentView.mapName];

  if (rawStateRecord?.carriedForwardFromPublicationId) {
    const originPub = (allPublishedSortedAsc || []).find(
      (p) => p.id === rawStateRecord.carriedForwardFromPublicationId
    );
    if (originPub) {
      underlyingPublicationId = originPub.id;
      underlyingAssessmentDateLabel = resolvePublicationMetadata(originPub).periodLabel;
    }
  }
  if (!underlyingAssessmentDateLabel && currentView.lastSubstantiveReviewDate) {
    underlyingAssessmentDateLabel = formatIsoDateShort(currentView.lastSubstantiveReviewDate) || currentView.lastSubstantiveReviewDate;
  }

  if (!hasNewEvidenceInEdition && !currentView.isClassificationUnavailable && currentView.classification !== 'Insufficient evidence') {
    const seenIds = new Set<string>();
    const supersededAcrossPrior = new Set<string>();
    const collectedRaw: DcmEvidenceRecord[] = [];

    for (const priorPub of priorEditionsDesc) {
      const priorState = resolveCanonicalStateView(priorPub, stateCode);
      const priorScoped = filterScopedActiveVersions(
        publicEvidenceOnly,
        stateCode,
        priorPub,
        (ev) => ev.supersedesEvidenceId,
        (ev) => ev.sourcePublicationDate
      );

      if (priorScoped.length > 0) {
        if (!underlyingPublicationId) {
          underlyingPublicationId = priorPub.id;
        }
        if (!underlyingAssessmentDateLabel) {
          underlyingAssessmentDateLabel = resolvePublicationMetadata(priorPub).periodLabel;
        }
        for (const ev of priorScoped) {
          if (ev.supersedesEvidenceId) supersededAcrossPrior.add(ev.supersedesEvidenceId);
          if (!seenIds.has(ev.id)) {
            seenIds.add(ev.id);
            collectedRaw.push(ev);
          }
        }
      }

      // Stop walking past a classification change once we have found the underlying edition's colour boundary
      if (
        priorState.classification !== currentView.classification &&
        collectedRaw.length > 0
      ) {
        break;
      }
    }

    inheritedSupportingEvidence = collectedRaw
      .filter((ev) => !supersededAcrossPrior.has(ev.id))
      .sort((a, b) => {
        const dateCmp = (b.sourcePublicationDate || '').localeCompare(a.sourcePublicationDate || '');
        if (dateCmp !== 0) return dateCmp;
        return (b.revisionNumber || 1) - (a.revisionNumber || 1);
      })
      .map(mapEvidenceToDisplayItem);
  }

  // If still no underlyingAssessmentDateLabel and classification was retained across earlier editions,
  // find the earliest contiguous edition where this state entered its current classification.
  if (
    !underlyingAssessmentDateLabel &&
    !hasNewEvidenceInEdition &&
    !classificationChangedFromPrevious &&
    currentView.classification !== 'Insufficient evidence' &&
    priorEditionsDesc.length > 0
  ) {
    let earliestContiguousPub: DcmPublication | null = null;
    for (const priorPub of priorEditionsDesc) {
      const priorState = resolveCanonicalStateView(priorPub, stateCode);
      if (priorState.classification === currentView.classification) {
        earliestContiguousPub = priorPub;
      } else {
        break;
      }
    }
    if (earliestContiguousPub) {
      underlyingPublicationId = underlyingPublicationId || earliestContiguousPub.id;
      underlyingAssessmentDateLabel = resolvePublicationMetadata(earliestContiguousPub).periodLabel;
    }
  }

  const effectiveSupportingEvidence = hasNewEvidenceInEdition
    ? supportingEvidence
    : inheritedSupportingEvidence;

  // C. Institutional Response (derived from effective approved public evidence + state's rightOfResponseStatus)
  const structuredResponses = effectiveSupportingEvidence
    .filter((ev) => ev.institutionalResponse && (ev.institutionalResponse.requested || ev.institutionalResponse.received || (ev.institutionalResponse.publicSummary || '').trim()))
    .map((ev) => {
      const resp = ev.institutionalResponse!;
      return {
        evidenceId: ev.id,
        evidenceTitle: ev.title,
        respondentName: (resp.respondentName || '').trim(),
        requested: Boolean(resp.requested),
        requestedDateDisplay: formatIsoDateShort(resp.requestedDate),
        received: Boolean(resp.received),
        responseDateDisplay: formatIsoDateShort(resp.responseDate),
        publicSummary: (resp.publicSummary || '').trim()
      };
    });

  const rorLabel = currentView.rightOfResponseLabel;
  const rorImpliesRequested =
    rorLabel === 'Requested' ||
    rorLabel === 'Pending' ||
    rorLabel === 'Response received' ||
    rorLabel === 'Response incorporated' ||
    rorLabel === 'No response received';
  const rorImpliesReceived =
    rorLabel === 'Response received' || rorLabel === 'Response incorporated';

  const anyRequested =
    structuredResponses.length > 0
      ? structuredResponses.some((r) => r.requested)
      : rorImpliesRequested
        ? true
        : rorLabel === 'Not required'
          ? false
          : null;

  const anyReceived =
    structuredResponses.length > 0
      ? structuredResponses.some((r) => r.received)
      : rorImpliesReceived
        ? true
        : rorLabel === 'No response received' || rorLabel === 'Requested' || rorLabel === 'Pending'
          ? false
          : null;

  const firstReqDate = structuredResponses.find((r) => r.requestedDateDisplay)?.requestedDateDisplay || '';
  const firstRespDate = structuredResponses.find((r) => r.responseDateDisplay)?.responseDateDisplay || '';

  const institutionalResponse: ResolvedInstitutionalResponseSummary = {
    hasAnyResponseData: structuredResponses.length > 0 || (rorLabel !== 'Not specified' && rorLabel !== 'Not recorded'),
    requested: anyRequested,
    requestedDateDisplay: firstReqDate,
    received: anyReceived,
    responseDateDisplay: firstRespDate,
    rightOfResponseStatusLabel: rorLabel,
    responses: structuredResponses
  };

  // D. Incident History (grouped by parent Incident ID, developments sorted chronologically ascending)
  const publicIncidentsOnly = (incidentRecords || []).filter(isPubliclyDisplayableIncident);
  const publicDevsOnly = (developmentRecords || []).filter(isPubliclyDisplayableDevelopment);

  const scopedIncidents = filterScopedActiveVersions(
    publicIncidentsOnly,
    stateCode,
    selectedPub,
    (inc) => inc.supersedesIncidentId,
    (inc) => inc.firstReportedDate
  ).sort((a, b) => (b.firstReportedDate || '').localeCompare(a.firstReportedDate || ''));

  const scopedDevs = filterScopedActiveVersions(
    publicDevsOnly,
    stateCode,
    selectedPub,
    (dev) => dev.supersedesDevelopmentId,
    (dev) => dev.developmentDate
  );

  const incidents: ResolvedIncidentDisplayItem[] = mapIncidentsWithDevelopments(scopedIncidents, scopedDevs);

  // Carry forward earlier incidents when no new incidents are directly linked to the current edition
  let inheritedIncidents: ResolvedIncidentDisplayItem[] = [];
  if (incidents.length === 0 && currentView.classification !== 'Insufficient evidence' && priorEditionsDesc.length > 0) {
    const seenIncIds = new Set<string>();
    const supersededIncIds = new Set<string>();
    const collectedIncs: DcmIncidentRecord[] = [];
    const seenDevIds = new Set<string>();
    const supersededDevIds = new Set<string>();
    const collectedDevs: DcmIncidentDevelopment[] = [];

    for (const priorPub of priorEditionsDesc) {
      const priorIncs = filterScopedActiveVersions(
        publicIncidentsOnly,
        stateCode,
        priorPub,
        (inc) => inc.supersedesIncidentId,
        (inc) => inc.firstReportedDate
      );
      const priorDevs = filterScopedActiveVersions(
        publicDevsOnly,
        stateCode,
        priorPub,
        (dev) => dev.supersedesDevelopmentId,
        (dev) => dev.developmentDate
      );
      for (const inc of priorIncs) {
        if (inc.supersedesIncidentId) supersededIncIds.add(inc.supersedesIncidentId);
        if (!seenIncIds.has(inc.id)) {
          seenIncIds.add(inc.id);
          collectedIncs.push(inc);
        }
      }
      for (const dev of priorDevs) {
        if (dev.supersedesDevelopmentId) supersededDevIds.add(dev.supersedesDevelopmentId);
        if (!seenDevIds.has(dev.id)) {
          seenDevIds.add(dev.id);
          collectedDevs.push(dev);
        }
      }
      if (collectedIncs.length > 0) break;
    }

    inheritedIncidents = mapIncidentsWithDevelopments(
      collectedIncs
        .filter((i) => !supersededIncIds.has(i.id))
        .sort((a, b) => (b.firstReportedDate || '').localeCompare(a.firstReportedDate || '')),
      collectedDevs.filter((d) => !supersededDevIds.has(d.id))
    );
  }

  const effectiveIncidents = incidents.length > 0 ? incidents : inheritedIncidents;

  // Determine clear movement category (strictly preventing "first assessed" + "retained" contradiction)
  const isEditionCorrection = Boolean(selectedPub.supersedesPublicationId);
  const editionRevisionNote = (selectedPub.revisionNote || '').trim();
  const rawDirLower = (currentView.rawDirection || '').toLowerCase();
  let movementCategory: DcmStateMovementCategory;

  if (currentView.classification === 'Insufficient evidence' || currentView.isClassificationUnavailable) {
    movementCategory = 'insufficient-evidence';
  } else if (isEditionCorrection && !classificationChangedFromPrevious) {
    movementCategory = 'correction';
  } else if (
    !previousView ||
    previousView.classification === 'Insufficient evidence' ||
    previousView.isClassificationUnavailable ||
    (rawDirLower === 'newly-classified' && !currentView.carriedForward)
  ) {
    movementCategory = 'first-assessment';
  } else if (classificationChangedFromPrevious) {
    movementCategory = 'colour-change';
  } else if (hasNewEvidenceInEdition) {
    movementCategory = 'new-evidence-no-change';
  } else {
    movementCategory = 'carried-forward';
  }

  // E. Historical Information (all published editions newest-first, preserving each edition's own original evidence)
  const historicalEditions: HistoricalStateEditionEntry[] = [...(allPublishedSortedAsc || [])]
    .reverse()
    .map((pub) => {
      const pMeta = resolvePublicationMetadata(pub);
      const pState = resolveCanonicalStateView(pub, stateCode);
      const pEvidence = filterScopedActiveVersions(
        publicEvidenceOnly,
        stateCode,
        pub,
        (ev) => ev.supersedesEvidenceId,
        (ev) => ev.sourcePublicationDate
      );
      return {
        publicationId: pub.id,
        reportingPeriodLabel: pMeta.periodLabel,
        evidenceCutoffLabel: pMeta.evidenceCutoffLabel,
        isDaily: pMeta.isDaily,
        isSelected: pub.id === selectedPub.id,
        classification: pState.classification,
        hex: pState.hex,
        hasApprovedFinding: pState.hasApprovedFinding,
        keyFindingPreview: pState.keyFinding,
        publishedEvidenceCount: pEvidence.length,
        evidenceTitles: pEvidence.map((e) => e.title)
      };
    });

  return {
    stateCode,
    stateName: meta?.name || currentView.stateName,
    mapName: meta?.mapName || currentView.mapName,
    zone: meta?.zone || currentView.zone,
    currentView,
    previousView,
    previousPeriodLabel,
    classificationChangedFromPrevious,
    approvedChangeOrRetentionReason: approvedReason,
    hasApprovedChangeOrRetentionReason,
    movementCategory,
    isEditionCorrection,
    editionRevisionNote,
    supportingEvidence,
    hasNewEvidenceInEdition,
    inheritedSupportingEvidence,
    effectiveSupportingEvidence,
    underlyingAssessmentDateLabel,
    underlyingPublicationId,
    institutionalResponse,
    incidents,
    inheritedIncidents,
    effectiveIncidents,
    historicalEditions
  };
}
