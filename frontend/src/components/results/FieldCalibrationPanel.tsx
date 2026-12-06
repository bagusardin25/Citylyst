"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  MessageSquare,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import { Button, SectionHeading, cx } from "@/components/blueprint/primitives";
import { IS_FIXTURE, api } from "@/lib/api/client";
import {
  EMPTY_FIELD_FINDINGS,
  computeCalibration,
  hasFieldChanges,
  spotStorageKey,
} from "@/lib/calibration";
import { currentCity } from "@/lib/city";
import { formatDistance, formatIdr, formatInt, formatSigned } from "@/lib/format";
import { useI18n } from "@/lib/useI18n";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { CalibrationVerdict, RecommendationItem, ZoningCheck } from "@/types/citylyst";

const VERDICT_STYLE: Record<
  CalibrationVerdict,
  { border: string; bg: string; badge: string; label: string; Icon: typeof CheckCircle2 }
> = {
  go: {
    border: "border-fit",
    bg: "bg-fit/10",
    badge: "bg-fit text-surface",
    label: "GO",
    Icon: CheckCircle2,
  },
  caution: {
    border: "border-warn",
    bg: "bg-warn/10",
    badge: "bg-warn text-surface",
    label: "CAUTION",
    Icon: AlertTriangle,
  },
  reconsider: {
    border: "border-avoid",
    bg: "bg-avoid/10",
    badge: "bg-avoid text-surface",
    label: "RECONSIDER",
    Icon: XCircle,
  },
};

const CATEGORY_LABEL: Record<string, string> = {
  competitors: "RIVALS",
  demand: "DEMAND",
  rent: "RENT",
  permit: "PERMIT",
};

const ZONING_OPTIONS: { value: ZoningCheck; label: string }[] = [
  { value: "unchecked", label: "Unchecked" },
  { value: "allowed", label: "Allowed" },
  { value: "restricted", label: "Restricted" },
];

/**
 * Ground-Truth Calibration studio ("Cek Lapangan -> Hitung Ulang"):
 * Turns open-data limitations into an interactive human-in-the-loop verification workflow.
 */
