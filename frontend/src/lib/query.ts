import type { LngLat } from "@/types/citylyst";

/**
 * Light, transparent parsing of the free-text prompt. In live mode the agent
 * does the real language understanding; this only pre-fills the form so the
 * user can see — and correct — what was understood before running.
 */

const UNIT_MULTIPLIER: Record<string, number> = {
  b: 1e9,
  bn: 1e9,
  billion: 1e9,
  miliar: 1e9,
  milyar: 1e9,
  m: 1e6,
  mio: 1e6,
  million: 1e6,
  juta: 1e6,
  jt: 1e6,
  k: 1e3,
  rb: 1e3,
  ribu: 1e3,
};

function parseNumber(raw: string): number {
  const trimmed = raw.replace(/[.,]$/, "");
  // 50.000.000 or 50,000,000 → thousands separators
  if (/^\d{1,3}([.,]\d{3})+$/.test(trimmed)) return Number(trimmed.replace(/[.,]/g, ""));
  return Number(trimmed.replace(",", "."));
}

/** `Rp50M`, `IDR 75 million`, `30jt`, `50 juta`, `Rp 50.000.000` → rupiah. */
export function parseBudgetIdr(text: string): number | null {
  const units = "billion|miliar|milyar|million|juta|ribu|mio|bn|jt|rb|b|m|k";
  const withCurrency = new RegExp(`(?:rp\\.?|idr)\\s*([\\d.,]+)\\s*(${units})?\\b`, "i");
  const withUnit = new RegExp(`([\\d.,]+)\\s*(${units})\\b`, "i");
  const match = text.match(withCurrency) ?? text.match(withUnit);
  if (!match) return null;
  const value = parseNumber(match[1]);
  if (!Number.isFinite(value) || value <= 0) return null;
  const unit = match[2]?.toLowerCase();
  if (unit) return value * UNIT_MULTIPLIER[unit];
  // Bare "Rp50" is shorthand for millions; large bare numbers are literal rupiah.
  return value < 10_000 ? value * 1e6 : value;
}

/** `within 3 km`, `max 2,5km` → kilometres. */
export function parseDistanceKm(text: string): number | null {
  const match = text.match(/(\d+(?:[.,]\d+)?)\s*km\b/i);
  if (!match) return null;
  const value = Number(match[1].replace(",", "."));
  return Number.isFinite(value) && value > 0 ? value : null;
}

/** Longest district name mentioned in the text, if any. */
export function parseArea(
  text: string,
  areas: { name: string; position: LngLat }[],
): { name: string; position: LngLat } | null {
  const haystack = text.toLowerCase();
  let best: { name: string; position: LngLat } | null = null;
  for (const area of areas) {
    if (haystack.includes(area.name.toLowerCase()) && (!best || area.name.length > best.name.length)) {
      best = area;
    }
  }
  if (!best && /\brungkut\b/.test(haystack)) best = areas.find((a) => a.name === "Kali Rungkut") ?? null;
  return best;
}

/** `compare #1 vs #2`, `compare 1 and 3` → zero-based rank pair. */
export function parseComparePair(text: string): [number, number] | null {
  if (!/compare|versus|\bvs\b/i.test(text)) return null;
  const ranks = [...text.matchAll(/#?\s*(\d)\b/g)].map((m) => Number(m[1]));
  if (ranks.length < 2 || ranks[0] === ranks[1]) return null;
  return [ranks[0] - 1, ranks[1] - 1];
}
