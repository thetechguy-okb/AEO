/**
 * AEO DCM Stage 1 Redesign + Mobile Verification Suite
 *
 * Covers:
 *  1. Mobile-first page hierarchy (single product name, WAT edition date, Find a state, unified date control, map first, daily developments)
 *  2. Zero colour wash-out on map selection (all 37 states keep full fillOpacity=1; crisp double outline on selected state)
 *  3. "What changed today?" vs "Latest published update" vs dated historical headings & no fabrication
 *  4. Unified publication selector (daily + legacy, stable IDs, Archived map + Return to latest, no auto-reset)
 *  5. Up to 3 daily developments immediately below the map distinguishing First assessment, Change of colour, New evidence (no colour change), Correction & Quiet day
 *  6. One-tap state pop-up modal (DcmStatePopupModal): Abia carried-forward evidence test (never blank "Supporting evidence (0)")
 *  7. One-tap state pop-up modal: Benue multi-event sequence, separated Source/Review/Event dates, disputed notes, institutional response & zero internal IDs
 *  8. Classification legend canonical 5 colours, Grey disclaimer & accessible 37-state list
 *  9. Zero horizontal overflow / fixed-width audit for 320px–1440px viewports
 * 10. Embedded homepage mode (hideAside), DCM Brief /api/dcm-brief-request continuity & read-only governance
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DcmApprovalRecord,
  DcmEvidenceRecord,
  DcmIncidentDevelopment,
  DcmIncidentRecord,
  DcmPublication,
  NIGERIA_37_JURISDICTIONS
} from '../src/types/dcm';
import { DCM_GEO } from '../src/data/dcmGeoData';
import {
  DCM_CANONICAL_PALETTE,
  resolvePublicDcmPublications,
  resolveSelectedPublication
} from '../src/utils/dcmConsistency';
import {
  DCM_LEGEND_DEFINITIONS,
  INSUFFICIENT_EVIDENCE_DISCLAIMER,
  MAP_SELECTION_INSTRUCTION,
  TRANSPARENT_MISSING_SUMMARY_MESSAGE,
  buildUnifiedPublicationOptions,
  getTodayWatIsoDate,
  resolveDailyDevelopments,
  resolveDailyUpdateBanner
} from '../src/utils/dcmMobile';
import { resolveStateAssessmentPanelData } from '../src/utils/dcmEvidence';
import { DcmStatePopupModal } from '../src/components/DcmStatePopupModal';
import { DcmStateAssessmentPanel } from '../src/components/DcmStateAssessmentPanel';

const ROOT_DIR = process.cwd();
const dcmPreviewSource = fs.readFileSync(
  path.join(ROOT_DIR, 'src/components/DcmPreview.tsx'),
  'utf8'
);
const popupModalSource = fs.readFileSync(
  path.join(ROOT_DIR, 'src/components/DcmStatePopupModal.tsx'),
  'utf8'
);
const statePanelSource = fs.readFileSync(
  path.join(ROOT_DIR, 'src/components/DcmStateAssessmentPanel.tsx'),
  'utf8'
);
const serverSource = fs.readFileSync(path.join(ROOT_DIR, 'server.ts'), 'utf8');

const VALID_APPROVAL: DcmApprovalRecord = {
  approved: true,
  approvalReference: 'AEO-RES-2026-11-19',
  approvedByName: 'AEO Research Lead',
  approvedAt: '2026-11-19T17:00:00Z',
  recordedByUid: 'admin-uid-1',
  recordedByEmail: 'admin@athenacentre.org',
  recordedAt: '2026-11-19T17:05:00Z'
};

function makeAllStates(
  defaultClass:
    | 'Open'
    | 'Emerging concern'
    | 'Constrained'
    | 'Severely constrained'
    | 'Insufficient evidence' = 'Insufficient evidence'
) {
  const states: Record<string, any> = {};
  for (const j of NIGERIA_37_JURISDICTIONS) {
    states[j.code] = {
      stateCode: j.code,
      stateName: j.name,
      classification: defaultClass,
      keyFinding: `Research-approved assessment for ${j.name}.`,
      direction: 'Unchanged',
      confidence: 'Moderate',
      carriedForward: false
    };
  }
  return states;
}

function makePublication(overrides: Partial<DcmPublication>): DcmPublication {
  return {
    id: 'dcm-2026-11-p1',
    title: 'Democratic Competitiveness Map: 1st – 15th November 2026',
    reportingPeriodLabel: '1st – 15th November 2026',
    periodStart: '2026-11-01',
    periodEnd: '2026-11-15',
    year: 2026,
    month: 11,
    periodIndex: 1,
    publicationDate: '2026-11-16',
    evidenceCutoffDate: '15 November 2026, 18:00 WAT',
    methodologyVersion: '1.1',
    status: 'published',
    isLatest: false,
    summary: 'Research-approved summary for 1–15 November 2026.',
    classifications: makeAllStates('Insufficient evidence'),
    approvalRecord: VALID_APPROVAL,
    createdAt: Date.parse('2026-11-16T08:00:00Z'),
    updatedAt: Date.parse('2026-11-16T08:00:00Z'),
    ...overrides
  };
}

let passed = 0;
function runTest(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`[PASS] Stage 1/4 Test ${passed}: ${name}`);
  } catch (err) {
    console.error(`[FAIL] Stage 1/4 Test: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

// ---------------------------------------------------------------------------
// Test 1: Mobile-first hierarchy & approved product naming (never "Index")
// ---------------------------------------------------------------------------
runTest('Mobile-first page hierarchy, approved product name & single unified controls', () => {
  assert.equal(
    dcmPreviewSource.includes('Democratic Competitiveness Index'),
    false,
    'Forbidden phrase "Democratic Competitiveness Index" must never appear'
  );
  assert.equal(
    popupModalSource.includes('Democratic Competitiveness Index'),
    false,
    'Forbidden phrase "Democratic Competitiveness Index" must never appear in pop-up'
  );

  const h1Idx = dcmPreviewSource.indexOf('Democratic Competitiveness Map\n');
  const findIdx = dcmPreviewSource.indexOf('id="dcm-find-state"');
  const dateIdx = dcmPreviewSource.indexOf('id="dcm-date-selector"');
  const mapIdx = dcmPreviewSource.indexOf('id="dcm-map-section"');
  const popupIdx = dcmPreviewSource.indexOf('<DcmStatePopupModal');
  const dailyIdx = dcmPreviewSource.indexOf('id="dcm-daily-update"');
  const legendIdx = dcmPreviewSource.indexOf('id="dcm-colour-legend"');

  assert.ok(h1Idx > 0, 'Single masthead title must exist');
  assert.ok(findIdx > h1Idx, 'Find a state control must follow compact masthead');
  assert.ok(dateIdx > findIdx, 'Single unified date control must accompany Find a state');
  assert.ok(mapIdx > dateIdx, 'Interactive Nigeria map must sit immediately below controls');
  assert.ok(popupIdx > mapIdx, 'One-tap state pop-up modal must pair directly with map');
  assert.ok(dailyIdx > popupIdx, 'Daily developments section must sit immediately below the map');
  assert.ok(legendIdx > dailyIdx, 'Detailed methodology & colour definitions sit below the map experience');

  // Verify no redundant second "Inspect evidence" jump button forcing page scrolling
  assert.equal(
    dcmPreviewSource.includes('Inspect evidence ↓'),
    false,
    'Must not require a second Inspect evidence button to jump down a long page'
  );

  // Preserved explanatory methodology headings remain intact
  for (const heading of [
    'What is DCM?',
    'What does it track?',
    'What does it seek to achieve?',
    'What is it not?',
    'How do the colours work?'
  ]) {
    assert.ok(dcmPreviewSource.includes(heading), `Preserved heading missing: ${heading}`);
  }
});

// ---------------------------------------------------------------------------
// Test 2: Zero colour wash-out on map selection + crisp outline + 37 states
// ---------------------------------------------------------------------------
runTest('Map preserves all 37 jurisdictions with zero colour wash-out on selection', () => {
  assert.equal(DCM_GEO.states.length, 37, 'All 36 states + FCT must exist in DCM_GEO.states');
  assert.ok(dcmPreviewSource.includes('viewBox="0 0 760 617"'), 'Accurate Nigeria SVG viewBox preserved');
  assert.ok(dcmPreviewSource.includes('fillOpacity={1}'), 'Every state must keep full fillOpacity={1}');
  assert.equal(
    dcmPreviewSource.includes('0.35'),
    false,
    'Non-selected states must never be washed out to 0.35 opacity when selecting a state'
  );
  assert.ok(
    dcmPreviewSource.includes('id="dcm-accessible-state-list"'),
    'Keyboard/screen-reader accessible list of all 37 states must exist'
  );
  assert.ok(
    dcmPreviewSource.includes('Return to latest') && dcmPreviewSource.includes('Archived map'),
    'Archived map label and Return to latest button must be present'
  );
});

// ---------------------------------------------------------------------------
// Test 3: "What changed today?" heading logic & zero-fabrication guarantee
// ---------------------------------------------------------------------------
runTest('"What changed today?" vs "Latest published update" & no fabricated text', () => {
  const nowUtc = new Date('2026-11-20T12:00:00Z');
  assert.equal(getTodayWatIsoDate(nowUtc), '2026-11-20');
  assert.equal(getTodayWatIsoDate(new Date('2026-11-19T23:30:00Z')), '2026-11-20');

  const todayDaily = makePublication({
    id: 'dcm-daily-2026-11-20',
    publicationFormat: 'daily',
    assessmentDate: '2026-11-20',
    reportingPeriodLabel: '20 November 2026',
    evidenceCutoffTimeWat: '18:00 WAT',
    evidenceCutoffDate: '20 November 2026, 18:00 WAT',
    isLatest: true,
    summary: 'Research-approved daily summary: Kaduna moved to Amber following verified court order.',
    supportingDocumentUrl: 'https://aeo.athenacentre.org/dcm/2026-11-20'
  });

  const yesterdayDaily = makePublication({
    id: 'dcm-daily-2026-11-19',
    publicationFormat: 'daily',
    assessmentDate: '2026-11-19',
    reportingPeriodLabel: '19 November 2026',
    isLatest: true,
    summary: 'Research-approved summary for 19 November 2026.',
    supportingDocumentUrl: 'javascript:alert(1)'
  });

  const legacyHistorical = makePublication({
    id: 'dcm-2026-11-p1',
    publicationFormat: 'legacy-period',
    reportingPeriodLabel: '1st – 15th November 2026',
    summary: 'Historical twice-monthly summary.'
  });

  const noSummaryDaily = makePublication({
    id: 'dcm-daily-2026-11-20-empty',
    publicationFormat: 'daily',
    assessmentDate: '2026-11-20',
    reportingPeriodLabel: '20 November 2026',
    summary: '   ',
    changesSummary: ''
  });

  const draftPub = makePublication({
    id: 'dcm-daily-draft',
    publicationFormat: 'daily',
    assessmentDate: '2026-11-20',
    status: 'draft',
    summary: 'Unpublished draft text that must NEVER appear publicly.'
  });

  const bannerToday = resolveDailyUpdateBanner(todayDaily, todayDaily, nowUtc);
  assert.equal(bannerToday.heading, 'What changed today?');
  assert.equal(bannerToday.isTodayDailyEdition, true);
  assert.equal(bannerToday.completeRecordUrl, 'https://aeo.athenacentre.org/dcm/2026-11-20');

  const bannerYesterdayLatest = resolveDailyUpdateBanner(yesterdayDaily, yesterdayDaily, nowUtc);
  assert.equal(bannerYesterdayLatest.heading, 'Latest published update');
  assert.equal(bannerYesterdayLatest.completeRecordUrl, null);

  const bannerHistorical = resolveDailyUpdateBanner(legacyHistorical, todayDaily, nowUtc);
  assert.equal(bannerHistorical.heading, 'Published update — 1st – 15th November 2026');

  const bannerMissing = resolveDailyUpdateBanner(noSummaryDaily, noSummaryDaily, nowUtc);
  assert.equal(bannerMissing.hasApprovedSummary, false);
  assert.equal(bannerMissing.unavailableMessage, TRANSPARENT_MISSING_SUMMARY_MESSAGE);

  const bannerDraft = resolveDailyUpdateBanner(draftPub, todayDaily, nowUtc);
  assert.equal(bannerDraft.hasApprovedSummary, false);
});

// ---------------------------------------------------------------------------
// Test 4: Unified publication selector & historical lock
// ---------------------------------------------------------------------------
runTest('Unified date selector supports daily + legacy options with stable IDs and no auto-reset', () => {
  const legacy1 = makePublication({
    id: 'dcm-2026-10-p2',
    reportingPeriodLabel: '16th – 31st October 2026',
    year: 2026,
    month: 10,
    periodIndex: 2,
    periodStart: '2026-10-16',
    periodEnd: '2026-10-31',
    publicationDate: '2026-11-01'
  });
  const daily1 = makePublication({
    id: 'dcm-daily-2026-11-18',
    publicationFormat: 'daily',
    assessmentDate: '2026-11-18',
    reportingPeriodLabel: '18 November 2026',
    year: 2026,
    month: 11,
    periodIndex: 2,
    periodStart: '2026-11-18',
    periodEnd: '2026-11-18',
    publicationDate: '2026-11-18',
    evidenceCutoffDate: '18 November 2026, 18:00 WAT'
  });
  const daily2 = makePublication({
    id: 'dcm-daily-2026-11-19',
    publicationFormat: 'daily',
    assessmentDate: '2026-11-19',
    reportingPeriodLabel: '19 November 2026',
    year: 2026,
    month: 11,
    periodIndex: 2,
    periodStart: '2026-11-19',
    periodEnd: '2026-11-19',
    publicationDate: '2026-11-19',
    evidenceCutoffDate: '19 November 2026, 18:00 WAT',
    isLatest: true
  });

  const canonicalAsc = resolvePublicDcmPublications([daily2, legacy1, daily1]);
  const options = buildUnifiedPublicationOptions(canonicalAsc);

  assert.equal(options.length, 3);
  assert.equal(options[0].id, 'dcm-daily-2026-11-19');
  assert.equal(options[0].isLatest, true);
  assert.equal(options[2].id, 'dcm-2026-10-p2');

  const locked = resolveSelectedPublication(canonicalAsc, 'dcm-2026-10-p2', false);
  assert.equal(locked.activePublication?.id, 'dcm-2026-10-p2');
  assert.equal(locked.isLatest, false);
});

// ---------------------------------------------------------------------------
// Test 5: Daily developments (up to 3 featured, accurate movement categories)
// ---------------------------------------------------------------------------
runTest('resolveDailyDevelopments limits featured to 3 and separates new-evidence-only from colour changes', () => {
  const prevPub = makePublication({
    id: 'dcm-daily-2026-11-18',
    publicationFormat: 'daily',
    assessmentDate: '2026-11-18',
    reportingPeriodLabel: '18 November 2026',
    classifications: {
      ...makeAllStates('Insufficient evidence'),
      BE: { stateCode: 'BE', stateName: 'Benue', classification: 'Amber', keyFinding: 'Prior Benue finding.' } as any,
      AB: { stateCode: 'AB', stateName: 'Abia', classification: 'Emerging concern', keyFinding: 'Prior Abia finding.' } as any
    }
  });
  // Normalize Benue properly to Emerging concern
  prevPub.classifications.BE.classification = 'Emerging concern';

  const currPub = makePublication({
    id: 'dcm-daily-2026-11-19',
    publicationFormat: 'daily',
    assessmentDate: '2026-11-19',
    reportingPeriodLabel: '19 November 2026',
    classifications: {
      ...makeAllStates('Insufficient evidence'),
      BE: { stateCode: 'BE', stateName: 'Benue', classification: 'Constrained', keyFinding: 'Movement obstruction verified.' },
      AB: { stateCode: 'AB', stateName: 'Abia', classification: 'Emerging concern', keyFinding: 'Retained Amber.' },
      EN: { stateCode: 'EN', stateName: 'Enugu', classification: 'Emerging concern', keyFinding: 'First assessed Enugu tariff.' },
      KD: { stateCode: 'KD', stateName: 'Kaduna', classification: 'Constrained', keyFinding: 'First assessed Kaduna.' }
    }
  });

  const newEvidenceOnAbiaNoColourChange: DcmEvidenceRecord = {
    id: 'ev-ab-new-note',
    stateCode: 'AB',
    stateName: 'Abia',
    linkedPublicationIds: ['dcm-daily-2026-11-19'],
    title: 'Abia signage tariff clarification published',
    publicDescription: 'Agency published standard outdoor advertising schedule without changing Abia classification.',
    sourceName: 'Abia Signage Agency Gazette',
    sourcePublicationDate: '2026-11-19',
    verificationStatus: 'Verified by Research',
    isDisputed: false,
    visibility: 'public',
    status: 'published',
    approvalRecord: VALID_APPROVAL,
    createdAt: Date.parse('2026-11-19T11:00:00Z'),
    updatedAt: Date.parse('2026-11-19T11:00:00Z')
  };

  const result = resolveDailyDevelopments({
    activePub: currPub,
    previousPub: prevPub,
    evidenceRecords: [newEvidenceOnAbiaNoColourChange]
  });

  assert.equal(result.all.length, 4, 'Should detect 1 colour change, 2 first assessments, 1 new-evidence-no-change');
  assert.equal(result.featured.length, 3, 'Featured developments below map must cap at 3');
  assert.equal(result.colourChangeCount, 1, 'Only Benue changed colour; new evidence on Abia must NOT count as colour change');
  assert.equal(result.firstAssessmentCount, 2);
  assert.equal(result.newEvidenceOnlyCount, 1);

  const abiaDev = result.all.find((d) => d.stateCode === 'AB');
  assert.equal(abiaDev?.category, 'new-evidence-no-change');
  assert.equal(abiaDev?.countsAsColourChange, false);

  const quietPub = makePublication({
    id: 'dcm-daily-2026-11-20',
    publicationFormat: 'daily',
    assessmentDate: '2026-11-20',
    reportingPeriodLabel: '20 November 2026',
    isQuietDay: true,
    summary: '',
    classifications: currPub.classifications
  });
  const quietRes = resolveDailyDevelopments({ activePub: quietPub, previousPub: currPub });
  assert.equal(quietRes.isQuietDay, true);
  assert.ok(quietRes.quietDayNote.includes('20 November 2026'));
});

// ---------------------------------------------------------------------------
// Test 6: THE ABIA TEST — Carried-forward state never shows blank "Supporting evidence (0)"
// ---------------------------------------------------------------------------
runTest('Abia test: carried-forward state inherits earlier evidence & explains "No new evidence added in this edition"', () => {
  const octPub = makePublication({
    id: 'dcm-2026-10-end',
    reportingPeriodLabel: '16th – 31st October 2026',
    year: 2026,
    month: 10,
    periodIndex: 2,
    periodStart: '2026-10-16',
    periodEnd: '2026-10-31',
    publicationDate: '2026-11-01',
    evidenceCutoffDate: '31 October 2026, 18:00 WAT',
    classifications: {
      ...makeAllStates('Insufficient evidence'),
      AB: {
        stateCode: 'AB',
        stateName: 'Abia',
        classification: 'Emerging concern',
        keyFinding: 'Verified uneven campaign billboard approval fees in Umuahia.',
        confidence: 'Medium',
        direction: 'Newly classified',
        carriedForward: false
      }
    }
  });

  const novDailyPub = makePublication({
    id: 'dcm-daily-2026-11-19',
    publicationFormat: 'daily',
    assessmentDate: '2026-11-19',
    reportingPeriodLabel: '19 November 2026',
    periodStart: '2026-11-19',
    periodEnd: '2026-11-19',
    publicationDate: '2026-11-19',
    evidenceCutoffDate: '19 November 2026, 18:00 WAT',
    isLatest: true,
    classifications: {
      ...makeAllStates('Insufficient evidence'),
      AB: {
        stateCode: 'AB',
        stateName: 'Abia',
        classification: 'Emerging concern',
        keyFinding: 'Verified uneven campaign billboard approval fees in Umuahia.',
        confidence: 'Medium',
        direction: 'Unchanged',
        carriedForward: true,
        carriedForwardFromPublicationId: 'dcm-2026-10-end'
      }
    }
  });

  const octAbiaEvidence: DcmEvidenceRecord = {
    id: 'ev-ab-2026-10-24-01',
    stateCode: 'AB',
    stateName: 'Abia',
    linkedPublicationIds: ['dcm-2026-10-end'],
    title: 'Abia State Signage & Advertisement Agency Tariff Invoice',
    publicDescription: 'Verified invoice issued to opposition campaign committee in Umuahia.',
    sourceName: 'Abia Signage Agency & Campaign Filing',
    sourcePublicationDate: '2026-10-24',
    sourceUrl: 'https://example.org/abia-tariff-record',
    verificationStatus: 'Corroborated (Multiple Sources)',
    isDisputed: false,
    visibility: 'public',
    status: 'published',
    approvalRecord: VALID_APPROVAL,
    createdAt: Date.parse('2026-10-25T10:00:00Z'),
    updatedAt: Date.parse('2026-10-25T10:00:00Z')
  };

  const panelData = resolveStateAssessmentPanelData({
    selectedPub: novDailyPub,
    previousPub: octPub,
    allPublishedSortedAsc: [octPub, novDailyPub],
    stateKey: 'Abia',
    evidenceRecords: [octAbiaEvidence],
    incidentRecords: [],
    developmentRecords: []
  });

  assert.equal(panelData.hasNewEvidenceInEdition, false, 'No new evidence was added directly to 19 Nov');
  assert.equal(panelData.inheritedSupportingEvidence.length, 1, 'Must inherit earlier October verified source');
  assert.equal(panelData.effectiveSupportingEvidence.length, 1, 'Effective supporting evidence must not be 0');
  assert.equal(panelData.underlyingAssessmentDateLabel, '16th – 31st October 2026');
  assert.equal(panelData.movementCategory, 'carried-forward');

  const overviewHtml = renderToStaticMarkup(
    React.createElement(DcmStatePopupModal, {
      panelData,
      selectedPeriodLabel: '19 November 2026',
      evidenceCutoffLabel: '19 November 2026, 18:00 WAT',
      isArchivedEdition: false,
      shareUrl: 'https://aeo.athenacentre.org/democratic-competitiveness-map?state=Abia&date=2026-11-19&publication=dcm-daily-2026-11-19',
      initialTab: 'overview',
      onClose: () => {},
      onSelectHistoricalEdition: () => {}
    })
  );

  assert.ok(overviewHtml.includes('No new evidence added in this edition'));
  assert.ok(overviewHtml.includes('16th – 31st October 2026'));
  assert.ok(overviewHtml.includes('Evidence (1)'), 'Tab must show inherited source count (1), never (0)');
  assert.equal(overviewHtml.includes('Supporting evidence (0)'), false);
  assert.equal(overviewHtml.includes('ev-ab-2026-10-24-01'), false, 'Internal database IDs must stay out of public UI');

  const evidenceHtml = renderToStaticMarkup(
    React.createElement(DcmStatePopupModal, {
      panelData,
      selectedPeriodLabel: '19 November 2026',
      evidenceCutoffLabel: '19 November 2026, 18:00 WAT',
      isArchivedEdition: false,
      shareUrl: 'https://aeo.athenacentre.org/democratic-competitiveness-map?state=Abia&date=2026-11-19&publication=dcm-daily-2026-11-19',
      initialTab: 'evidence',
      onClose: () => {},
      onSelectHistoricalEdition: () => {}
    })
  );

  assert.ok(evidenceHtml.includes('Abia State Signage &amp; Advertisement Agency Tariff Invoice'));
  assert.ok(evidenceHtml.includes('Source:'));
  assert.ok(evidenceHtml.includes('AEO reviewed:'));
});

// ---------------------------------------------------------------------------
// Test 7: Pop-up Modal Evidence + Incident Chronology + Stage 3 Panel SSR
// ---------------------------------------------------------------------------
runTest('DcmStatePopupModal and DcmStateAssessmentPanel render disputed notes, institutional responses & incident chronology cleanly', () => {
  const longUrl =
    'https://reports.independent-election-monitor.example.org/2026/11/nigeria/benue/movement-and-assembly-chronology?edition=2026-11-19';

  const prevPub = makePublication({
    id: 'dcm-2026-11-p1',
    reportingPeriodLabel: '1st – 15th November 2026',
    publicationDate: '2026-11-16'
  });

  const currentPub = makePublication({
    id: 'dcm-daily-2026-11-19',
    publicationFormat: 'daily',
    assessmentDate: '2026-11-19',
    reportingPeriodLabel: '19 November 2026',
    periodStart: '2026-11-19',
    periodEnd: '2026-11-19',
    publicationDate: '2026-11-19',
    evidenceCutoffDate: '19 November 2026, 18:00 WAT',
    isLatest: true,
    classifications: {
      ...makeAllStates('Insufficient evidence'),
      BE: {
        stateCode: 'BE',
        stateName: 'Benue',
        classification: 'Constrained',
        keyFinding: 'Initial obstruction on movement later followed by police statement and subsequent venue access.',
        direction: 'Deteriorating',
        confidence: 'High',
        carriedForward: false
      }
    }
  });

  const evidenceRecords: DcmEvidenceRecord[] = [
    {
      id: 'ev-be-2026-11-19-01',
      stateCode: 'BE',
      stateName: 'Benue',
      incidentId: 'inc-be-2026-11-19-01',
      linkedPublicationIds: ['dcm-daily-2026-11-19'],
      title: 'Makurdi Rally Movement Obstruction and Subsequent Police Statement',
      publicDescription: 'Verified report of convoy obstruction followed by written police clarification and restored passage.',
      sourceName: 'Benue Civic Monitoring Network',
      sourcePublicationDate: '2026-11-18',
      sourceUrl: longUrl,
      verificationStatus: 'Corroborated (Multiple Sources)',
      isDisputed: true,
      disputedClaimNote: 'Police command disputed timing of initial roadblock.',
      institutionalResponse: {
        requested: true,
        requestedDate: '2026-11-18',
        received: true,
        responseDate: '2026-11-19',
        respondentName: 'Benue State Police Command',
        publicSummary: 'Confirmed officers cleared access corridor for subsequent event.'
      },
      visibility: 'public',
      status: 'published',
      approvalRecord: VALID_APPROVAL,
      createdAt: Date.parse('2026-11-19T10:00:00Z'),
      updatedAt: Date.parse('2026-11-19T12:00:00Z')
    }
  ];

  const incidentRecords: DcmIncidentRecord[] = [
    {
      id: 'inc-be-2026-11-19-01',
      stateCode: 'BE',
      stateName: 'Benue',
      title: 'Movement and assembly access in Makurdi',
      summary: 'Tracks original obstruction, police response, and subsequent evidence of access without erasing earlier record.',
      researchStatusLabel: 'Qualified by subsequent access',
      firstReportedDate: '2026-11-17',
      linkedPublicationIds: ['dcm-daily-2026-11-19'],
      visibility: 'public',
      status: 'published',
      approvalRecord: VALID_APPROVAL,
      createdAt: Date.parse('2026-11-17T10:00:00Z'),
      updatedAt: Date.parse('2026-11-19T12:00:00Z')
    }
  ];

  const developmentRecords: DcmIncidentDevelopment[] = [
    {
      id: 'dev-be-01',
      incidentId: 'inc-be-2026-11-19-01',
      stateCode: 'BE',
      developmentDate: '2026-11-17',
      title: 'Original obstruction recorded',
      approvedDescription: 'Campaign convoy halted at approach road.',
      researchStatusLabel: 'Verified',
      sourceReferences: [{ sourceName: 'Civic Desk', publicationDate: '2026-11-17', url: longUrl }],
      linkedPublicationIds: ['dcm-daily-2026-11-19'],
      visibility: 'public',
      status: 'published',
      approvalRecord: VALID_APPROVAL,
      createdAt: Date.parse('2026-11-17T16:00:00Z'),
      updatedAt: Date.parse('2026-11-17T16:00:00Z')
    },
    {
      id: 'dev-be-02',
      incidentId: 'inc-be-2026-11-19-01',
      stateCode: 'BE',
      developmentDate: '2026-11-19',
      title: 'Police response and subsequent access',
      approvedDescription: 'Police issued directive and subsequent gathering proceeded without obstruction.',
      researchStatusLabel: 'Verified',
      isRemedyOrFollowUp: true,
      sourceReferences: [],
      linkedPublicationIds: ['dcm-daily-2026-11-19'],
      visibility: 'public',
      status: 'published',
      approvalRecord: VALID_APPROVAL,
      createdAt: Date.parse('2026-11-19T16:00:00Z'),
      updatedAt: Date.parse('2026-11-19T16:00:00Z')
    }
  ];

  const panelData = resolveStateAssessmentPanelData({
    selectedPub: currentPub,
    previousPub: prevPub,
    allPublishedSortedAsc: [prevPub, currentPub],
    stateKey: 'Benue',
    evidenceRecords,
    incidentRecords,
    developmentRecords
  });

  const popupEvidenceHtml = renderToStaticMarkup(
    React.createElement(DcmStatePopupModal, {
      panelData,
      selectedPeriodLabel: '19 November 2026',
      evidenceCutoffLabel: '19 November 2026, 18:00 WAT',
      isArchivedEdition: true,
      shareUrl: 'https://aeo.athenacentre.org/democratic-competitiveness-map?state=Benue&date=2026-11-19&publication=dcm-daily-2026-11-19',
      initialTab: 'evidence',
      onClose: () => {},
      onSelectHistoricalEdition: () => {},
      onReturnToLatest: () => {}
    })
  );

  assert.ok(popupEvidenceHtml.includes('Archived map'));
  assert.ok(popupEvidenceHtml.includes('Return to latest'));
  assert.ok(popupEvidenceHtml.includes('Police command disputed timing of initial roadblock.'));
  assert.ok(popupEvidenceHtml.includes('Benue State Police Command'));
  assert.ok(popupEvidenceHtml.includes('Original obstruction recorded'));
  assert.ok(popupEvidenceHtml.includes('Police response and subsequent access'));
  assert.ok(popupEvidenceHtml.includes('Follow-up / remedy'));
  assert.ok(popupEvidenceHtml.includes('Evidence confidence:'));
  assert.equal(popupEvidenceHtml.includes('AEO-RES-2026-11-19'), false, 'Internal approval reference must not appear publicly');
  assert.equal(popupEvidenceHtml.includes('ev-be-2026-11-19-01'), false, 'Internal evidence ID must not appear publicly');

  // Also ensure existing DcmStateAssessmentPanel continues rendering cleanly without regression
  const legacyPanelHtml = renderToStaticMarkup(
    React.createElement(DcmStateAssessmentPanel, {
      panelData,
      selectedPeriodLabel: '19 November 2026',
      evidenceCutoffLabel: '19 November 2026, 18:00 WAT',
      onSelectHistoricalEdition: () => {}
    })
  );
  assert.ok(legacyPanelHtml.includes('Classification Overview'));
  assert.ok(legacyPanelHtml.includes('Supporting Evidence'));
});

// ---------------------------------------------------------------------------
// Test 8: Classification legend canonical palette & Grey disclaimer
// ---------------------------------------------------------------------------
runTest('Classification legend uses canonical 5 colours & clear Grey disclaimer', () => {
  assert.equal(DCM_LEGEND_DEFINITIONS.length, 5);
  assert.equal(MAP_SELECTION_INSTRUCTION, 'Select a state to see its classification and the evidence behind it.');
  assert.equal(INSUFFICIENT_EVIDENCE_DISCLAIMER, 'Insufficient evidence does not mean conditions are open.');

  for (const item of DCM_LEGEND_DEFINITIONS) {
    assert.equal(item.hex, DCM_CANONICAL_PALETTE[item.code].hex);
    assert.equal(item.classification, DCM_CANONICAL_PALETTE[item.code].name);
  }

  assert.ok(
    dcmPreviewSource.includes('Grey is a statement about available evidence, not a judgement that conditions are open.'),
    'Map legend must explicitly clarify what Grey means'
  );
});

// ---------------------------------------------------------------------------
// Test 9: Zero horizontal overflow / fixed-width audit
// ---------------------------------------------------------------------------
runTest('Zero unsafe fixed pixel widths (>=300px) and mobile overflow protection across 320px-1440px', () => {
  assert.ok(dcmPreviewSource.includes('overflow-x-hidden'));
  const unsafeWidthPattern = /\b(?:width|minWidth)\s*:\s*['"`][3-9]\d{2,}px['"`]/g;
  assert.equal((dcmPreviewSource.match(unsafeWidthPattern) || []).length, 0);
  assert.equal((popupModalSource.match(unsafeWidthPattern) || []).length, 0);
  assert.equal((statePanelSource.match(unsafeWidthPattern) || []).length, 0);
});

// ---------------------------------------------------------------------------
// Test 10: Embedded homepage mode, DCM Brief route & read-only governance
// ---------------------------------------------------------------------------
runTest('Embedded homepage mode stays clean, DCM Brief route intact, and dcmMobile stays read-only', () => {
  assert.ok(dcmPreviewSource.includes('{!hideAside && ('));
  assert.ok(dcmPreviewSource.includes("fetch('/api/dcm-brief-request'"));
  assert.ok(serverSource.includes("app.post('/api/dcm-brief-request'"));

  const dcmMobileSource = fs.readFileSync(path.join(ROOT_DIR, 'src/utils/dcmMobile.ts'), 'utf8');
  assert.equal(dcmMobileSource.includes('setDoc'), false);
  assert.equal(dcmMobileSource.includes('updateDoc'), false);
  assert.equal(dcmMobileSource.includes('deleteDoc'), false);
  assert.equal(dcmMobileSource.includes('addDoc'), false);
});

console.log(`\nStage 1/4 Summary: ${passed}/10 passed.`);
