import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { INITIAL_DCM_PUBLICATIONS } from '../src/data/dcmInitialData';
import {
  DCM_DEVELOPMENT_TYPES,
  DCM_MONITORING_DOMAINS,
  DCM_TARIFF_RECORD_TYPES,
  DcmEvidenceRecord,
  DcmIncidentDevelopment,
  DcmIncidentRecord,
  DcmPublication
} from '../src/types/dcm';
import {
  carryForwardClassifications,
  createDailyDraft,
  runDcmPublicationChecks,
  validateDailyPublication
} from '../src/utils/dcmDaily';
import {
  resolveStateAssessmentPanelData,
  validateEvidenceRecord,
  validateIncidentDevelopment,
  validateIncidentRecord
} from '../src/utils/dcmEvidence';
import { resolveDailyDevelopments } from '../src/utils/dcmMobile';
import { DcmStatePopupModal } from '../src/components/DcmStatePopupModal';

let passed = 0;
let failed = 0;

function runTest(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`[PASS] ${name}`);
  } catch (err: any) {
    failed++;
    console.error(`[FAIL] ${name}: ${err?.message || err}`);
  }
}

const ADMIN_UID = 'stage2-admin-uid';
const basePub = INITIAL_DCM_PUBLICATIONS[INITIAL_DCM_PUBLICATIONS.length - 1];

// Test 1: Five AEO Monitoring Domains
runTest('1. All 5 AEO monitoring domains are defined and enforced across evidence, incidents, and states', () => {
  assert.equal(DCM_MONITORING_DOMAINS.length, 5);
  assert.ok(DCM_MONITORING_DOMAINS.includes('Political space (association & movement)'));
  assert.ok(DCM_MONITORING_DOMAINS.includes('Freedom of speech & expression'));
  assert.ok(DCM_MONITORING_DOMAINS.includes('Administrative & regulatory neutrality'));
  assert.ok(DCM_MONITORING_DOMAINS.includes('Security neutrality'));
  assert.ok(DCM_MONITORING_DOMAINS.includes('Political intimidation & violence'));

  const badEv = validateEvidenceRecord(
    {
      id: 'ev-an-2026-11-25-01',
      stateCode: 'AN',
      stateName: 'Anambra',
      linkedPublicationIds: ['dcm-daily-2026-11-25'],
      title: 'Invalid domain check',
      publicDescription: 'Testing rejection of an unapproved monitoring domain string.',
      sourceName: 'Official Notice',
      sourcePublicationDate: '2026-11-25',
      documentReference: 'AEO-DOC-01',
      verificationStatus: 'Official Document / Public Record',
      monitoringDomain: 'Made-up domain' as any,
      isDisputed: false,
      visibility: 'public',
      status: 'draft'
    },
    { isAuthorizedAdmin: true, actorUid: ADMIN_UID }
  );
  assert.equal(badEv.valid, false);
  assert.ok(badEv.errors.some((e) => e.toLowerCase().includes('monitoring domain')));
});

