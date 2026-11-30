/**
 * AEO Democratic Competitiveness Map — Redesign Stage 3 Verification Suite
 *
 * Covers:
 * 1. Weekly Analytical Brief validation, permanent URLs, draft isolation, and window digest synthesis
 * 2. Dedicated public Weekly Analytical Brief page SSR rendering & archive selection
 * 3. ClearPath Broadcast Map View SSR rendering (selected state, classification, date, AEO source credit, zero colour wash-out)
 * 4. Read-only Legacy & Data Quality Audit (unsupported substantive states, missing rationales, date anomalies, CSV export)
 * 5. Firestore security rules & blueprint alignment for /dcm_weekly_briefs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import {
  DcmEvidenceRecord,
  DcmIncidentDevelopment,
  DcmIncidentRecord,
  DcmPublication,
  DcmWeeklyBrief
} from '../src/types/dcm';
import { INITIAL_DCM_PUBLICATIONS } from '../src/data/dcmInitialData';
import { createBlank37Classifications } from '../src/utils/dcmDaily';
import {
  buildBroadcastMapUrl,
  buildWeeklyBriefId,
  buildWeeklyBriefPermalink,
  formatWeeklyRangeLabel,
  resolvePublicWeeklyBriefs,
  resolveSelectedWeeklyBrief,
  summarizeApprovedDailyRecordsInWindow,
  validateWeeklyBrief
} from '../src/utils/dcmWeeklyBrief';
import {
  auditLegacyAndLiveDcmRecords,
  buildDcmAuditCsv
} from '../src/utils/dcmAudit';
import { DcmWeeklyBriefPageView } from '../src/components/DcmWeeklyBriefPage';
import { DcmBroadcastMapCanvas } from '../src/components/DcmBroadcastMapView';

function makeDailyEdition(opts: {
  id: string;
  dateIso: string;
  status: 'draft' | 'published';
  abClass?: 'Emerging concern' | 'Constrained' | 'Open';
  abRationale?: string;
  beClass?: 'Constrained' | 'Emerging concern';
  beRationale?: string;
}): DcmPublication {
  const cls = createBlank37Classifications();
  cls.AB = {
    ...cls.AB,
    classification: opts.abClass || 'Emerging concern',
    keyFinding: opts.abRationale !== undefined ? opts.abRationale : 'Approved Abia billboard/venue tariff review finding.',
    classificationRationale: opts.abRationale !== undefined ? opts.abRationale : 'Approved Abia billboard/venue tariff review finding.',
    confidence: 'Medium'
  };
  cls.BE = {
    ...cls.BE,
    classification: opts.beClass || 'Constrained',
    keyFinding: opts.beRationale !== undefined ? opts.beRationale : 'Approved Benue movement and assembly assessment.',
    classificationRationale: opts.beRationale !== undefined ? opts.beRationale : 'Approved Benue movement and assembly assessment.',
    confidence: 'High'
  };
  const [y, m, d] = opts.dateIso.split('-').map(Number);
  return {
    id: opts.id,
    publicationFormat: 'daily',
    title: `Democratic Competitiveness Map — ${opts.dateIso}`,
    year: y,
    month: m,
    periodIndex: d,
    periodStart: opts.dateIso,
    periodEnd: opts.dateIso,
    reportingPeriodLabel: opts.dateIso,
    publicationDate: opts.dateIso,
    evidenceCutoffDate: `${opts.dateIso}, 17:00 WAT (UTC+01:00)`,
    assessmentDate: opts.dateIso,
    evidenceCutoffTimeWat: '17:00',
    evidenceCutoffDateTimeWat: `${opts.dateIso}T17:00:00+01:00`,
    methodologyVersion: 'Version 1.1',
    status: opts.status,
    isLatest: opts.status === 'published',
    summary: `Approved daily summary for ${opts.dateIso}.`,
    approvalRecord:
      opts.status === 'published'
        ? {
            approved: true,
            approvedAt: `${opts.dateIso}T16:45:00+01:00`,
            recordedByUid: 'admin-uid-1',
            recordedAt: `${opts.dateIso}T16:50:00+01:00`,
            verificationMode: 'admin-recorded-reference'
          }
        : undefined,
    publishedAt: opts.status === 'published' ? `${opts.dateIso}T17:05:00+01:00` : undefined,
    classifications: cls,
    createdAt: Date.UTC(y, m - 1, d, 16, 0),
    updatedAt: Date.UTC(y, m - 1, d, 17, 0),
    createdByUid: 'admin-uid-1',
    updatedByUid: 'admin-uid-1'
  };
}

function makeWeeklyBriefFixture(overrides: Partial<DcmWeeklyBrief> = {}): DcmWeeklyBrief {
  return {
    id: 'dcm-weekly-2026-11-16-to-2026-11-22',
    title: 'Weekly Analytical Brief: 16 – 22 November 2026',
    reportingStartDate: '2026-11-16',
    reportingEndDate: '2026-11-22',
    reportingWeekLabel: '16 – 22 November 2026',
    publicationDate: '23 November 2026',
    summary:
      'Across the week, administrative signage pricing in the South East and assembly access conditions in Benue shaped practical campaign space.',
    keyPatterns:
      'Published tariff schedules differed from invoiced venue charges, while police clarification in Benue enabled a subsequent rally to proceed.',
    crossStateComparison:
      'Comparing Anambra, Abia, and Enugu shows published rates alone do not establish discrimination without within-state comparators.',
    remediesAndResponses:
      'Benue State Police Command issued a written security clearance on 21 November 2026 following AEO right-of-response inquiry.',
    linkedPublicationIds: ['dcm-daily-2026-11-18', 'dcm-daily-2026-11-21'],
    highlightedStateCodes: ['AB', 'BE'],
    methodologyVersion: 'Version 1.1',
    status: 'published',
    approvalRecord: {
      approved: true,
      approvedAt: '2026-11-23T09:00:00+01:00',
      recordedByUid: 'admin-uid-1',
      recordedAt: '2026-11-23T09:05:00+01:00',
      verificationMode: 'admin-recorded-reference'
    },
    publishedAt: '2026-11-23T09:10:00+01:00',
    createdAt: 1795338000000,
    updatedAt: 1795338600000,
    createdByUid: 'admin-uid-1',
    updatedByUid: 'admin-uid-1',
    ...overrides
  };
}

async function main() {
  let passed = 0;
  let failed = 0;

  async function runTest(name: string, fn: () => void | Promise<void>) {
    try {
      await fn();
      passed++;
      console.log(`  [PASS] ${name}`);
    } catch (err: any) {
      failed++;
      console.error(`  [FAIL] ${name}:`, err?.message || err);
    }
  }

  console.log('\n====================================================================');
  console.log('AEO DCM REDESIGN — STAGE 3 VERIFICATION SUITE');
  console.log('====================================================================\n');

  // TEST 1: Weekly Brief validation, permanent URLs, and draft isolation
  await runTest('1. Weekly Analytical Brief validates analytical synthesis, generates permanent URLs, and strictly excludes drafts publicly', () => {
    const id = buildWeeklyBriefId('2026-11-16', '2026-11-22');
    assert.equal(id, 'dcm-weekly-2026-11-16-to-2026-11-22');
    assert.equal(formatWeeklyRangeLabel('2026-11-16', '2026-11-22'), '16 – 22 November 2026');
    assert.equal(
      buildWeeklyBriefPermalink(id, { relative: true }),
      '/democratic-competitiveness-map/weekly-brief?brief=dcm-weekly-2026-11-16-to-2026-11-22'
    );

    const publishedBrief = makeWeeklyBriefFixture();
    const validRes = validateWeeklyBrief(publishedBrief, {
      isAuthorizedAdmin: true,
      actorUid: 'admin-uid-1'
    });
    assert.equal(validRes.valid, true, `Expected valid brief, got: ${validRes.errors.join('; ')}`);

    // Missing synthesis prose on publish must fail
    const thinRes = validateWeeklyBrief(
      makeWeeklyBriefFixture({ summary: 'Short', keyPatterns: 'Too brief' }),
      { isAuthorizedAdmin: true, actorUid: 'admin-uid-1' }
    );
    assert.equal(thinRes.valid, false);
    assert.ok(thinRes.errors.some((e) => e.includes('executive summary')));

    // Drafts must NEVER leak into public weekly brief resolver
    const draftBrief = makeWeeklyBriefFixture({
      id: 'dcm-weekly-2026-11-23-to-2026-11-29',
      reportingStartDate: '2026-11-23',
      reportingEndDate: '2026-11-29',
      status: 'draft',
      title: 'CONFIDENTIAL_UNPUBLISHED_WEEKLY_DRAFT'
    });
    const publicList = resolvePublicWeeklyBriefs([publishedBrief, draftBrief]);
    assert.equal(publicList.length, 1);
    assert.equal(publicList[0].id, publishedBrief.id);

    // Permalink to unpublished draft falls back cleanly with transparent notice
    const selRes = resolveSelectedWeeklyBrief(publicList, '?brief=dcm-weekly-2026-11-23-to-2026-11-29');
    assert.equal(selRes.activeBrief?.id, publishedBrief.id);
    assert.ok(selRes.notice && selRes.notice.includes('not found among published editions'));
  });

  // TEST 2: Approved Daily Records Window Digest for Weekly Brief authoring
  await runTest('2. Weekly window digest pulls approved daily editions, colour changes, and verified remedies without leaking drafts', () => {
    const pub1 = makeDailyEdition({ id: 'dcm-daily-2026-11-18', dateIso: '2026-11-18', status: 'published', abClass: 'Open', beClass: 'Emerging concern' });
    const pub2 = makeDailyEdition({ id: 'dcm-daily-2026-11-21', dateIso: '2026-11-21', status: 'published', abClass: 'Emerging concern', beClass: 'Constrained' });
    const draftPub = makeDailyEdition({ id: 'dcm-daily-2026-11-22', dateIso: '2026-11-22', status: 'draft' });

    const inc: DcmIncidentRecord = {
      id: 'inc-be-01',
      stateCode: 'BE',
      stateName: 'Benue',
      title: 'Benue rally access sequence',
      summary: 'Initial restriction followed by police clearance.',
      researchStatusLabel: 'Verified — Qualified by subsequent access',
      firstReportedDate: '2026-11-18',
      linkedPublicationIds: ['dcm-daily-2026-11-18', 'dcm-daily-2026-11-21'],
      visibility: 'public',
      status: 'published',
      createdAt: 1,
      updatedAt: 1
    };
    const devRemedy: DcmIncidentDevelopment = {
      id: 'dev-be-02',
      incidentId: 'inc-be-01',
      stateCode: 'BE',
      developmentDate: '2026-11-21',
      title: 'Subsequent rally held after police clearance',
      approvedDescription: 'Verified subsequent access granted without interference.',
      researchStatusLabel: 'Verified',
      developmentType: 'Subsequent access / remedy',
      isRemedyOrFollowUp: true,
      sourceReferences: [{ sourceName: 'AEO Field Monitor', publicationDate: '2026-11-21' }],
      linkedPublicationIds: ['dcm-daily-2026-11-21'],
      visibility: 'public',
      status: 'published',
      createdAt: 2,
      updatedAt: 2
    };

    const digest = summarizeApprovedDailyRecordsInWindow({
      allPublications: [pub1, pub2, draftPub],
      evidenceRecords: [],
      incidentRecords: [inc],
      developmentRecords: [devRemedy],
      startDateIso: '2026-11-16',
      endDateIso: '2026-11-22'
    });

    assert.equal(digest.editionsInWindow.length, 2, 'Draft daily edition must be excluded from weekly digest');
    assert.equal(digest.remediesInWindow.length, 1);
    assert.equal(digest.remediesInWindow[0].stateCode, 'BE');
    assert.ok(digest.suggestedStateCodes.includes('AB'));
    assert.ok(digest.suggestedStateCodes.includes('BE'));
  });

  // TEST 3: Weekly Analytical Brief Public Page renders cleanly with permanent links & archive
  await runTest('3. DcmWeeklyBriefPageView renders separate Weekly Analytical Brief with reporting dates, synthesis, states, and archive', () => {
    const pub = makeDailyEdition({ id: 'dcm-daily-2026-11-21', dateIso: '2026-11-21', status: 'published' });
    const brief = makeWeeklyBriefFixture();
    const html = renderToStaticMarkup(
      React.createElement(DcmWeeklyBriefPageView, {
        weeklyBriefs: [brief],
        allPublications: [pub],
        initialSearch: `?brief=${brief.id}`
      })
    );

    assert.ok(html.includes('Weekly Analytical Brief'));
    assert.ok(html.includes('16 – 22 November 2026'));
    assert.ok(html.includes('What mattered this week, and why'));
    assert.ok(html.includes('Cross-state comparison'));
    assert.ok(html.includes('Remedies and institutional responses'));
    assert.ok(html.includes('Copy permanent link'));
    assert.ok(html.includes('Weekly Brief Archive'));
    assert.ok(html.includes('Abia') && html.includes('Benue'));
    assert.equal(html.includes('Democratic Competitiveness Index'), false, 'Must NEVER use forbidden Index name');
  });

  // TEST 4: ClearPath Broadcast Map View renders selected state, classification, date, and AEO source credit without wash-out
  await runTest('4. DcmBroadcastMapCanvas renders clean broadcast slate with selected state, classification, WAT date, AEO source credit, and zero opacity wash-out', () => {
    const pub = makeDailyEdition({ id: 'dcm-daily-2026-11-21', dateIso: '2026-11-21', status: 'published' });
    const url = buildBroadcastMapUrl({ publication: pub, stateName: 'Benue', relative: true });
    assert.ok(url.startsWith('/democratic-competitiveness-map/broadcast?'));
    assert.ok(url.includes('publication=dcm-daily-2026-11-21'));
    assert.ok(url.includes('state=Benue'));

    const html = renderToStaticMarkup(
      React.createElement(DcmBroadcastMapCanvas, {
        publications: [pub],
        evidenceRecords: [],
        incidentRecords: [],
        developmentRecords: [],
        initialSearch: '?publication=dcm-daily-2026-11-21&state=Benue'
      })
    );

    assert.ok(html.includes('Democratic Competitiveness Map'));
    assert.ok(html.includes('Benue'));
    assert.ok(html.includes('Constrained'));
    assert.ok(html.includes('Orange classification'));
    assert.ok(html.includes('Source: Athena Election Observatory (AEO) — Democratic Competitiveness Map'));
    assert.ok(html.includes('Hide controls for broadcast'));
    assert.equal(html.includes('fill-opacity="0.3'), false, 'Broadcast map must NEVER wash out state colours');
    assert.equal(html.includes('Democratic Competitiveness Index'), false, 'Must NEVER use forbidden Index name');
  });

  // TEST 5: Read-only Legacy & Data Quality Audit flags unsupported classifications & date anomalies without mutating records
  await runTest('5. Legacy & Data Quality Audit detects unsupported substantive states, missing rationales, date anomalies, and exports valid CSV', () => {
    const pubWithGaps = makeDailyEdition({
      id: 'dcm-daily-2026-11-15',
      dateIso: '2026-11-15',
      status: 'published',
      abClass: 'Emerging concern',
      abRationale: '' // deliberately missing rationale
    });
    const futureDatedEvidence: DcmEvidenceRecord = {
      id: 'ev-date-mismatch',
      stateCode: 'BE',
      stateName: 'Benue',
      linkedPublicationIds: ['dcm-daily-2026-11-15'],
      title: 'Future-dated source record',
      publicDescription: 'Source dated after edition anchor date.',
      sourceName: 'Test Paper',
      sourcePublicationDate: '2026-11-25', // after 2026-11-15!
      verificationStatus: 'Verified by Research',
      isDisputed: false,
      visibility: 'public',
      status: 'published',
      createdAt: 1,
      updatedAt: 1
    };

    const report = auditLegacyAndLiveDcmRecords({
      publications: [...INITIAL_DCM_PUBLICATIONS, pubWithGaps],
      evidenceRecords: [futureDatedEvidence],
      incidentRecords: [],
      developmentRecords: []
    });

    const targetRow = report.rows.find((r) => r.publicationId === 'dcm-daily-2026-11-15');
    assert.ok(targetRow, 'Target edition must appear in inventory');
    assert.equal(targetRow!.needsReview, true);
    assert.equal(targetRow!.statesMissingRationale, 1, 'Abia missing rationale must be flagged');
    assert.equal(targetRow!.statesWithoutPublicEvidence, 1, 'Abia lacking public evidence must be flagged');
    assert.equal(targetRow!.dateAnomalyCount, 1, 'Source dated after edition cutoff must be flagged');
    assert.ok(targetRow!.permalinkUrl?.includes('publication=dcm-daily-2026-11-15'));

    const csv = buildDcmAuditCsv(report);
    assert.ok(csv.startsWith('Publication ID,Format,Status,'));
    assert.ok(csv.includes('dcm-daily-2026-11-15'));
  });

  // TEST 6: Firestore rules & blueprint include hardened /dcm_weekly_briefs security gate
  await runTest('6. firestore.rules and firebase-blueprint.json enforce published-only public reads and admin-only writes on /dcm_weekly_briefs', () => {
    const rules = fs.readFileSync(path.resolve('firestore.rules'), 'utf-8');
    const blueprint = JSON.parse(fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf-8'));

    assert.ok(rules.includes('function isValidDcmWeeklyBrief(data)'), 'firestore.rules must define isValidDcmWeeklyBrief');
    assert.ok(rules.includes('match /dcm_weekly_briefs/{briefId}'), 'firestore.rules must match /dcm_weekly_briefs/{briefId}');
    assert.ok(
      rules.includes("allow get: if isValidId(briefId) && (isAuthorizedAdmin() || (resource != null && existing().status == 'published'));"),
      'Weekly brief get rule must restrict non-admins strictly to published briefs'
    );
    assert.ok(
      rules.includes("allow list: if isAuthorizedAdmin() || resource.data.status == 'published';"),
      'Weekly brief list rule must restrict non-admins strictly to published briefs'
    );
    assert.ok(blueprint.entities.dcmWeeklyBrief, 'firebase-blueprint.json must define dcmWeeklyBrief entity');
    assert.ok(blueprint.firestore['/dcm_weekly_briefs/{briefId}'], 'firebase-blueprint.json must declare /dcm_weekly_briefs/{briefId}');
  });

  console.log(`\nStage 3 Redesign Suite Summary: ${passed}/${passed + failed} passed, ${failed} failed.\n`);
  if (failed > 0) process.exit(1);
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
