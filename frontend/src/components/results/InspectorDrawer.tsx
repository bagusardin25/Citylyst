"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, ClipboardCheck, FileText, GitCompareArrows, Network, X } from "lucide-react";
import {
  BadgeConfidence,
  BadgeFit,
  Button,
  FixtureBadge,
  HumanUnderline,
  MonoLabel,
  SectionHeading,
  cx,
} from "@/components/blueprint/primitives";
import { DualScoreMeters } from "@/components/charts/DualScoreMeters";
import { PeerComparisonChart } from "@/components/charts/PeerComparisonChart";
import { IS_FIXTURE } from "@/lib/api/client";
import { computeCalibration, hasFieldChanges, spotStorageKey } from "@/lib/calibration";
import { cityMeta, currentCity } from "@/lib/city";
import { prepareBlueprintUrl } from "@/lib/exportBlueprint";
import { formatDecimal, formatDistance, formatSigned } from "@/lib/format";
import { GAP_LABEL, effectiveBasis, rankedGap } from "@/lib/ranking";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { RecommendationItem } from "@/types/citylyst";
import { BreakEvenCalc } from "./BreakEvenCalc";
import { FieldCalibrationPanel } from "./FieldCalibrationPanel";
import { PermitCard } from "./PermitCard";
import { ShareSpotButton } from "./ShareSpotButton";

const PATTERN_COPY = {
  dispersed: {
    label: "Less rivalry is better",
    body: "Nearby competitors split local customers, so fewer rivals here means more room.",
  },
  clustered: {
    label: "Thrives in busy hubs",
    body: "This business benefits from foot traffic around similar shops, so we only rank areas with an active scene.",
  },
} as const;

function hereSentence(existing: number, gap: number): string {
  if (existing === 0) return "None operate here.";
  if (gap <= 0) return `${existing} already operate${existing === 1 ? "s" : ""} here.`;
  return existing === 1 ? "Only 1 operates here." : `Only ${existing} operate here.`;
}

/**
 * The recommendation dossier: six blocks, every number rendered straight from
 * the structured `RecommendationItem` — never parsed out of model prose.
 */