// Test 2: Three distinct dates + practical effect + Anambra/Abia/Enugu tariff/venue cost structured record
runTest('2. Anambra/Abia/Enugu billboard & venue cost record + 3 distinct dates validate and render in one-tap pop-up', () => {
  assert.deepEqual(DCM_TARIFF_RECORD_TYPES, [
    'Published tariff',
    'Invoice',
    'Payment',
    'Waiver',
    'Refusal'
  ]);

  const draft = createDailyDraft({
    assessmentDate: '2026-11-25',
    cutoffTimeWat: '17:00',
    sourcePub: basePub,
    createdByUid: ADMIN_UID
  });

  const publishedDay: DcmPublication = {
    ...draft,
    status: 'published',
    isLatest: true,
    publishedAt: '2026-11-25T16:30:00.000Z',
    summary: 'Daily assessment reviewing outdoor signage invoices in Anambra against published state tariffs.',
    approvalRecord: {
      approved: true,
      approvedAt: '2026-11-25T16:20:00.000Z',
      recordedByUid: ADMIN_UID,
      recordedAt: '2026-11-25T16:21:00.000Z'
    },
    classifications: {
      ...draft.classifications,
      AN: {
        ...draft.classifications.AN,
        classification: 'Emerging concern',
        direction: 'deteriorating',
        confidence: 'Medium',
        carriedForward: false,
        keyFinding: 'Signage agency issued a refusal notice on opposition billboards despite payment of the published tariff.',
        classificationRationale: 'Signage agency issued a refusal notice on opposition billboards despite payment of the published tariff.',
        practicalCompetitivenessEffect: 'Reduced opposition campaign visibility along primary Awka corridors ahead of rallies.',
        monitoringDomains: ['Administrative & regulatory neutrality']
      }
    }
  };

  const tariffEvidence: DcmEvidenceRecord = {
    id: 'ev-an-2026-11-25-01',
    stateCode: 'AN',
    stateName: 'Anambra',
    linkedPublicationIds: [publishedDay.id],
    title: 'ANSAA billboard permit refusal following tariff payment',
    publicDescription:
      'Documentary record showing an opposition campaign paid the published signage tariff and subsequently received a written refusal for Awka sites.',
    sourceName: 'ANSAA Official Notice & Payment Receipt',
    eventDate: '2026-11-22',
    sourcePublicationDate: '2026-11-23',
    aeoReviewDate: '2026-11-25',
    monitoringDomain: 'Administrative & regulatory neutrality',
    practicalEffect: 'Opposition billboards remained unmounted in Awka while comparable ruling-party boards stayed up.',
    tariffRecord: {
      recordType: 'Refusal',
      authority: 'Anambra State Signage and Advertisement Agency (ANSAA)',
      transactionDate: '2026-11-22',
      category: 'Billboard / Outdoor signage',
      amountOrTerms: 'NGN 5,000,000 published campaign signage tariff',
      comparableTransaction: 'Ruling party campaign billboards erected along Zik Avenue under waiver/standing approval',
      practicalEffect: 'Prevented opposition outdoor advertising on primary Awka commuter corridors.'
    },
    documentReference: 'ANSAA/2026/11/REF-04',
    verificationStatus: 'Official Document / Public Record',
    isDisputed: false,
    visibility: 'public',
    status: 'published',
    approvalRecord: {
      approved: true,
      approvedAt: '2026-11-25T16:15:00.000Z',
      recordedByUid: ADMIN_UID,
      recordedAt: '2026-11-25T16:16:00.000Z'
    },
    publishedAt: '2026-11-25T16:25:00.000Z',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    createdByUid: ADMIN_UID,
    updatedByUid: ADMIN_UID
  };

  const evValidation = validateEvidenceRecord(tariffEvidence, {
    isAuthorizedAdmin: true,
    actorUid: ADMIN_UID
  });
  assert.equal(evValidation.valid, true, evValidation.errors.join('; '));

  const panel = resolveStateAssessmentPanelData({
    selectedPub: publishedDay,
    previousPub: basePub,
    allPublishedSortedAsc: [basePub, publishedDay],
    stateKey: 'AN',
    evidenceRecords: [tariffEvidence],
    incidentRecords: [],
    developmentRecords: []
  });

  assert.equal(panel.supportingEvidence.length, 1);
  assert.equal(panel.supportingEvidence[0].eventDateDisplay, '22 Nov 2026');
  assert.equal(panel.supportingEvidence[0].sourceDateDisplay, '23 Nov 2026');
  assert.equal(panel.supportingEvidence[0].reviewDateDisplay, '25 Nov 2026');
  assert.equal(panel.supportingEvidence[0].tariffRecord?.recordType, 'Refusal');

  const html = renderToStaticMarkup(
    React.createElement(DcmStatePopupModal, {
      panelData: panel,
      selectedPeriodLabel: '25 November 2026',
      evidenceCutoffLabel: '25 November 2026, 17:00 WAT (UTC+01:00)',
      isArchivedEdition: false,
      shareUrl: 'https://aeo.ng/democratic-competitiveness-map?edition=dcm-daily-2026-11-25&state=AN',
      initialTab: 'evidence',
      onClose: () => {},
      onSelectHistoricalEdition: () => {}
    })
  );

  assert.ok(html.includes('Event date:'), 'Must show distinct Event date');
  assert.ok(html.includes('22 Nov 2026'), 'Must render formatted event date');
  assert.ok(html.includes('Source:'), 'Must show Source with source date');
  assert.ok(html.includes('23 Nov 2026'), 'Must render formatted source date');
  assert.ok(html.includes('AEO reviewed:'), 'Must show distinct AEO review date');
  assert.ok(html.includes('25 Nov 2026'), 'Must render formatted AEO review date');
  assert.ok(html.includes('Administrative &amp; regulatory neutrality'), 'Must show monitoring domain');
  assert.ok(html.includes('Refusal · Billboard / Outdoor signage'), 'Must render structured tariff record header');
  assert.ok(html.includes('Within-state comparable:'), 'Must render within-state comparable transaction');
});

