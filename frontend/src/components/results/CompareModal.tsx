"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { BadgeConfidence, BadgeFit, FixtureBadge, MonoLabel, cx } from "@/components/blueprint/primitives";
import { IS_FIXTURE } from "@/lib/api/client";
import { requiredCustomers } from "@/lib/breakEven";
import { formatDecimal, formatInt, formatPct, formatSigned } from "@/lib/format";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { RecommendationItem } from "@/types/citylyst";

const RISK_LABEL = { low: "Low", medium_low: "Medium-low", medium_high: "Medium-high", high: "High" } as const;
const RISK_ORDER = { low: 0, medium_low: 1, medium_high: 2, high: 3 } as const;

interface Row {
  label: string;
  hint?: string;
  values: [string, string];
  /** Index of the stronger side, or null when it is a tie or not comparable. */
  better: 0 | 1 | null;
}

function pick(a: number, b: number, higherIsBetter: boolean): 0 | 1 | null {
  if (a === b) return null;
  return a > b === higherIsBetter ? 0 : 1;
}

function buildRows(a: RecommendationItem, b: RecommendationItem): Row[] {
  const ca = requiredCustomers(a.break_even_defaults);
  const cb = requiredCustomers(b.break_even_defaults);
  return [
    {
      label: "Local demand (Feasibility)",
      hint: "0–100 compared across the city",
      values: [`${a.scores.feasibility}`, `${b.scores.feasibility}`],
      better: pick(a.scores.feasibility, b.scores.feasibility, true),
    },
    {
      label: "Room to open (Gap)",
      hint: "typical nearby − already here",
      values: [formatSigned(a.scores.gap), formatSigned(b.scores.gap)],
      better: pick(a.scores.gap, b.scores.gap, true),
    },
    {
      label: "Typical in similar areas",
      values: [formatDecimal(a.scores.expected_count), formatDecimal(b.scores.expected_count)],
      better: null,
    },
    {
      label: "Already open nearby",
      values: [`${a.scores.existing_count}`, `${b.scores.existing_count}`],
      better: null,
    },
    {
      label: "Nearby residents",
      values: [
        formatInt(a.break_even_defaults.catchment_population),
        formatInt(b.break_even_defaults.catchment_population),
      ],
      better: null,
    },
    {
      label: "Customers / day to break even",
      hint: "default cost assumptions",
      values: [`${Math.ceil(ca.perDay)}`, `${Math.ceil(cb.perDay)}`],
      better: pick(Math.ceil(ca.perDay), Math.ceil(cb.perDay), false),
    },
    {
      label: "Share of nearby residents",
      values: [formatPct(ca.sharePct, 2), formatPct(cb.sharePct, 2)],
      better: pick(ca.sharePct, cb.sharePct, false),
    },
    {
      label: "Permit difficulty",
      hint: "Indonesia OSS-RBA",
      values: [RISK_LABEL[a.permit.risk_level], RISK_LABEL[b.permit.risk_level]],
      better: pick(RISK_ORDER[a.permit.risk_level], RISK_ORDER[b.permit.risk_level], false),
    },
  ];
}

