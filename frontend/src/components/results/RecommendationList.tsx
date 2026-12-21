"use client";

import Link from "next/link";
import { motion } from "motion/react";
import { Ban, Bookmark, ChevronRight, GitCompareArrows, Play, SearchX } from "lucide-react";
import { BadgeConfidence, BadgeFit, Button, cx } from "@/components/blueprint/primitives";
import { gapCss } from "@/components/map/layers";
import { requiredCustomers } from "@/lib/breakEven";
import { computeCalibration, hasFieldChanges, mergeBreakEvenInputs, spotStorageKey } from "@/lib/calibration";
import { currentCity } from "@/lib/city";
import { formatDecimal, formatIdr, formatInt, formatSigned } from "@/lib/format";
import { localizeGapLabel, localizePattern } from "@/lib/i18n";
import { localizeAvoidNote, localizeEmptyText, localizeRankingNote } from "@/lib/i18nData";
import { effectiveBasis, rankedGap } from "@/lib/ranking";
import { useI18n } from "@/lib/useI18n";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { RankingBasis, RecommendationItem, SaturatedItem } from "@/types/citylyst";

const EASE = [0.22, 1, 0.36, 1] as const;

function RecommendationCard({
  item,
  index,
  pointMode,
  desertMode,
  basis,
}: {
  item: RecommendationItem;
  index: number;
  pointMode: boolean;
  desertMode: boolean;
  basis: RankingBasis | undefined;
}) {
  const selected = useWorkspaceStore((s) => s.selected?.id === item.id);
  const selectRecommendation = useWorkspaceStore((s) => s.selectRecommendation);
  const setHoveredRec = useWorkspaceStore((s) => s.setHoveredRec);
  const toggleShortlist = useWorkspaceStore((s) => s.toggleShortlist);
  const spotKey = spotStorageKey(currentCity(), item.id);
  const isSaved = useWorkspaceStore((s) => s.shortlist.some((e) => e.spotKey === spotKey));
  const findings = useWorkspaceStore((s) => s.fieldFindings[spotKey]);
  const overrides = useWorkspaceStore((s) => s.breakEvenOverrides[spotKey]);
  const { locale, t, bi, bizName } = useI18n();
  const lead = item.rank === 1;
  const shownBasis = effectiveBasis(item, basis);
  const gap = rankedGap(item, shownBasis);
  const verified = hasFieldChanges(findings);
  const cal = verified && findings ? computeCalibration(item, findings, overrides, basis, locale) : null;
  const displayName = bizName(item.business_id, item.business_name);
  const patternCopy = localizePattern(item.competition_pattern, locale);
  const activeGap = cal ? cal.adjusted_ranked_gap : gap;
  const existingCount = cal ? cal.adjusted_existing : item.scores.existing_count;
  const expected = item.scores.expected_count;
  const typical = expected >= 3 ? formatInt(Math.round(expected)) : formatDecimal(expected);
  const breakEven = mergeBreakEvenInputs(item.break_even_defaults, overrides, findings?.actual_monthly_rent_idr);
  const perDay = Math.ceil(requiredCustomers(breakEven).perDay);
  const capital = formatIdr(breakEven.initial_capital_idr);
  const months = breakEven.payback_months;

  return (
    <motion.li
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.26, ease: EASE, delay: index * 0.05 }}
      className="relative"
    >
      <button
        type="button"
        onClick={() => selectRecommendation(item)}
        onMouseEnter={() => setHoveredRec(item.id)}
        onMouseLeave={() => setHoveredRec(null)}
        onFocus={() => setHoveredRec(item.id)}
        onBlur={() => setHoveredRec(null)}
        aria-pressed={selected}
        className={cx(
          "group relative block w-full border px-3 py-2.5 text-left transition-colors duration-200 ease-bp",
          selected ? "border-strong ring-1 ring-strong/20" : "border-hairline hover:border-strong",
          lead ? "bg-signal-soft/75" : "bg-surface",
        )}
      >
        {/* Title row */}
        <span className="flex items-start gap-2.5">
          <span
            className={cx(
              "mt-0.5 flex size-5 shrink-0 items-center justify-center border border-strong font-mono text-[11px] font-semibold",
              selected ? "bg-signal text-ink" : "bg-surface text-ink",
            )}
          >
            {item.rank}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[14px] font-semibold leading-tight text-ink">
              {displayName}
            </span>
            <span className="mt-0.5 block truncate text-[12.5px] text-ink-2">
              {pointMode ? patternCopy.short : item.area_name}
              {!pointMode && item.kecamatan && item.kecamatan !== item.area_name && (
                <span className="text-ink-3"> · Kec. {item.kecamatan}</span>
              )}
            </span>
          </span>
          <ChevronRight
            aria-hidden
            size={15}
            strokeWidth={1.75}
            className={cx(
              "mt-0.5 shrink-0 transition-transform duration-150 ease-bp",
              selected ? "translate-x-0.5 text-ink" : "text-ink-3 group-hover:translate-x-0.5 group-hover:text-ink",
            )}
          />
        </span>

        {/* The reason and the target, in words */}
        <span className="mt-2 block pl-[30px] text-[13px] font-medium leading-snug text-ink">
          {existingCount === 0
            ? bi(
                `None on the map here; similar areas have about ${typical}.`,
                `Belum ada yang tercatat di sini; area mirip punya sekitar ${typical}.`,
              )
            : existingCount < expected
              ? bi(
                  `Only ${formatInt(existingCount)} here; similar areas have about ${typical}.`,
                  `Baru ada ${formatInt(existingCount)} di sini; area mirip punya sekitar ${typical}.`,
                )
              : bi(
                  `${formatInt(existingCount)} here; similar areas have about ${typical}.`,
                  `Ada ${formatInt(existingCount)} di sini; area mirip punya sekitar ${typical}.`,
                )}
        </span>
        <span className="mt-1 block pl-[30px] text-[12px] leading-snug text-ink-2">
          {bi(
            `Needs about ${formatInt(perDay)} customers a day to win back ${capital} in ${months} months.`,
            `Butuh sekitar ${formatInt(perDay)} pelanggan per hari supaya modal ${capital} balik dalam ${months} bulan.`,
          )}
        </span>

        {/* The scores behind it, kept small: the details panel explains each one */}
        <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-[30px] pr-7 font-mono text-[11px] text-ink-3">
          <span>
            {t("results.demand")} <span className="text-ink-2">{item.scores.feasibility}/100</span>
          </span>
          <span
            className="inline-flex items-center gap-1"
            title={bi(
              "Estimated extra shops this neighborhood could support compared with similar areas",
              "Perkiraan tambahan usaha yang masih bisa ditampung dibanding area mirip",
            )}
          >
            <span
              aria-hidden
              className="size-2 shrink-0 border border-strong/25"
              style={{ background: gapCss(activeGap) }}
            />
            {cal ? t("results.fieldGap") : localizeGapLabel(shownBasis, locale)}{" "}
            <span className="text-ink-2">{formatSigned(activeGap)}</span>
          </span>
          {item.scores.opportunity && (
            <span>
              {bi("index", "indeks")} <span className="text-ink-2">{Math.round(item.scores.opportunity.score)}</span>
            </span>
          )}
        </span>

        {/* Badges */}
        <span className="mt-2 flex flex-wrap items-center gap-1.5 pl-[30px] pr-7">
          {desertMode && (
            <span className="mono-label rounded-[2px] border border-blueprint/40 bg-blueprint/10 px-1.5 py-0.5 text-[9.5px] font-semibold text-blueprint">
              {t("results.zeroMapped", { pop: formatInt(item.break_even_defaults.catchment_population) })}
            </span>
          )}
          {(item.user_fit.level !== "good_fit" || item.user_fit.basis === "profile") && (
            <BadgeFit level={item.user_fit.level} basis={item.user_fit.basis} compact locale={locale} />
          )}
          <BadgeConfidence level={item.confidence.level} compact locale={locale} />
          {cal && (
            <span
              className={cx(
                "mono-label rounded-[2px] px-1.5 py-0.5 text-[9.5px] font-semibold",
                cal.verdict === "go"
                  ? "bg-fit text-surface"
                  : cal.verdict === "reconsider"
                    ? "bg-avoid text-surface"
                    : "bg-warn text-surface",
              )}
            >
              {bi("Survey:", "Survei:")}{" "}
              {cal.verdict === "reconsider"
                ? bi("Hold", "Tahan")
                : cal.verdict === "go"
                  ? bi("Go", "Lanjut")
                  : bi("Caution", "Hati-hati")}
            </span>
          )}
        </span>
      </button>

      <button
        type="button"
        onClick={() => toggleShortlist(item)}
        aria-pressed={isSaved}
        aria-label={
          isSaved
            ? bi(`Remove ${displayName} in ${item.area_name} from saved list`, `Hapus ${displayName} di ${item.area_name} dari daftar tersimpan`)
            : bi(`Save ${displayName} in ${item.area_name}`, `Simpan ${displayName} di ${item.area_name}`)
        }
        title={isSaved ? bi("Saved", "Tersimpan") : bi("Save spot", "Simpan lokasi")}
        className={cx(
          "absolute bottom-2.5 right-2.5 flex size-6 items-center justify-center rounded-bp border transition-colors",
          isSaved
            ? "border-strong bg-signal text-ink"
            : "border-hairline bg-surface/90 text-ink-3 hover:border-strong hover:text-ink",
        )}
      >
        <Bookmark aria-hidden size={11} strokeWidth={2} fill={isSaved ? "currentColor" : "none"} />
      </button>
    </motion.li>
  );
}

