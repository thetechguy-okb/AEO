import {
  DcmEvidenceRecord,
  DcmIncidentDevelopment,
  DcmIncidentRecord,
  DcmPublication,
  NIGERIA_37_JURISDICTIONS
} from '../types/dcm';
import {
  buildAbsoluteDcmPermalink,
  getPublicationIsoDate
} from './dcmArchive';
import {
  resolvePublicDcmPublications,
  resolvePublicationMetadata
} from './dcmConsistency';
import { isDailyPublication, parseIsoDate } from './dcmDaily';
import { resolveStateAssessmentPanelData } from './dcmEvidence';
import { DEFAULT_DCM_CANONICAL_ORIGIN } from './dcmEditorial';

export type DcmAuditSeverity = 'critical' | 'warning' | 'info';

export interface DcmAuditIssue {
  code:
    | 'missing-rationale'
    | 'no-linked-evidence'
    | 'contradictory-movement'
    | 'date-inconsistency'
    | 'draft-marked-latest'
    | 'missing-summary'
    | 'incomplete-jurisdictions'
    | 'legacy-unapproved';
  severity: DcmAuditSeverity;
  stateCode?: string;
  stateName?: string;
  message: string;
}

export interface DcmEditionAuditRow {
  publicationId: string;
  title: string;
  format: 'daily' | 'legacy-period';
  status: string;
  isLatest: boolean;
  anchorDateIso: string;
  periodLabel: string;
  permalinkUrl: string | null;
  substantiveStateCount: number;
  statesMissingRationale: number;
  statesWithoutPublicEvidence: number;
  linkedPublicEvidenceCount: number;
  contradictoryMovementCount: number;
  dateAnomalyCount: number;
  issues: DcmAuditIssue[];
  needsReview: boolean;
}

export interface DcmLegacyInventoryReport {
  generatedAtIso: string;
  totalEditions: number;
  publishedEditions: number;
  draftOrUnpublishedEditions: number;
  dailyEditions: number;
  legacyEditions: number;
  totalPublicEvidenceRecords: number;
  totalDraftOrPrivateEvidenceRecords: number;
  totalPublicIncidents: number;
  editionsNeedingReview: number;
  totalUnsupportedSubstantiveStates: number;
  totalDateAnomalies: number;
  rows: DcmEditionAuditRow[];
}

/**
 * Pure, strictly READ-ONLY inventory & quality audit of all DCM editions, linked sources,
 * and permanent links for editorial review (Sarah Eke / authorised CMS admins).
 * Never mutates records or auto-approves legacy classifications.
 */
