import { formatDecimal, formatSigned } from "@/lib/format";
import { gapCss } from "@/components/map/layers";
import type { Locale, RecommendationItem } from "@/types/citylyst";

const THRESHOLD_PCT = 75;

/**
 * Feasibility and Gap, side by side and never blended into one score.
 * Numbers stay in ink; colour lives only in the marks beside them.
 */
export function DualScoreMeters({
  scores,
  locale = "en",
}: {
  scores: RecommendationItem["scores"];
  locale?: Locale;
}) {
  const isId = locale === "id";
  const topShare = Math.max(1, 100 - scores.feasibility_percentile);
  const passes = scores.feasibility_percentile >= THRESHOLD_PCT;
  const scaleMax = Math.max(scores.expected_count, scores.existing_count, 1);

  return (
    <div className="grid grid-cols-2 gap-2">
      <div className="border border-hairline bg-surface p-2.5">
        <p
          className="mono-label text-ink-3"
          title={
            isId
              ? "Skor permintaan lokal: seberapa cocok area ini untuk usaha yang dipilih"
              : "Feasibility score: how well this area matches places where this business thrives"
          }
        >
          {isId ? "Permintaan lokal" : "Local demand"}
        </p>
        <p className="mt-1 flex items-baseline gap-1 font-mono leading-none">
          <span className="text-[30px] font-semibold tracking-tight text-ink">{scores.feasibility}</span>
          <span className="text-[13px] text-ink-3">/100</span>
        </p>
        <div
          className="relative mt-2.5 h-1.5 bg-subtle"
          role="img"
          aria-label={
            isId
              ? `Persentil kota ${scores.feasibility_percentile}. Rekomendasi membutuhkan 25% teratas kota.`
              : `City percentile ${scores.feasibility_percentile}. Ranking requires top 25% of the city.`
          }
        >
          <span className="absolute inset-y-0 left-0 bg-ink" style={{ width: `${scores.feasibility_percentile}%` }} />
          <span
            className="absolute -bottom-1 -top-1 w-px bg-signal"
            style={{ left: `${THRESHOLD_PCT}%` }}
            title={
              isId
                ? "Batas minimal rekomendasi: 25% area teratas di kota"
                : "Minimum bar for recommendations: top 25% of the city"
            }
          />
        </div>
        <p className="mt-1.5 text-[11.5px] font-medium leading-snug text-ink-2">
          {passes
            ? isId
              ? `Masuk ${topShare}% teratas kota`
              : `Top ${topShare}% of city areas`
            : isId
              ? "Di luar 25% teratas kota"
              : "Outside the city's top 25%"}
        </p>
        <p className="mt-0.5 text-[11px] leading-snug text-ink-3">
          {isId ? "Apakah warga di sini butuh usaha ini?" : "Can this business thrive here?"}
        </p>
      </div>

      <div className="border border-hairline bg-surface p-2.5">
        <p
          className="mono-label text-ink-3"
          title={
            isId
              ? "Ruang buka: rata-rata usaha di area mirip dikurangi jumlah yang sudah ada di sini"
              : "Opportunity gap: expected count in similar areas minus existing shops here"
          }
        >
          {isId ? "Ruang buka" : "Room to open"}
        </p>
        <p className="mt-1 flex items-center gap-2 font-mono leading-none">
          <span className="text-[30px] font-semibold tracking-tight text-ink">{formatSigned(scores.gap)}</span>
          <span
            aria-hidden
            className="size-3 border border-strong/30"
            style={{ background: gapCss(scores.gap) }}
            title={isId ? "Warna pada peta untuk skor ini" : "Map colour for this score"}
          />
        </p>
        <dl className="mt-2 space-y-1">
          {[
            {
              label: isId ? "Area mirip" : "Typical",
              value: scores.expected_count,
              text: formatDecimal(scores.expected_count),
              fill: "bg-blueprint",
            },
            {
              label: isId ? "Di sini" : "Here now",
              value: scores.existing_count,
              text: String(scores.existing_count),
              fill: "bg-ink",
            },
          ].map((row) => (
            <div key={row.label} className="grid grid-cols-[58px_1fr_26px] items-center gap-1.5">
              <dt className="text-[11px] text-ink-2">{row.label}</dt>
              <dd className="h-1.5 bg-subtle">
                <span
                  className={`block h-full rounded-r-[2px] ${row.fill}`}
                  style={{ width: `${(row.value / scaleMax) * 100}%` }}
                />
              </dd>
              <dd className="text-right font-mono text-[11px] text-ink">{row.text}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-1.5 text-[11px] leading-snug text-ink-3">
          {isId ? "Apakah pesaing masih lebih sedikit?" : "Are there fewer shops than similar areas?"}
        </p>
      </div>
    </div>
  );
}