function AvoidRow({ item }: { item: SaturatedItem }) {
  const selectCell = useWorkspaceStore((s) => s.selectCell);
  const { locale, bizName } = useI18n();
  return (
    <li>
      <button
        type="button"
        onClick={() => void selectCell(item.h3_index, item.business_id)}
        className="block w-full border-l-2 border-avoid bg-surface py-1.5 pl-2.5 pr-1 text-left hover:bg-subtle"
      >
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-ink">
            {bizName(item.business_id, item.business_name)}{" "}
            <span className="font-normal text-ink-2">· {item.area_name}</span>
          </span>
          <span className="shrink-0 font-mono text-[13px] font-semibold text-ink">{formatSigned(item.gap)}</span>
        </span>
        <span className="block text-[12px] leading-snug text-ink-2">{localizeAvoidNote(item.note, locale)}</span>
      </button>
    </li>
  );
}

function Skeleton() {
  return (
    <ul aria-hidden className="space-y-2">
      {[0, 1, 2].map((i) => (
        <li
          key={i}
          className="bp-pulse h-[108px] border border-hairline bg-subtle"
          style={{ animationDelay: `${i * 140}ms` }}
        />
      ))}
    </ul>
  );
}

/**
 * Top 5 business × area combinations, plus the separate "avoid" list.
 * Hovering a card lights its hexagon; clicking opens the 4-tab location inspector.
 */