export function auditLegacyAndLiveDcmRecords(params: {
  publications: DcmPublication[];
  evidenceRecords: DcmEvidenceRecord[];
  incidentRecords: DcmIncidentRecord[];
  developmentRecords: DcmIncidentDevelopment[];
  origin?: string;
}): DcmLegacyInventoryReport {
  const {
    publications,
    evidenceRecords,
    incidentRecords,
    developmentRecords,
    origin = DEFAULT_DCM_CANONICAL_ORIGIN
  } = params;

  const allPubs = [...(publications || [])].sort((a, b) =>
    getPublicationIsoDate(b).localeCompare(getPublicationIsoDate(a))
  );
  const publicSortedAsc = resolvePublicDcmPublications(allPubs);

  const publicEvidence = (evidenceRecords || []).filter(
    (e) =>
      e.status === 'published' &&
      e.visibility === 'public' &&
      e.verificationStatus !== 'Unverified Lead (Private)'
  );
  const publicIncidents = (incidentRecords || []).filter(
    (i) => i.status === 'published' && i.visibility === 'public'
  );

  let editionsNeedingReview = 0;
  let totalUnsupportedSubstantiveStates = 0;
  let totalDateAnomalies = 0;

  const rows: DcmEditionAuditRow[] = allPubs.map((pub) => {
    const issues: DcmAuditIssue[] = [];
    const daily = isDailyPublication(pub);
    const meta = resolvePublicationMetadata(pub);
    const anchorDateIso = getPublicationIsoDate(pub);

    // 1. Draft marked as isLatest
    if (pub.status !== 'published' && pub.isLatest) {
      issues.push({
        code: 'draft-marked-latest',
        severity: 'critical',
        message: `Edition "${pub.id}" has status "${pub.status}" while isLatest is true. Excluded from public view until formally approved and published.`
      });
    }

    // 2. Legacy publication missing formal approval record
    if (!daily && pub.status === 'published' && !pub.approvalRecord?.approved) {
      issues.push({
        code: 'legacy-unapproved',
        severity: 'info',
        message: 'Legacy pre-redesign edition without a formal Stage 1/2 approval record — review before treating as audited baseline.'
      });
    }

    // 3. Publication summary check
    if ((pub.summary || '').trim().length < 10) {
      issues.push({
        code: 'missing-summary',
        severity: 'warning',
        message: 'Publication summary is missing or shorter than 10 characters.'
      });
    }

    // 4. Date consistency checks
    let dateAnomalyCount = 0;
    if (!parseIsoDate(anchorDateIso)) {
      dateAnomalyCount++;
      issues.push({
        code: 'date-inconsistency',
        severity: 'warning',
        message: 'Missing or invalid ISO anchor date (assessmentDate / periodEnd / periodStart).'
      });
    }
    if (
      pub.periodStart &&
      pub.periodEnd &&
      parseIsoDate(pub.periodStart) &&
      parseIsoDate(pub.periodEnd) &&
      pub.periodStart > pub.periodEnd
    ) {
      dateAnomalyCount++;
      issues.push({
        code: 'date-inconsistency',
        severity: 'critical',
        message: `periodStart (${pub.periodStart}) is later than periodEnd (${pub.periodEnd}).`
      });
    }
    if (daily && (!pub.assessmentDate || !parseIsoDate(pub.assessmentDate))) {
      dateAnomalyCount++;
      issues.push({
        code: 'date-inconsistency',
        severity: 'critical',
        message: 'Daily edition is missing a valid YYYY-MM-DD assessmentDate.'
      });
    }

    // Check linked evidence dates against edition anchor date
    const directlyLinkedPublicEvidence = publicEvidence.filter((e) =>
      Array.isArray(e.linkedPublicationIds) && e.linkedPublicationIds.includes(pub.id)
    );
    for (const ev of directlyLinkedPublicEvidence) {
      if (anchorDateIso && ev.sourcePublicationDate && ev.sourcePublicationDate > anchorDateIso) {
        dateAnomalyCount++;
        issues.push({
          code: 'date-inconsistency',
          severity: 'warning',
          stateCode: ev.stateCode,
          stateName: ev.stateName,
          message: `Linked evidence "${ev.title}" (${ev.id}) has source date ${ev.sourcePublicationDate}, which is after edition date ${anchorDateIso}.`
        });
      }
    }

    // 5. Coverage & per-state checks
    const classifications = pub.classifications || {};
    const presentCount = Object.keys(classifications).length;
    if (presentCount !== 37) {
      issues.push({
        code: 'incomplete-jurisdictions',
        severity: 'critical',
        message: `Edition contains ${presentCount}/37 jurisdiction records (all 36 states + FCT required).`
      });
    }

    const pubIdxInPublic = publicSortedAsc.findIndex((p) => p.id === pub.id);
    const prevPub = pubIdxInPublic > 0 ? publicSortedAsc[pubIdxInPublic - 1] : null;

    let substantiveStateCount = 0;
    let statesMissingRationale = 0;
    let statesWithoutPublicEvidence = 0;
    let contradictoryMovementCount = 0;

    for (const j of NIGERIA_37_JURISDICTIONS) {
      const rec = classifications[j.code] || classifications[j.name];
      if (!rec) continue;

      if (rec.carriedForward && rec.direction === 'newly-classified') {
        contradictoryMovementCount++;
        issues.push({
          code: 'contradictory-movement',
          severity: 'critical',
          stateCode: j.code,
          stateName: j.name,
          message: `${j.name} is marked both carried-forward (retained) and newly-classified in the same edition.`
        });
      }

      const isSubstantive = rec.classification !== 'Insufficient evidence';
      if (isSubstantive) {
        substantiveStateCount++;
        const rationale = (rec.keyFinding || rec.classificationRationale || '').trim();
        if (rationale.length < 5) {
          statesMissingRationale++;
          issues.push({
            code: 'missing-rationale',
            severity: 'warning',
            stateCode: j.code,
            stateName: j.name,
            message: `${j.name} (${rec.classification}) has no approved rationale explaining "Why this colour?".`
          });
        }

        // Check effective supporting public evidence (including carried-forward inheritance for published editions)
        let hasEffectivePublicEvidence = directlyLinkedPublicEvidence.some((e) => e.stateCode === j.code);
        if (!hasEffectivePublicEvidence && pub.status === 'published') {
          const panel = resolveStateAssessmentPanelData({
            selectedPub: pub,
            previousPub: prevPub,
            allPublishedSortedAsc: publicSortedAsc,
            stateKey: j.code,
            evidenceRecords: publicEvidence,
            incidentRecords: publicIncidents,
            developmentRecords
          });
          if (panel && panel.effectiveSupportingEvidence.length > 0) {
            hasEffectivePublicEvidence = true;
          }
        }
        if (!hasEffectivePublicEvidence) {
          statesWithoutPublicEvidence++;
          issues.push({
            code: 'no-linked-evidence',
            severity: 'warning',
            stateCode: j.code,
            stateName: j.name,
            message: `${j.name} (${rec.classification}) has no linked public supporting evidence record in or inherited by this edition.`
          });
        }
      }
    }

    const permalinkUrl =
      pub.status === 'published'
        ? buildAbsoluteDcmPermalink({ publication: pub, origin })
        : null;

    const needsReview = issues.some((i) => i.severity === 'critical' || i.severity === 'warning');
    if (needsReview) editionsNeedingReview++;
    totalUnsupportedSubstantiveStates += statesMissingRationale + statesWithoutPublicEvidence;
    totalDateAnomalies += dateAnomalyCount;

    return {
      publicationId: pub.id,
      title: pub.title || pub.id,
      format: daily ? 'daily' : 'legacy-period',
      status: pub.status,
      isLatest: Boolean(pub.isLatest),
      anchorDateIso,
      periodLabel: meta.periodLabel,
      permalinkUrl,
      substantiveStateCount,
      statesMissingRationale,
      statesWithoutPublicEvidence,
      linkedPublicEvidenceCount: directlyLinkedPublicEvidence.length,
      contradictoryMovementCount,
      dateAnomalyCount,
      issues,
      needsReview
    };
  });

  return {
    generatedAtIso: new Date().toISOString(),
    totalEditions: allPubs.length,
    publishedEditions: allPubs.filter((p) => p.status === 'published').length,
    draftOrUnpublishedEditions: allPubs.filter((p) => p.status !== 'published').length,
    dailyEditions: allPubs.filter((p) => isDailyPublication(p)).length,
    legacyEditions: allPubs.filter((p) => !isDailyPublication(p)).length,
    totalPublicEvidenceRecords: publicEvidence.length,
    totalDraftOrPrivateEvidenceRecords: (evidenceRecords || []).length - publicEvidence.length,
    totalPublicIncidents: publicIncidents.length,
    editionsNeedingReview,
    totalUnsupportedSubstantiveStates,
    totalDateAnomalies,
    rows
  };
}

function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const s = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function buildDcmAuditCsv(report: DcmLegacyInventoryReport): string {
  const headers = [
    'Publication ID',
    'Format',
    'Status',
    'Anchor Date (ISO)',
    'Period Label',
    'Substantive States',
    'Missing Rationale',
    'No Linked Public Evidence',
    'Linked Public Evidence Count',
    'Contradictory Movement',
    'Date Anomalies',
    'Needs Editorial Review',
    'Permanent Link',
    'Review Notes'
  ];

  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of report.rows) {
    const notes = row.issues.map((i) => `[${i.severity.toUpperCase()}] ${i.message}`).join(' | ');
    lines.push(
      [
        row.publicationId,
        row.format,
        row.status,
        row.anchorDateIso,
        row.periodLabel,
        row.substantiveStateCount,
        row.statesMissingRationale,
        row.statesWithoutPublicEvidence,
        row.linkedPublicEvidenceCount,
        row.contradictoryMovementCount,
        row.dateAnomalyCount,
        row.needsReview ? 'Yes' : 'No',
        row.permalinkUrl || 'Unpublished (no public permalink)',
        notes
      ]
        .map(escapeCsvCell)
        .join(',')
    );
  }
  return lines.join('\n');
}