// Test 3: Benue multi-event sequence (obstruction -> police response -> subsequent access)
runTest('3. Benue multi-event sequence preserves obstruction, police response, and subsequent access distinctly', () => {
  assert.deepEqual(DCM_DEVELOPMENT_TYPES, [
    'Initial incident',
    'Institutional / police response',
    'Subsequent access / remedy',
    'Editorial update'
  ]);

  const draft = createDailyDraft({
    assessmentDate: '2026-11-26',
    cutoffTimeWat: '17:00',
    sourcePub: basePub,
    createdByUid: ADMIN_UID
  });

  const publishedDay: DcmPublication = {
    ...draft,
    status: 'published',
    isLatest: true,
    publishedAt: '2026-11-26T16:30:00.000Z',
    summary: 'Daily update recording subsequent access in Benue without erasing the earlier convoy obstruction.',
    approvalRecord: {
      approved: true,
      approvedAt: '2026-11-26T16:20:00.000Z',
      recordedByUid: ADMIN_UID,
      recordedAt: '2026-11-26T16:21:00.000Z'
    }
  };

  const benueIncident: DcmIncidentRecord = {
    id: 'inc-be-2026-11-24-01',
    stateCode: 'BE',
    stateName: 'Benue',
    title: 'Opposition campaign movement and town-hall access in Makurdi',
    summary: 'Initial roadblock delayed an opposition convoy entering Makurdi; police later clarified security protocol and a subsequent meeting proceeded.',
    researchStatusLabel: 'Monitored with subsequent access noted',
    firstReportedDate: '2026-11-24',
    monitoringDomain: 'Political space (association & movement)',
    practicalEffect: 'Initial mobilisation was delayed by three hours before subsequent access was restored.',
    linkedPublicationIds: [publishedDay.id],
    visibility: 'public',
    status: 'published',
    approvalRecord: {
      approved: true,
      approvedAt: '2026-11-26T16:15:00.000Z',
      recordedByUid: ADMIN_UID,
      recordedAt: '2026-11-26T16:16:00.000Z'
    },
    publishedAt: '2026-11-26T16:20:00.000Z',
    createdAt: 1,
    updatedAt: 1,
    createdByUid: ADMIN_UID,
    updatedByUid: ADMIN_UID
  };

  assert.equal(validateIncidentRecord(benueIncident, { isAuthorizedAdmin: true, actorUid: ADMIN_UID }).valid, true);

  const devs: DcmIncidentDevelopment[] = [
    {
      id: 'dev-be-01',
      incidentId: benueIncident.id,
      stateCode: 'BE',
      developmentDate: '2026-11-24',
      title: 'Convoy halted at Makurdi entry checkpoint',
      approvedDescription: 'Verified observer reports confirm the candidate convoy was turned back for three hours.',
      researchStatusLabel: 'Verified by Research',
      developmentType: 'Initial incident',
      isRemedyOrFollowUp: false,
      sourceReferences: [{ sourceName: 'AEO Field Monitor', publicationDate: '2026-11-24', documentReference: 'BEN-01' }],
      linkedPublicationIds: [publishedDay.id],
      visibility: 'public',
      status: 'published',
      approvalRecord: benueIncident.approvalRecord,
      publishedAt: '2026-11-26T16:20:00.000Z',
      createdAt: 10,
      updatedAt: 10,
      createdByUid: ADMIN_UID,
      updatedByUid: ADMIN_UID
    },
    {
      id: 'dev-be-02',
      incidentId: benueIncident.id,
      stateCode: 'BE',
      developmentDate: '2026-11-25',
      title: 'Benue Police Command issues clarification statement',
      approvedDescription: 'State Police Command stated the checkpoint was a routine security cordon and invited prior route notification.',
      researchStatusLabel: 'Official response recorded',
      developmentType: 'Institutional / police response',
      isRemedyOrFollowUp: false,
      sourceReferences: [{ sourceName: 'Benue Police Command', publicationDate: '2026-11-25', documentReference: 'BEN-02' }],
      linkedPublicationIds: [publishedDay.id],
      visibility: 'public',
      status: 'published',
      approvalRecord: benueIncident.approvalRecord,
      publishedAt: '2026-11-26T16:20:00.000Z',
      createdAt: 20,
      updatedAt: 20,
      createdByUid: ADMIN_UID,
      updatedByUid: ADMIN_UID
    },
    {
      id: 'dev-be-03',
      incidentId: benueIncident.id,
      stateCode: 'BE',
      developmentDate: '2026-11-26',
      title: 'Subsequent town-hall rally held without obstruction',
      approvedDescription: 'The party held its rescheduled Makurdi assembly peacefully under police presence.',
      researchStatusLabel: 'Subsequent access confirmed',
      developmentType: 'Subsequent access / remedy',
      isRemedyOrFollowUp: true,
      sourceReferences: [{ sourceName: 'Channels TV', publicationDate: '2026-11-26', url: 'https://www.channelstv.com/benue-rally' }],
      linkedPublicationIds: [publishedDay.id],
      visibility: 'public',
      status: 'published',
      approvalRecord: benueIncident.approvalRecord,
      publishedAt: '2026-11-26T16:20:00.000Z',
      createdAt: 30,
      updatedAt: 30,
      createdByUid: ADMIN_UID,
      updatedByUid: ADMIN_UID
    }
  ];

  for (const dev of devs) {
    const check = validateIncidentDevelopment(dev, { isAuthorizedAdmin: true, actorUid: ADMIN_UID });
    assert.equal(check.valid, true, check.errors.join('; '));
  }

  const panel = resolveStateAssessmentPanelData({
    selectedPub: publishedDay,
    previousPub: basePub,
    allPublishedSortedAsc: [basePub, publishedDay],
    stateKey: 'BE',
    evidenceRecords: [],
    incidentRecords: [benueIncident],
    developmentRecords: devs
  });

  assert.equal(panel.incidents.length, 1);
  assert.equal(panel.incidents[0].developments.length, 3);
  assert.equal(panel.incidents[0].developments[0].developmentType, 'Initial incident');
  assert.equal(panel.incidents[0].developments[1].developmentType, 'Institutional / police response');
  assert.equal(panel.incidents[0].developments[2].developmentType, 'Subsequent access / remedy');

  const html = renderToStaticMarkup(
    React.createElement(DcmStatePopupModal, {
      panelData: panel,
      selectedPeriodLabel: '26 November 2026',
      evidenceCutoffLabel: '26 November 2026, 17:00 WAT (UTC+01:00)',
      isArchivedEdition: false,
      shareUrl: 'https://aeo.ng/democratic-competitiveness-map?edition=dcm-daily-2026-11-26&state=BE',
      initialTab: 'evidence',
      onClose: () => {},
      onSelectHistoricalEdition: () => {}
    })
  );

  assert.ok(html.includes('Initial incident'));
  assert.ok(html.includes('Institutional / police response'));
  assert.ok(html.includes('Subsequent access / remedy'));
});

