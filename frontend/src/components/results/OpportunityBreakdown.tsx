"use client";

import { SectionHeading } from "@/components/blueprint/primitives";
import { useI18n } from "@/lib/useI18n";
import type { Opportunity, OpportunityComponentId } from "@/types/citylyst";

const PARTS: Record<OpportunityComponentId, { en: [string, string]; id: [string, string] }> = {
  headroom: {
    en: ["Room for one more", "Gap against similar areas, shrunk when few such places are mapped"],
    id: ["Ruang usaha baru", "Selisih dengan area mirip, dikoreksi bila data jenis usaha ini tipis"],
  },
  demand: {
    en: [
      "Demand rank",
      "The demand score's rank in the city, on this scale: top 50% of cells = 0, the very top = 100",
    ],
    id: [
      "Peringkat permintaan",
      "Peringkat skor permintaan di kota, pada skala ini: 50% sel teratas = 0, paling atas = 100",
    ],
  },
  payback: {
    en: ["Customers needed", "How small a share of nearby residents must buy each day to break even"],
    id: ["Kebutuhan pelanggan", "Seberapa kecil porsi warga sekitar yang harus membeli per hari agar balik modal"],
  },
  capital_fit: {
    en: ["Fits your capital", "Start-up cost against your budget, keeping a cash buffer"],
    id: ["Kecocokan modal", "Modal awal dibanding danamu, dengan sisa dana cadangan"],
  },
  confidence: {
    en: ["Data confidence", "How much mapped evidence backs the estimate"],
    id: ["Keyakinan data", "Seberapa banyak data peta yang mendukung perkiraan"],
  },
  ease: {
    en: ["Ease of starting", "Permit level and operating risk"],
    id: ["Kemudahan memulai", "Tingkat izin dan risiko operasional"],
  },
  purchasing_power: {
    en: ["Purchasing power", "Relative wealth around the spot against the typical ticket price"],
    id: ["Daya beli", "Tingkat kesejahteraan sekitar titik dibanding harga rata-rata"],
  },
};

/**
 * The demand part is the city percentile of the demand score spread over 0–1 (50th → 0, 100th → 1; see
 * engine.demand_value). Undone, it gives the "top N%" the score card prints, so both read the same.
 */
export function demandTopShare(value: number): number {
  return Math.max(1, Math.round(50 * (1 - value)));
}

/** Compact "index 72" chip for list cards. */
export function OpportunityChip({ opportunity }: { opportunity: Opportunity }) {
  const { bi } = useI18n();
  return (
    <span
      className="mono-label rounded-[2px] border border-strong/40 bg-surface px-1.5 py-0.5 text-[9.5px] font-semibold text-ink"
      title={bi(
        "Opportunity index: headroom, demand, payback, capital fit, confidence, ease and purchasing power",
        "Indeks peluang: ruang usaha, permintaan, kebutuhan pelanggan, kecocokan modal, keyakinan data, kemudahan, daya beli",
      )}
    >
      {bi("Index", "Indeks")} {Math.round(opportunity.score)}
    </span>
  );
}

/** "Why this rank?": each weighted part of the opportunity index as a bar, so the order can be checked. */
export function OpportunityBreakdown({ opportunity, businessLabel }: { opportunity: Opportunity; businessLabel: string }) {
  const { locale, bi } = useI18n();
  const parts = [...opportunity.components].sort((a, b) => b.weight - a.weight);
  return (
    <section aria-label={bi("Why this rank?", "Kenapa peringkat ini?")}>
      <SectionHeading title={bi("Why this rank?", "Kenapa peringkat ini?")} />
      <div className="mt-2 flex items-baseline gap-2">
        <span className="font-mono text-[22px] font-semibold leading-none text-ink">{Math.round(opportunity.score)}</span>
        <span className="text-[12px] text-ink-3">/ 100 · {bi("opportunity index", "indeks peluang")}</span>
      </div>
      <ul className="mt-2.5 space-y-2">
        {parts.map((part) => {
          const [label, hint] = PARTS[part.id][locale];
          const pct = Math.round(part.value * 100);
          return (
            <li key={part.id} title={hint}>
              <div className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 truncate text-[12.5px] text-ink-2">{label}</span>
                <span className="shrink-0 font-mono text-[11.5px] text-ink">
                  {pct}
                  {part.id === "demand" && (
                    <span className="text-ink-3">
                      {" "}
                      ({bi(`top ${demandTopShare(part.value)}%`, `${demandTopShare(part.value)}% teratas`)})
                    </span>
                  )}
                  <span className="text-ink-3"> · {Math.round(part.weight * 100)}%</span>
                </span>
              </div>
              <span className="mt-0.5 block h-1 bg-subtle">
                <span className="block h-full bg-ink" style={{ width: `${pct}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[11.5px] leading-snug text-ink-3">
        {bi(
          "Each part is scored 0–100; the index is their weighted sum (weight after the dot).",
          "Tiap bagian bernilai 0–100; indeks adalah jumlah berbobotnya (bobot setelah titik).",
        )}
        {opportunity.type_coverage < 0.5 &&
          bi(
            ` Few ${businessLabel} places are mapped in this city, so the room estimate is shrunk toward zero.`,
            ` Data usaha ${businessLabel} di kota ini masih sedikit, jadi perkiraan ruang usaha dikoreksi ke bawah.`,
          )}
      </p>
    </section>
  );
}