/** Side-by-side comparison of two dossiers. Native <dialog> gives focus trap and Esc for free. */
export function CompareModal() {
  const compare = useWorkspaceStore((s) => s.compare);
  const closeCompare = useWorkspaceStore((s) => s.closeCompare);
  const selectRecommendation = useWorkspaceStore((s) => s.selectRecommendation);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (compare && !dialog.open) dialog.showModal();
    if (!compare && dialog.open) dialog.close();
  }, [compare]);

  const rows = compare ? buildRows(compare[0], compare[1]) : [];

  return (
    <dialog
      ref={dialogRef}
      onClose={closeCompare}
      onClick={(event) => {
        if (event.target === dialogRef.current) closeCompare();
      }}
      aria-labelledby="compare-title"
      className="m-auto w-[min(720px,calc(100vw-1.5rem))] max-w-none border border-strong bg-surface p-0 text-ink shadow-float backdrop:bg-ink/35"
    >
      {compare && (
        <div className="max-h-[min(86dvh,760px)] overflow-y-auto">
          <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-hairline bg-surface px-4 py-3">
            <h2 id="compare-title" className="text-[16px] font-semibold tracking-tight">
              Compare two spots
            </h2>
            {IS_FIXTURE && <FixtureBadge />}
            <button
              type="button"
              onClick={closeCompare}
              aria-label="Close comparison"
              className="-mr-1.5 ml-auto flex size-8 items-center justify-center rounded-bp text-ink-2 hover:bg-subtle hover:text-ink"
            >
              <X aria-hidden size={16} strokeWidth={1.5} />
            </button>
          </header>

          <div className="px-4 pb-4 pt-3">
            <table className="w-full table-fixed border-collapse">
              <caption className="sr-only">Side-by-side comparison of two recommendations</caption>
              <thead>
                <tr>
                  <th scope="col" className="w-[34%] pb-3 text-left align-bottom">
                    <MonoLabel>Metric</MonoLabel>
                  </th>
                  {compare.map((item, i) => (
                    <th key={item.id} scope="col" className="pb-3 pl-3 text-left align-top font-normal">
                      <span className="mono-label text-signal-text">
                        {i === 0 ? "A" : "B"}
                        {item.rank > 0 ? ` · #${item.rank}` : ""}
                      </span>
                      <span className="block text-[14.5px] font-semibold leading-tight text-ink">
                        {item.business_name}
                      </span>
                      <span className="block text-[12.5px] text-ink-2">{item.area_name}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.label} className="border-t border-hairline">
                    <th scope="row" className="py-2 pr-2 text-left align-top font-normal">
                      <span className="block text-[12.5px] leading-snug text-ink-2">{row.label}</span>
                      {row.hint && <span className="block font-mono text-[10px] text-ink-3">{row.hint}</span>}
                    </th>
                    {row.values.map((value, i) => (
                      <td key={i} className="py-2 pl-3 align-top">
                        <span
                          className={cx(
                            "inline-flex items-center gap-1.5 font-mono text-[14px]",
                            row.better === i ? "font-semibold text-ink" : "text-ink-2",
                          )}
                        >
                          {value}
                          {row.better === i && (
                            <span className="mono-label border border-strong px-1 text-ink" title="Stronger on this metric">
                              ▲
                            </span>
                          )}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
                <tr className="border-t border-hairline">
                  <th scope="row" className="py-2 pr-2 text-left align-top text-[12.5px] font-normal text-ink-2">
                    Fit for you
                  </th>
                  {compare.map((item) => (
                    <td key={item.id} className="py-2 pl-3 align-top">
                      <BadgeFit level={item.user_fit.level} basis={item.user_fit.basis} compact />
                    </td>
                  ))}
                </tr>
                <tr className="border-t border-hairline">
                  <th scope="row" className="py-2 pr-2 text-left align-top text-[12.5px] font-normal text-ink-2">
                    Data confidence
                  </th>
                  {compare.map((item) => (
                    <td key={item.id} className="py-2 pl-3 align-top">
                      <BadgeConfidence level={item.confidence.level} compact />
                    </td>
                  ))}
                </tr>
                <tr className="border-t border-hairline">
                  <th scope="row" className="py-2 pr-2" />
                  {compare.map((item) => (
                    <td key={item.id} className="py-2.5 pl-3">
                      <button
                        type="button"
                        onClick={() => {
                          closeCompare();
                          selectRecommendation(item);
                        }}
                        className="h-8 rounded-bp border border-hairline px-2.5 text-[12.5px] text-ink hover:border-strong"
                      >
                        View details
                      </button>
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
            <p className="mt-2 text-[11.5px] leading-snug text-ink-3">
              ▲ marks the stronger side on a single metric. It is not an overall verdict — the two scores answer
              different questions and are never merged.
            </p>
          </div>
        </div>
      )}
    </dialog>
  );
}