export function FieldCalibrationPanel({
  item,
  onExportBlueprint,
}: {
  item: RecommendationItem;
  onExportBlueprint: () => void;
}) {
  const city = currentCity();
  const spotKey = spotStorageKey(city, item.id);
  const budgetIdr = useWorkspaceStore((s) => s.budgetIdr);
  const profile = useWorkspaceStore((s) => s.profile);
  const home = useWorkspaceStore((s) => s.home);
  const runBasis = useWorkspaceStore((s) => s.result?.ranking?.basis);

  const fieldContext = useWorkspaceStore((s) => s.fieldContexts[spotKey]);
  const setFieldContext = useWorkspaceStore((s) => s.setFieldContext);
  const storedFindings = useWorkspaceStore((s) => s.fieldFindings[spotKey]);
  const updateFieldFindings = useWorkspaceStore((s) => s.updateFieldFindings);
  const resetFieldFindings = useWorkspaceStore((s) => s.resetFieldFindings);
  const overrides = useWorkspaceStore((s) => s.breakEvenOverrides[spotKey]);
  const serverCalibration = useWorkspaceStore((s) => s.calibrationResults[spotKey]);
  const setCalibrationResult = useWorkspaceStore((s) => s.setCalibrationResult);
  const sendDiscussion = useWorkspaceStore((s) => s.sendDiscussion);

  const findings = storedFindings ?? EMPTY_FIELD_FINDINGS;
  const { locale, bi } = useI18n();
  const [loadingContext, setLoadingContext] = useState(!fieldContext);
  const [verifyingAi, setVerifyingAi] = useState(false);

  // Load spot-specific competitors, nearby anchors, and checklist once per spot.
  useEffect(() => {
    if (fieldContext) {
      setLoadingContext(false);
      return;
    }
    const ctrl = new AbortController();
    setLoadingContext(true);
    api
      .fieldContext(
        {
          h3_index: item.h3_index,
          business_id: item.business_id,
          budget_idr: budgetIdr,
          profile,
          home: home ?? undefined,
        },
        ctrl.signal,
      )
      .then((ctx) => {
        if (ctx && !ctrl.signal.aborted) setFieldContext(spotKey, ctx);
      })
      .catch(() => {
        // Non-blocking: calibration form still works with recommendation defaults.
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoadingContext(false);
      });
    return () => ctrl.abort();
  }, [fieldContext, item.h3_index, item.business_id, budgetIdr, profile, home, spotKey, setFieldContext]);

  const localCal = useMemo(
    () => computeCalibration(item, findings, overrides, runBasis),
    [item, findings, overrides, runBasis],
  );
  const cal = serverCalibration ?? localCal;
  const style = VERDICT_STYLE[cal.verdict];
  const VerdictIcon = style.Icon;
  const modified = hasFieldChanges(storedFindings);
  const effectiveRent = findings.actual_monthly_rent_idr ?? overrides?.monthly_rent_idr ?? item.break_even_defaults.monthly_rent_idr;
  const checkedCount = findings.checked_items.length;
  const totalChecklist = fieldContext?.checklist.length ?? 0;

  function toggleChecklist(id: string) {
    const exists = findings.checked_items.includes(id);
    updateFieldFindings(spotKey, {
      checked_items: exists
        ? findings.checked_items.filter((x) => x !== id)
        : [...findings.checked_items, id],
    });
  }

  function toggleClosedCompetitor(poiId: string) {
    const exists = findings.closed_competitor_ids.includes(poiId);
    updateFieldFindings(spotKey, {
      closed_competitor_ids: exists
        ? findings.closed_competitor_ids.filter((x) => x !== poiId)
        : [...findings.closed_competitor_ids, poiId],
    });
  }

  async function requestVerifiedSummary() {
    setVerifyingAi(true);
    try {
      const res = await api.calibrate({
        h3_index: item.h3_index,
        business_id: item.business_id,
        budget_idr: budgetIdr,
        profile,
        home: home ?? undefined,
        findings,
        break_even_overrides: overrides,
        language: locale,
      });
      if (res) setCalibrationResult(spotKey, res);
    } finally {
      setVerifyingAi(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* ------------------------------------------------- Verdict & Recalculation */}
      <section aria-label={bi("Calibrated verdict", "Hasil kalibrasi lapangan")}>
        <div className={cx("border p-3", style.border, style.bg)}>
          <div className="flex items-center justify-between gap-2">
            <span className={cx("mono-label inline-flex items-center gap-1 px-1.5 py-0.5 font-semibold", style.badge)}>
              <VerdictIcon aria-hidden size={11} strokeWidth={2} />
              {locale === "id"
                ? cal.verdict === "go"
                  ? "LANJUT"
                  : cal.verdict === "reconsider"
                    ? "PERTIMBANGKAN ULANG"
                    : "HATI-HATI"
                : style.label}
            </span>
            <span
              className="mono-label inline-flex items-center gap-1 text-fit"
              title={bi("Recomputed deterministically from your field inputs", "Dihitung ulang secara deterministik dari temuan lapanganmu")}
            >
              <ShieldCheck aria-hidden size={12} strokeWidth={2} />
              {cal.synthesis.origin === "llm" ? bi("AI verified", "Terverifikasi AI") : bi("Direct from math", "Hitungan langsung")}
            </span>
          </div>
          <p className="mt-1.5 text-[13.5px] font-semibold leading-snug text-ink">{cal.verdict_label}</p>

          {/* Before vs After strip */}
          <div className="mt-2.5 grid grid-cols-3 gap-1.5 border-y border-strong/15 py-2">
            <div>
              <p className="mono-label text-[9.5px] text-ink-3">Active rivals</p>
              <p className="mt-0.5 font-mono text-[14px] font-semibold text-ink">
                <span className="text-ink-3 line-through">{cal.raw_existing}</span> → {cal.adjusted_existing}
              </p>
            </div>
            <div>
              <p className="mono-label text-[9.5px] text-ink-3">Calibrated gap</p>
              <p
                className={cx(
                  "mt-0.5 font-mono text-[14px] font-semibold",
                  cal.adjusted_ranked_gap <= 0 ? "text-avoid" : cal.adjusted_ranked_gap < 0.75 ? "text-warn-text" : "text-fit",
                )}
              >
                {formatSigned(cal.adjusted_ranked_gap)}
              </p>
              <p className="font-mono text-[10px] text-ink-3">was {formatSigned(cal.raw_ranked_gap)}</p>
            </div>
            <div>
              <p className="mono-label text-[9.5px] text-ink-3">Break-even</p>
              <p className="mt-0.5 font-mono text-[14px] font-semibold text-ink">
                {cal.adjusted_customers_per_day}/day
              </p>
              <p className="font-mono text-[10px] text-ink-3">was {cal.raw_customers_per_day}/day</p>
            </div>
          </div>

          <ul className="mt-2 space-y-1">
            {cal.reasons.map((reason) => (
              <li key={reason} className="flex gap-1.5 text-[12px] leading-snug text-ink-2">
                <span aria-hidden className="mt-[6px] size-1 shrink-0 rounded-full bg-ink" />
                <span>{reason}</span>
              </li>
            ))}
          </ul>

          <div className="mt-2.5 border-t border-strong/15 pt-2">
            <p className="text-[12px] leading-relaxed text-ink">{cal.synthesis.text}</p>
            {!IS_FIXTURE && (
              <button
                type="button"
                disabled={verifyingAi}
                onClick={() => void requestVerifiedSummary()}
                className="mt-1.5 inline-flex items-center gap-1 text-[11.5px] font-medium text-blueprint hover:underline disabled:opacity-50"
              >
                <Sparkles aria-hidden size={12} strokeWidth={1.75} />
                {verifyingAi ? "Verifying with advisor…" : "Refresh verified AI summary"}
              </button>
            )}
          </div>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-1.5">
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              void sendDiscussion(
                "Re-evaluate this spot using my current field findings and rent assumption.",
              )
            }
          >
            <MessageSquare aria-hidden size={12} strokeWidth={1.75} />
            Discuss findings
          </Button>
          <Button size="sm" variant="primary" onClick={onExportBlueprint}>
            <FileText aria-hidden size={12} strokeWidth={1.75} />
            Export Blueprint
          </Button>
        </div>
      </section>

      {/* ------------------------------------------------- [1] Enter Field Findings */}
      <section aria-label="Enter field findings">
        <div className="flex items-center justify-between gap-2">
          <SectionHeading index="1" title="Enter field findings" />
          {modified && (
            <button
              type="button"
              onClick={() => resetFieldFindings(spotKey)}
              className="inline-flex items-center gap-1 text-[11.5px] text-ink-3 hover:text-ink"
            >
              <RotateCcw aria-hidden size={11} />
              Reset
            </button>
          )}
        </div>
        <p className="mt-1.5 text-[12px] leading-snug text-ink-2">
          Open maps miss home-based MSMEs and actual kiosk rents. Enter what you saw on the street to recompute the
          opportunity immediately.
        </p>

        <div className="mt-3 space-y-3 border border-hairline bg-canvas p-3">
          {/* Unmapped rivals stepper */}
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[12.5px] font-medium text-ink">Unmapped / home-based rivals found</p>
              <p className="text-[11px] text-ink-3">Shops operating within {formatDistance(item.catchment_radius_m)} not on the map</p>
            </div>
            <div className="flex shrink-0 items-center border border-strong bg-surface">
              <button
                type="button"
                aria-label="Decrease unmapped rivals"
                disabled={findings.extra_unmapped_competitors <= 0}
                onClick={() =>
                  updateFieldFindings(spotKey, {
                    extra_unmapped_competitors: Math.max(0, findings.extra_unmapped_competitors - 1),
                  })
                }
                className="flex size-8 items-center justify-center text-ink hover:bg-subtle disabled:opacity-35"
              >
                <Minus aria-hidden size={13} />
              </button>
              <span className="w-10 text-center font-mono text-[13.5px] font-semibold text-ink">
                +{findings.extra_unmapped_competitors}
              </span>
              <button
                type="button"
                aria-label="Increase unmapped rivals"
                onClick={() =>
                  updateFieldFindings(spotKey, {
                    extra_unmapped_competitors: Math.min(30, findings.extra_unmapped_competitors + 1),
                  })
                }
                className="flex size-8 items-center justify-center text-ink hover:bg-subtle"
              >
                <Plus aria-hidden size={13} />
              </button>
            </div>
          </div>

          {/* Actual surveyed monthly rent */}
          <div className="border-t border-hairline pt-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <label htmlFor={`field-rent-${spotKey}`} className="text-[12.5px] font-medium text-ink">
                Actual monthly rent quoted
              </label>
              <span className="font-mono text-[12.5px] font-semibold text-ink">
                {formatIdr(effectiveRent)}
                {findings.actual_monthly_rent_idr !== null && (
                  <span className="ml-1.5 rounded-[2px] bg-fit/15 px-1 py-0.5 text-[9.5px] uppercase text-fit">
                    field
                  </span>
                )}
              </span>
            </div>
            <input
              id={`field-rent-${spotKey}`}
              type="range"
              min={0}
              max={15_000_000}
              step={250_000}
              value={Math.min(15_000_000, Math.max(0, effectiveRent))}
              onChange={(e) => updateFieldFindings(spotKey, { actual_monthly_rent_idr: Number(e.target.value) })}
              className="bp-range mt-1"
              style={{
                ["--fill" as string]: `${(Math.min(15_000_000, Math.max(0, effectiveRent)) / 15_000_000) * 100}%`,
              }}
            />
            <div className="flex items-center justify-between font-mono text-[10px] text-ink-3">
              <span>IDR 0 (own space)</span>
              <span>Model default: {formatIdr(item.break_even_defaults.monthly_rent_idr)}</span>
              <span>IDR 15M</span>
            </div>
          </div>

          {/* Zoning check */}
          <div className="border-t border-hairline pt-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[12.5px] font-medium text-ink">GISTARU zoning (RDTR) result</p>
              <a
                href={item.permit.gistaru_url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 text-[11.5px] font-medium text-blueprint hover:underline"
              >
                Open GISTARU
                <ArrowUpRight aria-hidden size={11} />
              </a>
            </div>
            <div role="group" aria-label="GISTARU zoning check" className="mt-1.5 grid grid-cols-3 gap-1">
              {ZONING_OPTIONS.map((opt) => {
                const active = findings.zoning_check === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => updateFieldFindings(spotKey, { zoning_check: opt.value })}
                    className={cx(
                      "h-8 rounded-bp border text-[12px] font-medium transition-colors",
                      active
                        ? opt.value === "allowed"
                          ? "border-fit bg-fit text-surface"
                          : opt.value === "restricted"
                            ? "border-avoid bg-avoid text-surface"
                            : "border-strong bg-ink text-surface"
                        : "border-hairline bg-surface text-ink-2 hover:border-strong hover:text-ink",
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Field notes */}
          <div className="border-t border-hairline pt-2.5">
            <label htmlFor={`field-notes-${spotKey}`} className="text-[12.5px] font-medium text-ink">
              Street notes <span className="font-normal text-ink-3">(included in exported Blueprint)</span>
            </label>
            <textarea
              id={`field-notes-${spotKey}`}
              rows={2}
              value={findings.notes}
              onChange={(e) => updateFieldFindings(spotKey, { notes: e.target.value })}
              placeholder="e.g., Corner kiosk fits 5 motorbikes, busy 4–9 PM, water drainage available."
              className="mt-1 w-full rounded-bp border border-hairline bg-surface px-2.5 py-1.5 text-[12.5px] text-ink outline-none placeholder:text-ink-3 focus:border-strong"
            />
          </div>
        </div>
      </section>

      {/* ------------------------------------------------- [2] Mapped Competitors Verification */}
      <section aria-label="Verify mapped competitors">
        <SectionHeading index="2" title="Verify mapped competitors" />
        {loadingContext ? (
          <p className="mono-label bp-pulse mt-2 text-ink-3">Loading nearby mapped competitors…</p>
        ) : fieldContext && fieldContext.nearest_competitors.length > 0 ? (
          <>
            <p className="mt-1.5 text-[12px] text-ink-2">
              Tap any mapped rival that has permanently closed on the ground to remove it from the count.
            </p>
            <ul className="mt-2 divide-y divide-hairline border border-hairline bg-surface">
              {fieldContext.nearest_competitors.map((comp) => {
                const isClosed = findings.closed_competitor_ids.includes(comp.poi_id);
                return (
                  <li key={comp.poi_id} className="flex items-center gap-2 px-2.5 py-2">
                    <div className="min-w-0 flex-1">
                      <p className={cx("truncate text-[12.5px] font-medium", isClosed ? "text-ink-3 line-through" : "text-ink")}>
                        {comp.name}
                      </p>
                      <p className="font-mono text-[10.5px] text-ink-3">
                        ~{formatInt(comp.distance_m)} m · {comp.sources}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleClosedCompetitor(comp.poi_id)}
                      className={cx(
                        "mono-label h-7 shrink-0 rounded-bp border px-2 transition-colors",
                        isClosed
                          ? "border-avoid/60 bg-avoid/10 text-avoid"
                          : "border-hairline bg-canvas text-ink-2 hover:border-strong hover:text-ink",
                      )}
                    >
                      {isClosed ? "Closed (−1)" : "Still open"}
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p className="mt-2 text-[12px] leading-snug text-ink-2">
            No competitors are mapped within {formatDistance(item.catchment_radius_m)}. Walk side streets carefully —
            open datasets frequently miss informal MSMEs.
          </p>
        )}
      </section>

      {/* ------------------------------------------------- [3] Tailored Survey Checklist */}
      <section aria-label="Field survey checklist">
        <div className="flex items-center justify-between gap-2">
          <SectionHeading index="3" title="Spot survey checklist" />
          {totalChecklist > 0 && (
            <span className="mono-label inline-flex items-center gap-1 text-ink-3">
              <ClipboardCheck aria-hidden size={12} />
              {checkedCount}/{totalChecklist}
            </span>
          )}
        </div>
        {loadingContext ? (
          <p className="mono-label bp-pulse mt-2 text-ink-3">Building tailored checklist…</p>
        ) : fieldContext && fieldContext.checklist.length > 0 ? (
          <ul className="mt-2 space-y-1.5">
            {fieldContext.checklist.map((task) => {
              const done = findings.checked_items.includes(task.id);
              return (
                <li key={task.id} className="border border-hairline bg-surface p-2.5">
                  <div className="flex items-start gap-2">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={done}
                      onClick={() => toggleChecklist(task.id)}
                      className={cx(
                        "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-[2px] border transition-colors",
                        done ? "border-fit bg-fit text-surface" : "border-strong bg-surface text-transparent",
                      )}
                    >
                      <Check aria-hidden size={11} strokeWidth={2.5} />
                    </button>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="mono-label rounded-[2px] bg-subtle px-1 py-0.5 text-[9.5px] text-ink-2">
                          {CATEGORY_LABEL[task.category] ?? task.category}
                        </span>
                        <p className={cx("text-[12.5px] font-medium leading-snug", done ? "text-ink-3 line-through" : "text-ink")}>
                          {task.title}
                        </p>
                      </div>
                      <p className="mt-1 text-[11.5px] leading-snug text-ink-2">{task.detail}</p>
                      {task.action_url && (
                        <a
                          href={task.action_url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center gap-0.5 text-[11.5px] font-medium text-blueprint hover:underline"
                        >
                          Open official portal
                          <ArrowUpRight aria-hidden size={11} />
                        </a>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 text-[12px] text-ink-3">No checklist items available for this cell.</p>
        )}
      </section>
    </div>
  );
}