export function InspectorDrawer({ item }: { item: RecommendationItem }) {
  const router = useRouter();
  const selectRecommendation = useWorkspaceStore((s) => s.selectRecommendation);
  const inspectorTab = useWorkspaceStore((s) => s.inspectorTab);
  const setInspectorTab = useWorkspaceStore((s) => s.setInspectorTab);
  const showPeers = useWorkspaceStore((s) => s.showPeers);
  const setLayer = useWorkspaceStore((s) => s.setLayer);
  const flyTo = useWorkspaceStore((s) => s.flyTo);
  const openCompare = useWorkspaceStore((s) => s.openCompare);
  const toggleShortlist = useWorkspaceStore((s) => s.toggleShortlist);
  const shortlist = useWorkspaceStore((s) => s.shortlist);
  const recommendations = useWorkspaceStore((s) => s.result?.recommendations);
  const runBasis = useWorkspaceStore((s) => s.result?.ranking?.basis);

  const city = currentCity();
  const spotKey = spotStorageKey(city, item.id);
  const findings = useWorkspaceStore((s) => s.fieldFindings[spotKey]);
  const overrides = useWorkspaceStore((s) => s.breakEvenOverrides[spotKey]);
  const serverCal = useWorkspaceStore((s) => s.calibrationResults[spotKey]);

  const isSaved = shortlist.some((e) => e.spotKey === spotKey);
  const calibrated = hasFieldChanges(findings);
  const liveCalibration = useMemo(
    () => (calibrated && findings ? serverCal ?? computeCalibration(item, findings, overrides, runBasis) : null),
    [calibrated, findings, serverCal, item, overrides, runBasis],
  );
  const [exporting, setExporting] = useState(false);

  const spread = item.scores.peer_spread;
  const rankBasis = effectiveBasis(item, runBasis);
  const compareId = useId();
  const articleRef = useRef<HTMLElement>(null);

  const pattern = PATTERN_COPY[item.competition_pattern];
  const others = (recommendations ?? []).filter((r) => r.id !== item.id);
  const noun = item.business_name.replace(/\s*\(.*\)$/, "").toLowerCase();

  function togglePeers() {
    const next = !showPeers;
    setLayer("showPeers", next);
    flyTo(item.centroid, next ? 11.7 : 14.4, next ? 0 : 15);
  }

  async function handleExportBlueprint() {
    setExporting(true);
    try {
      const url = await prepareBlueprintUrl(item);
      router.push(url);
    } finally {
      setExporting(false);
    }
  }

  // Opening a dossier moves focus into it, so keyboard and screen-reader users land on
  // the result instead of having to tab across the whole map to reach it.
  useEffect(() => {
    articleRef.current?.focus({ preventScroll: true });
  }, [item.id]);

  return (
    <article
      ref={articleRef}
      tabIndex={-1}
      aria-label={`Dossier: ${item.business_name} in ${item.area_name}`}
      className="flex h-full flex-col bg-surface outline-offset-[-2px]"
    >
      {/* ------------------------------------------------------- header */}
      <header className="shrink-0 border-b border-hairline px-4 pb-2.5 pt-3">
        <div className="flex items-center gap-1.5">
          <MonoLabel>Location breakdown</MonoLabel>
          {IS_FIXTURE && <FixtureBadge />}
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={() => toggleShortlist(item)}
              aria-pressed={isSaved}
              title={isSaved ? "Remove from shortlist" : "Save to shortlist"}
              className={cx(
                "mono-label inline-flex h-7 items-center gap-1 rounded-bp border px-2 transition-colors",
                isSaved
                  ? "border-strong bg-signal text-ink"
                  : "border-hairline bg-surface text-ink-2 hover:border-strong hover:text-ink",
              )}
            >
              <Bookmark aria-hidden size={11} strokeWidth={2} fill={isSaved ? "currentColor" : "none"} />
              {isSaved ? "Saved" : "Save"}
            </button>
            <ShareSpotButton item={item} />
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleExportBlueprint()}
              title="Export printable Survey & 30-Day Launch Blueprint (PDF)"
              className="mono-label inline-flex h-7 items-center gap-1 rounded-bp border border-hairline bg-surface px-2 text-ink-2 transition-colors hover:border-strong hover:text-ink disabled:opacity-50"
            >
              <FileText aria-hidden size={11} strokeWidth={1.75} />
              PDF
            </button>
            <button
              type="button"
              onClick={() => selectRecommendation(null)}
              aria-label="Close details"
              className="-mr-1.5 flex size-7 items-center justify-center rounded-bp text-ink-2 hover:bg-subtle hover:text-ink"
            >
              <X aria-hidden size={16} strokeWidth={1.5} />
            </button>
          </div>
        </div>
        <div className="mt-1.5 flex items-start gap-2.5">
          {item.rank > 0 && (
            <span className="mt-1 flex size-7 shrink-0 items-center justify-center border border-strong bg-signal font-mono text-[13px] font-semibold text-ink">
              {item.rank}
            </span>
          )}
          <div className="min-w-0">
            <h2 className="text-[20px] font-semibold leading-tight tracking-tight text-ink">{item.business_name}</h2>
            <p className="text-[14px] text-ink-2">{item.area_name}, {cityMeta().label}</p>
          </div>
        </div>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-2.5 gap-y-0.5 font-mono text-[11px]">
          <dt className="text-ink-3">REACH</dt>
          <dd className="text-ink">Within {formatDistance(item.catchment_radius_m)} of this spot</dd>
          <dt className="text-ink-3">STYLE</dt>
          <dd className="font-sans text-[12px] leading-snug text-ink-2">
            <span className="font-medium text-ink">{pattern.label}</span> — {pattern.body}
          </dd>
        </dl>

        {/* Inspector view switcher: Dossier vs. Ground-Truth Field Check */}
        <div role="tablist" aria-label="Spot breakdown views" className="mt-2.5 grid grid-cols-2 gap-1 rounded-bp border border-hairline bg-canvas p-0.5">
          <button
            type="button"
            role="tab"
            aria-selected={inspectorTab === "dossier"}
            onClick={() => setInspectorTab("dossier")}
            className={cx(
              "flex h-8 items-center justify-center gap-1.5 rounded-[2px] text-[12px] font-medium transition-colors",
              inspectorTab === "dossier" ? "bg-ink text-surface" : "text-ink-2 hover:text-ink",
            )}
          >
            Dossier & math
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={inspectorTab === "verify"}
            onClick={() => setInspectorTab("verify")}
            className={cx(
              "flex h-8 items-center justify-center gap-1.5 rounded-[2px] text-[12px] font-medium transition-colors",
              inspectorTab === "verify" ? "bg-ink text-surface" : "text-ink-2 hover:text-ink",
            )}
          >
            <ClipboardCheck aria-hidden size={13} strokeWidth={1.75} />
            Verify spot
            {liveCalibration && (
              <span
                className={cx(
                  "mono-label rounded-[2px] px-1 text-[9px] font-semibold",
                  liveCalibration.verdict === "go"
                    ? "bg-fit text-surface"
                    : liveCalibration.verdict === "reconsider"
                      ? "bg-avoid text-surface"
                      : "bg-warn text-surface",
                )}
              >
                {liveCalibration.verdict === "reconsider" ? "HOLD" : liveCalibration.verdict.toUpperCase()}
              </span>
            )}
          </button>
        </div>
      </header>

      <div className="scroll-thin min-h-0 flex-1 space-y-5 overflow-y-auto px-4 py-4">
        {inspectorTab === "verify" ? (
          <FieldCalibrationPanel item={item} onExportBlueprint={() => void handleExportBlueprint()} />
        ) : (
          <>
        {/* ------------------------------------------------- dual score */}
        <section aria-label="Scores">
          <DualScoreMeters scores={item.scores} />
          <div className="mt-2.5 space-y-2">
            <div>
              <BadgeFit level={item.user_fit.level} basis={item.user_fit.basis} />
              <ul className="mt-1 space-y-0.5">
                {item.user_fit.reasons.map((reason) => (
                  <li key={reason} className="text-[12.5px] leading-snug text-ink-2">
                    {reason}
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <BadgeConfidence level={item.confidence.level} />
              <p className="mt-1 text-[12.5px] leading-snug text-ink-2">{item.confidence.reason}</p>
            </div>
          </div>
        </section>

        {/* ---------------------------------------------------- [1] why */}
        <section aria-label="Why here: similar neighborhoods">
          <SectionHeading index="1" title="Why here · similar neighborhoods" />
          <p className="mt-2 text-[13.5px] leading-snug text-ink">
            This area resembles{" "}
            <span className="font-mono font-medium">{item.comparable_areas.peer_count}</span> other neighborhoods that
            average{" "}
            <span className="font-mono font-medium">{formatDecimal(item.comparable_areas.peer_avg_existing)}</span>{" "}
            {noun} businesses. {hereSentence(item.scores.existing_count, item.scores.gap)}
            {spread && (
              <>
                {" "}
                <span className="font-mono font-medium">{spread.peers_with_more}</span> of the{" "}
                {item.comparable_areas.peer_count} have more than here; the middle half have{" "}
                <span className="font-mono font-medium">
                  {formatDecimal(spread.q25)}–{formatDecimal(spread.q75)}
                </span>
                .
              </>
            )}
          </p>
          <div className="mt-2 border border-hairline bg-surface px-2 pb-1.5 pt-2">
            <PeerComparisonChart
              comparable={item.comparable_areas}
              existing={item.scores.existing_count}
              businessLabel={noun}
              spread={spread}
            />
          </div>
          <p className="mt-1.5 text-[12px] text-ink-2">
            Usually <span className="font-mono text-ink">{formatDecimal(item.scores.expected_count)}</span> in similar
            areas − <span className="font-mono text-ink">{item.scores.existing_count}</span> here ={" "}
            <span className="font-mono font-medium text-ink">{formatSigned(item.scores.gap)}</span> est. room
          </p>
          {spread && rankBasis !== "mean" && (
            <p className="mt-0.5 text-[11.5px] text-ink-2">
              {rankBasis === "conservative" ? "Cautious benchmark (lower quarter)" : "Typical benchmark (median)"}{" "}
              <span className="font-mono text-ink">
                {formatDecimal(rankBasis === "conservative" ? spread.q25 : spread.median)}
              </span>{" "}
              − <span className="font-mono text-ink">{item.scores.existing_count}</span> here ={" "}
              <span className="font-mono font-medium text-ink">{formatSigned(rankedGap(item, rankBasis))}</span>
              <span className="text-ink-3"> · {GAP_LABEL[rankBasis]}, matching your risk comfort</span>
            </p>
          )}

          <p className="mono-label mt-3 text-ink-3" title="Factor weights learned directly from city data">
            What drives demand here
          </p>
          <ul className="mt-1.5 space-y-1.5">
            {item.comparable_areas.top_factors.map((factor) => (
              <li key={factor.factor}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 truncate text-[12.5px] text-ink-2">{factor.factor}</span>
                  <span className="shrink-0 font-mono text-[11.5px] text-ink">{factor.value_label}</span>
                </div>
                <div className="mt-0.5 flex items-center gap-2">
                  <span className="h-1 flex-1 bg-subtle">
                    <span className="block h-full bg-ink" style={{ width: `${factor.weight_pct}%` }} />
                  </span>
                  <span className="w-8 shrink-0 text-right font-mono text-[10.5px] text-ink-3">{factor.weight_pct}%</span>
                </div>
              </li>
            ))}
          </ul>
          <Button
            size="sm"
            variant="secondary"
            aria-pressed={showPeers}
            onClick={togglePeers}
            className={cx("mt-2.5", showPeers && "border-blueprint text-blueprint")}
          >
            <Network aria-hidden size={13} strokeWidth={1.5} />
            {showPeers ? "Hide similar areas" : "See similar areas on map"}
          </Button>
        </section>

        {/* ------------------------------------------- [2] reality check */}
        <section aria-label="Reality check and risks">
          <SectionHeading index="2" title="Reality check & risks" />
          <div className="mt-2 border-l-2 border-signal bg-signal-soft/60 py-2.5 pl-3 pr-2.5">
            <p className="text-[14px] font-semibold text-ink">
              Before you <HumanUnderline>sign anything</HumanUnderline>
            </p>
            <ul className="mt-2 space-y-1.5">
              {item.risks.map((risk) => (
                <li key={risk} className="flex gap-2 text-[12.5px] leading-snug text-ink-2">
                  <span aria-hidden className="mt-[7px] size-1 shrink-0 rounded-full bg-ink" />
                  {risk}
                </li>
              ))}
            </ul>
            <p className="mt-2.5 border-t border-signal/30 pt-2 text-[11.5px] leading-snug text-ink-2">
              Citylyst is a research aid — not financial, investment, or legal advice.
            </p>
            <Button
              size="sm"
              variant="primary"
              onClick={() => setInspectorTab("verify")}
              className="mt-2.5 w-full justify-center"
            >
              <ClipboardCheck aria-hidden size={13} strokeWidth={1.75} />
              {liveCalibration ? "Update field verification & recalibrate" : "Verify this spot on the ground"}
            </Button>
          </div>
        </section>

        {/* ------------------------------------------------- [3] permit */}
        <section aria-label="Permits and zoning">
          <SectionHeading index="3" title="Permits & zoning · Indonesia" />
          <div className="mt-2">
            <PermitCard permit={item.permit} />
          </div>
        </section>

        {/* --------------------------------------------- [4] break-even */}
        <section aria-label="Daily customers needed">
          <SectionHeading index="4" title="Daily customers needed" />
          <div className="mt-2">
            <BreakEvenCalc
              key={item.id}
              defaults={item.break_even_defaults}
              catchmentRadiusM={item.catchment_radius_m}
              spotKey={spotKey}
              businessId={item.business_id}
            />
          </div>
        </section>

        {/* --------------------------------------------- [5] provenance */}
        <section aria-label="Data sources">
          <SectionHeading index="5" title="Data sources & audit info" />
          <ul className="mt-2 divide-y divide-hairline border-y border-hairline">
            {item.citations.map((citation) => (
              <li key={citation.source} className="flex items-baseline gap-2 py-1.5">
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink">
                  {citation.url ? (
                    <a
                      href={citation.url}
                      target="_blank"
                      rel="noreferrer"
                      className="underline decoration-hairline underline-offset-4 hover:decoration-ink"
                    >
                      {citation.source}
                    </a>
                  ) : (
                    citation.source
                  )}
                </span>
                <span className="shrink-0 font-mono text-[10.5px] text-ink-3">{citation.license}</span>
                <span className="w-14 shrink-0 text-right font-mono text-[10.5px] text-ink-2">{citation.as_of}</span>
              </li>
            ))}
          </ul>
          <p className="mt-1.5 font-mono text-[10.5px] text-ink-3">Map cell ID (H3): {item.h3_index}</p>
          {IS_FIXTURE && (
            <p className="mt-1.5 text-[11.5px] leading-snug text-warn-text">
              Sample mode: these are the open sources used in live mode; the numbers shown here are illustrative.
            </p>
          )}

          <div className="mt-3">
            <label htmlFor={compareId} className="mono-label flex items-center gap-1.5 text-ink-3">
              <GitCompareArrows aria-hidden size={13} strokeWidth={1.5} />
              Compare with another spot
            </label>
            <select
              id={compareId}
              value=""
              disabled={others.length === 0}
              onChange={(event) => {
                const other = others.find((r) => r.id === event.target.value);
                if (other) openCompare(item, other);
              }}
              className="mt-1 block h-9 w-full rounded-bp border border-hairline bg-surface px-2 text-[13px] text-ink focus:border-strong disabled:opacity-50"
            >
              <option value="" disabled>
                {others.length === 0 ? "No other results to compare" : "Choose a result…"}
              </option>
              {others.map((other) => (
                <option key={other.id} value={other.id}>
                  #{other.rank} {other.business_name} · {other.area_name}
                </option>
              ))}
            </select>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1.5">
            <Button size="sm" variant="secondary" onClick={() => setInspectorTab("verify")}>
              <ClipboardCheck aria-hidden size={12} strokeWidth={1.75} />
              Field Check
            </Button>
            <Button size="sm" variant="primary" disabled={exporting} onClick={() => void handleExportBlueprint()}>
              <FileText aria-hidden size={12} strokeWidth={1.75} />
              {exporting ? "Preparing…" : "Export Blueprint"}
            </Button>
          </div>
        </section>
          </>
        )}
      </div>
    </article>
  );
}