export function RecommendationList() {
  const result = useWorkspaceStore((s) => s.result);
  const runStatus = useWorkspaceStore((s) => s.runStatus);
  const mode = useWorkspaceStore((s) => s.mode);
  const openCompare = useWorkspaceStore((s) => s.openCompare);
  const applyMrAPreset = useWorkspaceStore((s) => s.applyMrAPreset);
  const setBudget = useWorkspaceStore((s) => s.setBudget);
  const run = useWorkspaceStore((s) => s.run);
  const { locale, t, bi } = useI18n();

  // Nothing to show before the first run, or when a run failed before producing a result.
  if (!result && runStatus !== "running") return null;

  const pointMode = mode === "inspect_point";
  const desertMode = mode === "service_desert";
  const basis = result?.ranking?.basis;
  const heading =
    mode === "recommend"
      ? t("results.topLeads")
      : pointMode
        ? bi(
            `Best fits at ${result?.inspected_point?.area_name ?? "this spot"}`,
            `Paling cocok di ${result?.inspected_point?.area_name ?? "titik ini"}`,
          )
        : desertMode
          ? bi("Underserved areas · 0 rivals", "Area minim pesaing · 0 tercatat")
          : bi("Best areas for this business", "Area terbaik untuk usaha ini");

  return (
    <section aria-label={bi("Results", "Hasil")} className="px-3.5 py-3">
      <div className="mb-2 flex items-center gap-2">
        <h2 className="mono-label text-ink">{heading}</h2>
        <span aria-hidden className="h-px flex-1 bg-hairline" />
        {result && result.recommendations.length >= 2 && (
          <button
            type="button"
            onClick={() => openCompare(result.recommendations[0], result.recommendations[1])}
            className="inline-flex h-6 shrink-0 items-center gap-1 rounded-bp border border-hairline bg-surface px-1.5 text-[11px] font-medium text-blueprint transition-colors duration-200 ease-bp hover:border-blueprint"
          >
            <GitCompareArrows aria-hidden size={11} strokeWidth={1.75} />
            {t("results.compareTop")}
          </button>
        )}
      </div>
      {result && result.recommendations.length > 0 && (
        <div className="-mt-1 mb-2.5">
          <p className="text-[12px] leading-snug text-ink-3">
            {bi(
              "Pick any card to check daily customer targets, permits, and risks.",
              "Pilih salah satu kartu untuk melihat hitungan modal, izin, dan risiko.",
            )}
          </p>
          {basis && basis !== "mean" && result.ranking?.note && (
            <p className="mt-0.5 text-[11.5px] leading-snug text-ink-3">
              {localizeRankingNote(result.ranking.note, basis, locale)}
            </p>
          )}
        </div>
      )}

      {runStatus === "running" && !result && <Skeleton />}

      {result?.empty && (
        <div className="border border-hairline bg-canvas p-3">
          <p className="flex items-start gap-1.5 text-[13.5px] font-medium text-ink">
            <SearchX aria-hidden size={16} strokeWidth={1.5} className="mt-px shrink-0 text-ink-3" />
            {result.empty.code === "mock_gate"
              ? bi("Offline demo mode — live data required", "Mode demo offline — butuh data live")
              : bi("No strong openings found with these filters", "Belum ada peluang kuat untuk filter ini")}
          </p>
          <p className="mt-1 text-[13px] leading-snug text-ink-2">
            {result.empty.code === "mock_gate" ? result.empty.reason : localizeEmptyText(result.empty.reason, locale)}
          </p>
          <ul className="mt-2 space-y-1">
            {result.empty.suggestions.map((suggestion) => (
              <li key={suggestion} className="flex gap-1.5 text-[12.5px] leading-snug text-ink-2">
                <span aria-hidden className="mt-[7px] size-1 shrink-0 bg-signal" />
                {result.empty?.code === "mock_gate" ? suggestion : localizeEmptyText(suggestion, locale)}
              </li>
            ))}
          </ul>
          {result.empty.retry_budget_idr !== undefined && (
            <div className="mt-3">
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  setBudget(result.empty?.retry_budget_idr ?? 0);
                  void run();
                }}
              >
                <Play aria-hidden size={12} strokeWidth={2} />
                {bi(
                  `Try with ${formatIdr(result.empty.retry_budget_idr)}`,
                  `Coba dengan modal ${formatIdr(result.empty.retry_budget_idr)}`,
                )}
              </Button>
            </div>
          )}
          {result.empty.code === "mock_gate" && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  applyMrAPreset();
                  void run();
                }}
              >
                <Play aria-hidden size={12} strokeWidth={2} />
                {bi("Try Mr. A's example", "Coba contoh Mr A")}
              </Button>
              <Link
                href="/methodology#data"
                className="inline-flex h-7 items-center rounded-bp border border-hairline bg-surface px-2.5 text-[12px] font-medium text-ink hover:border-strong"
              >
                {bi("Switch to live mode", "Pindah ke mode live")}
              </Link>
            </div>
          )}
        </div>
      )}

      {result && result.recommendations.length > 0 && (
        <ol className="space-y-2">
          {result.recommendations.map((item, index) => (
            <RecommendationCard
              key={item.id}
              item={item}
              index={index}
              pointMode={pointMode}
              desertMode={desertMode}
              basis={basis}
            />
          ))}
        </ol>
      )}

      {result && result.avoid.length > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 flex items-center gap-2">
            <Ban aria-hidden size={13} strokeWidth={1.5} className="text-avoid" />
            <h2 className="mono-label text-ink">{t("results.avoidHeader")}</h2>
            <span aria-hidden className="h-px flex-1 bg-hairline" />
          </div>
          <ul className="space-y-1">
            {result.avoid.map((item) => (
              <AvoidRow key={item.id} item={item} />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