// Test 4: Built-in Publication Checks (contradiction check + substantive rationale check + carry-forward normalization)
runTest('4. Built-in publication checks block "first assessed + retained" contradiction and missing rationale on updated substantive states', () => {
  // 4a. carryForwardClassifications must normalize 'newly-classified' -> 'unchanged'
  const sourceWithNewlyClassified: DcmPublication = {
    ...basePub,
    classifications: {
      ...basePub.classifications,
      AB: {
        ...basePub.classifications.AB,
        classification: 'Emerging concern',
        direction: 'newly-classified',
        carriedForward: false
      }
    }
  };
  const carried = carryForwardClassifications(sourceWithNewlyClassified);
  assert.equal(carried.AB.carriedForward, true);
  assert.equal(carried.AB.direction, 'unchanged', 'Carried-forward state must never remain newly-classified');

  // 4b. Explicit contradiction is blocked by validateDailyPublication & runDcmPublicationChecks
  const draft = createDailyDraft({
    assessmentDate: '2026-11-27',
    cutoffTimeWat: '17:00',
    sourcePub: basePub,
    createdByUid: ADMIN_UID
  });

  const contradictoryDraft: DcmPublication = {
    ...draft,
    classifications: {
      ...draft.classifications,
      AB: {
        ...draft.classifications.AB,
        carriedForward: true,
        direction: 'newly-classified'
      }
    }
  };
  const contradictionCheck = validateDailyPublication(contradictoryDraft, {
    isAuthorizedAdmin: true,
    actorUid: ADMIN_UID,
    sourcePub: basePub
  });
  assert.equal(contradictionCheck.valid, false);
  assert.ok(contradictionCheck.errors.some((e) => e.includes('first assessed') && e.includes('retained')));

  // 4c. Missing rationale on newly updated substantive colour is blocked before publish
  const missingRationaleDraft: DcmPublication = {
    ...draft,
    status: 'published',
    publishedAt: '2026-11-27T16:30:00.000Z',
    summary: 'Daily update attempting to change Enugu without a rationale.',
    approvalRecord: {
      approved: true,
      approvedAt: '2026-11-27T16:20:00.000Z',
      recordedByUid: ADMIN_UID,
      recordedAt: '2026-11-27T16:21:00.000Z'
    },
    classifications: {
      ...draft.classifications,
      EN: {
        ...draft.classifications.EN,
        classification: 'Constrained',
        carriedForward: false,
        direction: 'deteriorating',
        keyFinding: '',
        classificationRationale: '',
        evidenceSummary: ''
      }
    }
  };
  const rationaleCheck = validateDailyPublication(missingRationaleDraft, {
    isAuthorizedAdmin: true,
    actorUid: ADMIN_UID,
    sourcePub: basePub
  });
  assert.equal(rationaleCheck.valid, false);
  assert.ok(rationaleCheck.errors.some((e) => e.includes('Substantive classification requires an approved rationale')));

  const readiness = runDcmPublicationChecks({
    pub: missingRationaleDraft,
    sourcePub: basePub,
    evidenceRecords: []
  });
  assert.equal(readiness.find((c) => c.id === 'substantive-rationale')?.status, 'fail');
  assert.equal(readiness.find((c) => c.id === 'linked-public-evidence')?.status, 'warn');
});

