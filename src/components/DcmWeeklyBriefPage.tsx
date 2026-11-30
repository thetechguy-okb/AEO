import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Check, Copy, Link2 } from 'lucide-react';
import { useCMS } from '../context/CMSContext';
import { INITIAL_DCM_PUBLICATIONS } from '../data/dcmInitialData';
import { DCM_COLORS, DcmWeeklyBrief } from '../types/dcm';
import {
  resolveJurisdictionMeta,
  resolvePublicDcmPublications,
  resolvePublicationMetadata
} from '../utils/dcmConsistency';
import { buildDcmPermalinkUrl } from '../utils/dcmArchive';
import {
  buildWeeklyBriefPermalink,
  resolvePublicWeeklyBriefs,
  resolveSelectedWeeklyBrief
} from '../utils/dcmWeeklyBrief';

function navigateInApp(to: string) {
  if (typeof window === 'undefined') return;
  window.history.pushState({}, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo(0, 0);
}

function splitParagraphs(text?: string): string[] {
  return (text || '')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

export interface DcmWeeklyBriefPageViewProps {
  weeklyBriefs: DcmWeeklyBrief[];
  allPublications: ReturnType<typeof resolvePublicDcmPublications>;
  initialSearch?: string;
}

export const DcmWeeklyBriefPageView: React.FC<DcmWeeklyBriefPageViewProps> = ({
  weeklyBriefs,
  allPublications,
  initialSearch
}) => {
  const publicBriefs = useMemo(() => resolvePublicWeeklyBriefs(weeklyBriefs), [weeklyBriefs]);
  const publishedDailyAsc = useMemo(
    () => resolvePublicDcmPublications(allPublications, INITIAL_DCM_PUBLICATIONS),
    [allPublications]
  );

  const searchStr =
    initialSearch !== undefined
      ? initialSearch
      : typeof window !== 'undefined'
        ? window.location.search
        : '';

  const initialResolution = useMemo(
    () => resolveSelectedWeeklyBrief(publicBriefs, searchStr),
    [publicBriefs, searchStr]
  );

  const [selectedBriefId, setSelectedBriefId] = useState<string | null>(
    initialResolution.activeBrief?.id || null
  );
  const [notice, setNotice] = useState<string | null>(initialResolution.notice);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);

  useEffect(() => {
    const res = resolveSelectedWeeklyBrief(publicBriefs, searchStr);
    if (!selectedBriefId && res.activeBrief) {
      setSelectedBriefId(res.activeBrief.id);
    } else if (selectedBriefId && !publicBriefs.some((b) => b.id === selectedBriefId)) {
      setSelectedBriefId(res.activeBrief?.id || null);
    }
    if (res.notice) setNotice(res.notice);
  }, [publicBriefs, searchStr, selectedBriefId]);

  const activeBrief = useMemo(() => {
    if (publicBriefs.length === 0) return null;
    if (selectedBriefId) {
      return publicBriefs.find((b) => b.id === selectedBriefId) || publicBriefs[0];
    }
    return publicBriefs[0];
  }, [publicBriefs, selectedBriefId]);

  const handleSelectBrief = (brief: DcmWeeklyBrief) => {
    setSelectedBriefId(brief.id);
    setNotice(null);
    if (typeof window !== 'undefined') {
      const nextUrl = buildWeeklyBriefPermalink(brief.id, { relative: true });
      window.history.pushState({ briefId: brief.id }, '', nextUrl);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const permanentUrl = activeBrief ? buildWeeklyBriefPermalink(activeBrief.id) : '';

  const handleCopyPermanentLink = async () => {
    if (!permanentUrl) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(permanentUrl);
        setCopiedLink(true);
        setTimeout(() => setCopiedLink(false), 2500);
      }
    } catch {
      // Clipboard blocked in restricted context
    }
  };

  const linkedEditions = useMemo(() => {
    if (!activeBrief) return [];
    const byId = new Map(publishedDailyAsc.map((p) => [p.id, p]));
    return (activeBrief.linkedPublicationIds || [])
      .map((id) => byId.get(id))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
  }, [activeBrief, publishedDailyAsc]);

  // Anchor publication for state links (newest linked edition, or latest published edition)
  const anchorEdition = useMemo(() => {
    if (linkedEditions.length > 0) return linkedEditions[linkedEditions.length - 1];
    return publishedDailyAsc.length > 0 ? publishedDailyAsc[publishedDailyAsc.length - 1] : null;
  }, [linkedEditions, publishedDailyAsc]);

  return (
    <div
      className="min-h-screen bg-[#F8FAFC] text-[#0B1F3A]"
      style={{
        fontFamily: "'IBM Plex Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
      }}
    >
      {/* Institutional Navy Masthead */}
      <header className="bg-[#0B1F3A] text-white border-b border-[#1A355C]">
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 py-5 sm:py-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <a
              href="/democratic-competitiveness-map"
              onClick={(e) => {
                e.preventDefault();
                navigateInApp('/democratic-competitiveness-map');
              }}
              className="inline-flex items-center gap-1.5 min-h-[40px] text-xs font-semibold text-slate-200 hover:text-white transition-colors whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Return to Daily Map</span>
            </a>

            <div className="flex items-center gap-4 text-xs text-slate-300">
              <span>Athena Election Observatory</span>
              <span aria-hidden="true">·</span>
              <span>Democratic Competitiveness Map</span>
            </div>
          </div>

          <div className="space-y-1.5 max-w-3xl">
            <h1 className="m-0 text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight [text-wrap:balance]">
              Weekly Analytical Brief
            </h1>
            <p className="m-0 text-sm text-slate-300 leading-relaxed">
              What mattered across the week, and why — cross-state synthesis, institutional remedies, and patterns drawn from AEO’s approved daily records.
            </p>
          </div>
        </div>
      </header>

      <main className="max-w-[1200px] mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {notice && (
          <div
            role="status"
            className="mb-6 bg-white border border-slate-300 rounded-lg px-4 py-3 text-sm text-slate-700"
          >
            {notice}
          </div>
        )}

        {!activeBrief ? (
          <section className="bg-white border border-slate-200 rounded-xl p-6 sm:p-10 max-w-2xl space-y-4">
            <h2 className="m-0 text-xl font-bold text-[#0B1F3A]">
              No Weekly Analytical Brief published yet
            </h2>
            <p className="m-0 text-sm sm:text-base text-slate-700 leading-relaxed">
              AEO publishes the Weekly Analytical Brief separately from the daily Democratic Competitiveness Map to compare developments across states, examine remedies, and explain emerging patterns over each reporting week.
            </p>
            <div className="pt-2 flex flex-wrap items-center gap-3">
              <a
                href="/democratic-competitiveness-map"
                onClick={(e) => {
                  e.preventDefault();
                  navigateInApp('/democratic-competitiveness-map');
                }}
                className="inline-flex items-center justify-center min-h-[44px] px-4 py-2 bg-[#0B1F3A] text-white hover:bg-[#134074] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap"
              >
                Open the Daily Map
              </a>
            </div>
          </section>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Primary Editorial Reading Column */}
            <article className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 sm:p-8 space-y-7">
              {/* Brief Header & Permanent Link */}
              <div className="space-y-3 pb-6 border-b border-slate-200">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 tabular-nums">
                  <span className="font-semibold text-[#134074]">
                    Reporting period: {activeBrief.reportingWeekLabel}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>Published {activeBrief.publicationDate}</span>
                  <span aria-hidden="true">·</span>
                  <span>Methodology {activeBrief.methodologyVersion}</span>
                </div>

                <h2 className="m-0 text-2xl sm:text-[28px] font-bold text-[#0B1F3A] leading-snug [text-wrap:balance]">
                  {activeBrief.title}
                </h2>

                <div className="pt-1 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs text-slate-500 font-mono truncate max-w-full">
                    Permanent record: {activeBrief.id}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyPermanentLink}
                    className="inline-flex items-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#0B1F3A] cursor-pointer transition-colors whitespace-nowrap shrink-0"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                        <span>Permanent link copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy permanent link</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {/* Section 1: Executive Synthesis */}
              <section className="space-y-3">
                <h3 className="m-0 text-sm font-semibold text-[#134074]">
                  What mattered this week, and why
                </h3>
                <div className="space-y-3.5 text-[15px] sm:text-base text-slate-800 leading-[1.7] max-w-[68ch]">
                  {splitParagraphs(activeBrief.summary).map((para, idx) => (
                    <p key={idx} className="m-0">
                      {para}
                    </p>
                  ))}
                </div>
              </section>

              {/* Section 2: Key Patterns Across States */}
              {activeBrief.keyPatterns && (
                <section className="pt-6 border-t border-slate-200 space-y-3">
                  <h3 className="m-0 text-base sm:text-lg font-bold text-[#0B1F3A]">
                    Key patterns across Nigeria
                  </h3>
                  <div className="space-y-3.5 text-[15px] sm:text-base text-slate-800 leading-[1.7] max-w-[68ch]">
                    {splitParagraphs(activeBrief.keyPatterns).map((para, idx) => (
                      <p key={idx} className="m-0">
                        {para}
                      </p>
                    ))}
                  </div>
                </section>
              )}

              {/* Section 3: Cross-State Comparison */}
              {activeBrief.crossStateComparison && (
                <section className="pt-6 border-t border-slate-200 space-y-3">
                  <h3 className="m-0 text-base sm:text-lg font-bold text-[#0B1F3A]">
                    Cross-state comparison
                  </h3>
                  <div className="space-y-3.5 text-[15px] sm:text-base text-slate-800 leading-[1.7] max-w-[68ch]">
                    {splitParagraphs(activeBrief.crossStateComparison).map((para, idx) => (
                      <p key={idx} className="m-0">
                        {para}
                      </p>
                    ))}
                  </div>
                </section>
              )}

              {/* Section 4: Remedies & Institutional Responses */}
              {activeBrief.remediesAndResponses && (
                <section className="pt-6 border-t border-slate-200 space-y-3">
                  <h3 className="m-0 text-base sm:text-lg font-bold text-[#0B1F3A]">
                    Remedies and institutional responses
                  </h3>
                  <div className="space-y-3.5 text-[15px] sm:text-base text-slate-800 leading-[1.7] max-w-[68ch]">
                    {splitParagraphs(activeBrief.remediesAndResponses).map((para, idx) => (
                      <p key={idx} className="m-0">
                        {para}
                      </p>
                    ))}
                  </div>
                </section>
              )}

              {/* Highlighted States — Direct Permanent Links to Map Assessments */}
              {activeBrief.highlightedStateCodes.length > 0 && (
                <section className="pt-6 border-t border-slate-200 space-y-3">
                  <h3 className="m-0 text-base font-bold text-[#0B1F3A]">
                    States examined in this brief
                  </h3>
                  <p className="m-0 text-xs text-slate-600">
                    Open any state below to inspect its dated map classification and verified supporting evidence.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {activeBrief.highlightedStateCodes.map((code) => {
                      const meta = resolveJurisdictionMeta(code);
                      if (!meta) return null;
                      const stateRec = anchorEdition?.classifications?.[meta.code];
                      const cls = stateRec?.classification || 'Insufficient evidence';
                      const colorInfo = DCM_COLORS[cls] || DCM_COLORS['Insufficient evidence'];
                      const stateUrl = anchorEdition
                        ? buildDcmPermalinkUrl({
                            publication: anchorEdition,
                            stateName: meta.name
                          })
                        : `/democratic-competitiveness-map?state=${encodeURIComponent(meta.name)}`;

                      return (
                        <a
                          key={meta.code}
                          href={stateUrl}
                          onClick={(e) => {
                            e.preventDefault();
                            navigateInApp(stateUrl);
                          }}
                          className="min-h-[48px] px-3.5 py-2.5 rounded-lg border border-slate-200 hover:border-slate-300 bg-slate-50/70 hover:bg-slate-100 flex items-center justify-between gap-3 transition-colors"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span
                              aria-hidden="true"
                              className="w-3.5 h-3.5 rounded-[3px] border border-black/15 shrink-0"
                              style={{ backgroundColor: colorInfo.fill }}
                            />
                            <div className="min-w-0">
                              <span className="block text-sm font-semibold text-[#0B1F3A] truncate">
                                {meta.name}
                              </span>
                              <span className="block text-xs text-slate-600 truncate">
                                {cls}
                              </span>
                            </div>
                          </div>
                          <ArrowUpRight className="w-4 h-4 text-[#134074] shrink-0" aria-hidden="true" />
                        </a>
                      );
                    })}
                  </div>
                </section>
              )}

              {/* Approved Daily Editions Drawn On */}
              {linkedEditions.length > 0 && (
                <section className="pt-6 border-t border-slate-200 space-y-3">
                  <h3 className="m-0 text-base font-bold text-[#0B1F3A]">
                    Approved daily editions drawn on
                  </h3>
                  <ul className="m-0 p-0 list-none divide-y divide-slate-200 border border-slate-200 rounded-lg">
                    {linkedEditions.map((ed) => {
                      const edMeta = resolvePublicationMetadata(ed);
                      const edUrl = buildDcmPermalinkUrl({ publication: ed });
                      return (
                        <li key={ed.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <span className="block text-sm font-semibold text-[#0B1F3A] truncate">
                              {edMeta.periodLabel}
                            </span>
                            <span className="block text-xs text-slate-500 tabular-nums">
                              Evidence cut-off: {edMeta.evidenceCutoffLabel}
                            </span>
                          </div>
                          <a
                            href={edUrl}
                            onClick={(e) => {
                              e.preventDefault();
                              navigateInApp(edUrl);
                            }}
                            className="inline-flex items-center gap-1 min-h-[40px] px-2.5 text-xs font-semibold text-[#134074] hover:text-[#0B1F3A] whitespace-nowrap shrink-0"
                          >
                            <span>View map</span>
                            <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}
            </article>

            {/* Right Margin Sidebar: Weekly Brief Archive & Permanent Link */}
            <aside className="lg:col-span-4 space-y-5">
              <section
                aria-label="Weekly Analytical Brief Archive"
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-3.5"
              >
                <div className="space-y-1">
                  <h2 className="m-0 text-base font-bold text-[#0B1F3A]">
                    Weekly Brief Archive
                  </h2>
                  <p className="m-0 text-xs text-slate-600 tabular-nums">
                    {publicBriefs.length} published {publicBriefs.length === 1 ? 'edition' : 'editions'}
                  </p>
                </div>

                <ul className="m-0 p-0 list-none divide-y divide-slate-200">
                  {publicBriefs.map((brief) => {
                    const isSelected = brief.id === activeBrief.id;
                    return (
                      <li key={brief.id} className="py-1.5 first:pt-0 last:pb-0">
                        <button
                          type="button"
                          onClick={() => handleSelectBrief(brief)}
                          aria-current={isSelected ? 'page' : undefined}
                          className={`w-full text-left px-3 py-2.5 rounded-lg border cursor-pointer transition-colors ${
                            isSelected
                              ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                              : 'bg-white hover:bg-slate-50 text-[#0B1F3A] border-transparent'
                          }`}
                        >
                          <span
                            className={`block text-xs tabular-nums ${
                              isSelected ? 'text-slate-200' : 'text-slate-500'
                            }`}
                          >
                            {brief.reportingWeekLabel}
                          </span>
                          <span className="block text-sm font-semibold leading-snug mt-0.5">
                            {brief.title}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>

              <section className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5 text-xs text-slate-600 leading-relaxed">
                <div className="flex items-center gap-1.5 font-semibold text-[#0B1F3A] text-sm">
                  <Link2 className="w-4 h-4 text-[#134074]" aria-hidden="true" />
                  <span>About this publication</span>
                </div>
                <p className="m-0">
                  The Weekly Analytical Brief is published separately from the daily Democratic Competitiveness Map. Every brief has a permanent link and remains archived for historical verification.
                </p>
                <p className="m-0">
                  AEO makes editorial judgements from verified evidence and does not publish scores, rankings, league tables, or election predictions.
                </p>
              </section>
            </aside>
          </div>
        )}
      </main>
    </div>
  );
};

export const DcmWeeklyBriefPage: React.FC = () => {
  const { dcmWeeklyBriefs, dcmPublications } = useCMS();
  return (
    <DcmWeeklyBriefPageView
      weeklyBriefs={dcmWeeklyBriefs}
      allPublications={dcmPublications}
    />
  );
};

export default DcmWeeklyBriefPage;
