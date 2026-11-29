/**
 * Display formatters. The UI language is English for a global jury, but the
 * money is Rupiah — so every IDR figure is paired with an approximate USD value.
 */

/**
 * ASSUMPTION — indicative IDR per USD used only for the "~$" hints.
 * It is display sugar, never an input to any score. Update before the demo.
 */
export const USD_IDR_RATE = 16_100;
export const USD_RATE_NOTE = `~USD at IDR ${USD_IDR_RATE.toLocaleString("en-US")}/USD (indicative)`;

const MINUS = "−";

function trimZero(value: string): string {
  return value.replace(/\.0+$/, "");
}

/** `IDR 50M`, `IDR 2.5M`, `IDR 18,000` */
export function formatIdr(value: number, opts: { compact?: boolean } = {}): string {
  const compact = opts.compact ?? true;
  const abs = Math.abs(value);
  if (compact && abs >= 1e9) return `IDR ${trimZero((value / 1e9).toFixed(2).replace(/0$/, ""))}B`;
  if (compact && abs >= 1e6) return `IDR ${trimZero((value / 1e6).toFixed(1))}M`;
  return `IDR ${Math.round(value).toLocaleString("en-US")}`;
}

/** `~$3.1k`, `~$155`, `~$1.12` */
export function formatUsdApprox(idr: number): string {
  const usd = idr / USD_IDR_RATE;
  const abs = Math.abs(usd);
  if (abs >= 1e6) return `~$${trimZero((usd / 1e6).toFixed(1))}M`;
  if (abs >= 1e3) return `~$${trimZero((usd / 1e3).toFixed(1))}k`;
  if (abs >= 20) return `~$${Math.round(usd)}`;
  return `~$${usd.toFixed(2)}`;
}

/** `+3.4`, `−4.2`, `0.0` — uses a true minus sign so columns align in mono. */
export function formatSigned(value: number, digits = 1): string {
  const rounded = Number(value.toFixed(digits));
  if (rounded === 0) return (0).toFixed(digits);
  return `${rounded > 0 ? "+" : MINUS}${Math.abs(rounded).toFixed(digits)}`;
}

export function formatInt(value: number): string {
  return Math.round(value).toLocaleString("en-US");
}

export function formatDecimal(value: number, digits = 1): string {
  return value.toFixed(digits);
}

export function formatPct(value: number, digits = 1): string {
  return `${value.toFixed(digits)}%`;
}

/** `8964a4…3ffff` for tight log lines; the full index stays in the HUD. */
export function shortH3(h3Index: string): string {
  if (h3Index.length <= 12) return h3Index;
  return `${h3Index.slice(0, 6)}…${h3Index.slice(-5)}`;
}

/** `7.2890°S 112.8010°E` */
export function formatCoord(lat: number, lng: number, digits = 4): string {
  const ns = lat < 0 ? "S" : "N";
  const ew = lng < 0 ? "W" : "E";
  return `${Math.abs(lat).toFixed(digits)}°${ns} ${Math.abs(lng).toFixed(digits)}°${ew}`;
}

export function formatDistance(meters: number): string {
  if (meters >= 1000) return `${trimZero((meters / 1000).toFixed(1))} km`;
  return `${Math.round(meters)} m`;
}

export function formatDuration(ms: number): string {
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)}s`;
  return `${Math.round(ms)}ms`;
}