// Test 5: Editor-selected featured developments (up to 3)
runTest('5. Editor-selected featured daily developments enforce max 3 and lead resolveDailyDevelopments', () => {
  const draft = createDailyDraft({
    assessmentDate: '2026-11-28',
    cutoffTimeWat: '17:00',
    sourcePub: basePub,
    createdByUid: ADMIN_UID
  });

  // 4 featured developments must fail validation
  const tooMany = validateDailyPublication(
    {
      ...draft,
      featuredDevelopments: [
        { stateCode: 'AB', category: 'new-evidence-no-change', headline: 'Abia update headline one.' },
        { stateCode: 'AN', category: 'colour-change', headline: 'Anambra update headline two.' },
        { stateCode: 'BE', category: 'new-evidence-no-change', headline: 'Benue update headline three.' },
        { stateCode: 'EN', category: 'correction', headline: 'Enugu fourth item should fail.' }
      ]
    },
    { isAuthorizedAdmin: true, actorUid: ADMIN_UID, sourcePub: basePub }
  );
  assert.equal(tooMany.valid, false);
  assert.ok(tooMany.errors.some((e) => e.includes('At most 3')));

  const pubWithCurated: DcmPublication = {
    ...draft,
    status: 'published',
    publishedAt: '2026-11-28T16:30:00.000Z',
    summary: 'Daily edition with curated developments.',
    approvalRecord: {
      approved: true,
      approvedAt: '2026-11-28T16:20:00.000Z',
      recordedByUid: ADMIN_UID,
      recordedAt: '2026-11-28T16:21:00.000Z'
    },
    featuredDevelopments: [
      {
        stateCode: 'BE',
        category: 'new-evidence-no-change',
        headline: 'Police confirm subsequent rally access in Makurdi; colour unchanged.'
      },
      {
        stateCode: 'AN',
        category: 'correction',
        headline: 'Clarified Awka billboard tariff notice date without altering classification.'
      }
    ]
  };

  const resolved = resolveDailyDevelopments({
    activePub: pubWithCurated,
    previousPub: basePub
  });
  assert.equal(resolved.featured.length, 2);
  assert.equal(resolved.featured[0].stateCode, 'BE');
  assert.equal(resolved.featured[0].countsAsColourChange, false);
  assert.equal(resolved.colourChangeCount, 0);
});

// Test 6: Firestore rules & blueprint include Stage 2 validators while preserving privacy/security invariants
runTest('6. firestore.rules and firebase-blueprint.json include Stage 2 validators and preserve privacy guards', () => {
  const rulesText = fs.readFileSync(path.resolve('firestore.rules'), 'utf8');
  const blueprintText = fs.readFileSync(path.resolve('firebase-blueprint.json'), 'utf8');

  assert.ok(rulesText.includes('isValidDcmMonitoringDomain'));
  assert.ok(rulesText.includes('isValidDcmTariffRecord'));
  assert.ok(rulesText.includes("'featuredDevelopments'"));
  assert.ok(rulesText.includes("'eventDate'"));
  assert.ok(rulesText.includes("'aeoReviewDate'"));
  assert.ok(rulesText.includes("'tariffRecord'"));
  assert.ok(rulesText.includes("'developmentType'"));
  assert.ok(rulesText.includes("Unverified Lead (Private)"));

  assert.ok(blueprintText.includes('"featuredDevelopments"'));
  assert.ok(blueprintText.includes('"eventDate"'));
  assert.ok(blueprintText.includes('"aeoReviewDate"'));
  assert.ok(blueprintText.includes('"tariffRecord"'));
  assert.ok(blueprintText.includes('"developmentType"'));
});

console.log(`\nStage 2 Redesign Workflow Test Summary: ${passed}/${passed + failed} passed.`);
if (failed > 0) {
  process.exit(1);
}
