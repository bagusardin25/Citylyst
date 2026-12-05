/**
 * DEV FIXTURE engine.
 *
 * A seeded, deterministic stand-in for the FastAPI scoring service. It builds a
 * real H3 res-9 grid over Surabaya, fills it with synthetic population and
 * businesses, then applies the scoring rules from docs/PRD.md §8:
 *
 *   Expected(h, b) = mean existing count of the 12 most similar areas
 *   Existing(h, b) = businesses of type b inside h's catchment
 *   Feasibility    = Expected, scaled 0–100 per city
 *   Gap            = Expected − Existing
 *
 * The rules are the real ones; the inputs are synthetic. See surabayaFixture.ts.
 */

import { cellToLatLng, gridDisk, latLngToCell, polygonToCells } from "h3-js";
import type {
  AgentRunRequest,
  AgentStepEvent,
  AgentStreamEvent,
  AgentSynthesis,
  AgentToolName,
  AnchorPoint,
  AnchorType,
  BusinessType,
  CellLayerResponse,
  CityProfile,
  ConfidenceLevel,
  DataCoverageRow,
  LngLat,
  MapAction,
  MethodologyReport,
  PoiPoint,
  RecommendationItem,
  SaturatedItem,
  UserFitLevel,
  UserProfile,
} from "@/types/citylyst";
import { formatDecimal, formatIdr, formatInt, formatPct, formatSigned, shortH3 } from "@/lib/format";
import {
  ANCHORS,
  ANCHOR_TYPE_LABEL,
  AREAS,
  BUSINESSES,
  CITY_CENTER,
  CITY_ID,
  CITY_NAME,
  CITY_POPULATION_TARGET,
  CITY_ZOOM,
  DATA_SOURCES,
  GISTARU_URL,
  H3_RESOLUTION,
  HOLDOUT_FIXTURE,
  RECOMMENDATION_CITATIONS,
  SUPPLY_POCKETS,
  SURABAYA_BOUNDARY,
  type BusinessConfig,
  type FactorId,
} from "./surabayaFixture";

/* ------------------------------------------------------------------ utils */

const KM_PER_DEG_LAT = 110.57;
const KM_PER_DEG_LNG = 110.43; // at ~7.27°S

function distKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  return Math.hypot((lng2 - lng1) * KM_PER_DEG_LNG, (lat2 - lat1) * KM_PER_DEG_LAT);
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Smooth pseudo-noise in roughly [-1, 1], unique per seed. */
function makeNoiseField(seed: string): (lat: number, lng: number) => number {
  const rand = mulberry32(hashString(seed));
  const waves = Array.from({ length: 5 }, () => {
    const angle = rand() * Math.PI * 2;
    const wavelengthKm = 2.2 + rand() * 3.6;
    return {
      kx: (Math.cos(angle) * 2 * Math.PI) / wavelengthKm,
      ky: (Math.sin(angle) * 2 * Math.PI) / wavelengthKm,
      phase: rand() * Math.PI * 2,
      amp: 0.6 + rand() * 0.4,
    };
  });
  const total = waves.reduce((sum, w) => sum + w.amp, 0);
  return (lat, lng) => {
    const x = (lng - CITY_CENTER[0]) * KM_PER_DEG_LNG;
    const y = (lat - CITY_CENTER[1]) * KM_PER_DEG_LAT;
    let v = 0;
    for (const w of waves) v += w.amp * Math.sin(w.kx * x + w.ky * y + w.phase);
    return v / total;
  };
}

/* ------------------------------------------------------------------- grid */

const PEER_COUNT = 12;
const PEER_MIN_DISTANCE_KM = 1.2;
const FEASIBILITY_THRESHOLD_PCT = 75;

interface BusinessLayer {
  existingRaw: Uint8Array;
  existing: Uint16Array;
  lambdaCatch: Float32Array;
  popCatch: Float32Array;
  expected: Float32Array;
  gap: Float32Array;
  feasibility: Float32Array;
  percentile: Float32Array;
  /** `n × PEER_COUNT` flattened cell indices. */
  peers: Uint32Array;
}

interface Grid {
  n: number;
  cells: string[];
  index: Map<string, number>;
  lat: Float64Array;
  lng: Float64Array;
  area: string[];
  pop: Float32Array;
  student: Float32Array;
  coverage: Float32Array;
  disks: Record<1 | 2, Uint32Array[]>;
  layers: Record<string, BusinessLayer>;
  competitors: Record<string, PoiPoint[]>;
  population: number;
}

const POP_CENTERS: { lat: number; lng: number; amp: number; sigma: number }[] = [
  { lat: -7.262, lng: 112.738, amp: 1.0, sigma: 3.0 },
  { lat: -7.235, lng: 112.752, amp: 1.1, sigma: 2.2 },
  { lat: -7.28, lng: 112.775, amp: 0.8, sigma: 3.2 },
  { lat: -7.312, lng: 112.735, amp: 0.85, sigma: 2.8 },
  { lat: -7.325, lng: 112.775, amp: 0.7, sigma: 2.5 },
  { lat: -7.262, lng: 112.675, amp: 0.6, sigma: 2.6 },
  { lat: -7.31, lng: 112.69, amp: 0.45, sigma: 2.4 },
  { lat: -7.232, lng: 112.778, amp: 0.7, sigma: 2.0 },
  { lat: -7.245, lng: 112.635, amp: 0.3, sigma: 2.2 },
  { lat: -7.288, lng: 112.797, amp: 0.5, sigma: 1.3 },
];

function gauss(d: number, sigma: number): number {
  return Math.exp(-(d * d) / (2 * sigma * sigma));
}

function buildGrid(): Grid {
  const cells = polygonToCells(SURABAYA_BOUNDARY, H3_RESOLUTION, true).sort();
  const n = cells.length;
  const index = new Map<string, number>();
  const lat = new Float64Array(n);
  const lng = new Float64Array(n);
  const area: string[] = new Array(n);
  const pop = new Float32Array(n);
  const student = new Float32Array(n);
  const coverage = new Float32Array(n);

  const popNoise = makeNoiseField("population");
  const coverageNoise = makeNoiseField("coverage");
  const campuses = ANCHORS.filter((a) => a.type === "campus");

  let popSum = 0;
  for (let i = 0; i < n; i++) {
    index.set(cells[i], i);
    const [la, ln] = cellToLatLng(cells[i]);
    lat[i] = la;
    lng[i] = ln;

    let nearest = AREAS[0];
    let nearestD = Infinity;
    for (const a of AREAS) {
      const d = distKm(la, ln, a.lat, a.lng);
      if (d < nearestD) {
        nearestD = d;
        nearest = a;
      }
    }
    area[i] = nearest.name;

    let density = 0.05;
    for (const c of POP_CENTERS) density += c.amp * gauss(distKm(la, ln, c.lat, c.lng), c.sigma);
    const raw = density * (0.85 + 0.3 * (popNoise(la, ln) * 0.5 + 0.5));
    pop[i] = raw;
    popSum += raw;

    let share = 0.06;
    for (const c of campuses) share += 0.4 * gauss(distKm(la, ln, c.lat, c.lng), 1.1);
    student[i] = clamp(share, 0, 0.6);

    const centrality = gauss(distKm(la, ln, -7.272, 112.752), 6.5);
    const westness = clamp((112.69 - ln) / 0.1, 0, 1);
    coverage[i] = clamp(0.42 + 0.42 * centrality - 0.22 * westness + 0.16 * coverageNoise(la, ln), 0, 1);
  }

  // Calibrate the synthetic grid to the city total, as the real pipeline does with BPS.
  const scale = CITY_POPULATION_TARGET / popSum;
  let population = 0;
  for (let i = 0; i < n; i++) {
    pop[i] = Math.round(pop[i] * scale);
    population += pop[i];
  }

  const disks: Record<1 | 2, Uint32Array[]> = { 1: new Array(n), 2: new Array(n) };
  for (let i = 0; i < n; i++) {
    for (const ring of [1, 2] as const) {
      const members: number[] = [];
      for (const h of gridDisk(cells[i], ring)) {
        const j = index.get(h);
        if (j !== undefined) members.push(j);
      }
      disks[ring][i] = Uint32Array.from(members);
    }
  }

  // Anchor influence per type, per cell.
  const anchorTypes: AnchorType[] = ["campus", "station", "hospital", "market", "mall", "office"];
  const influence = {} as Record<AnchorType, Float32Array>;
  for (const type of anchorTypes) {
    const arr = new Float32Array(n);
    const ofType = ANCHORS.filter((a) => a.type === type);
    for (let i = 0; i < n; i++) {
      let v = 0;
      for (const a of ofType) v += gauss(distKm(lat[i], lng[i], a.lat, a.lng), 0.7);
      arr[i] = v;
    }
    influence[type] = arr;
  }

  const layers: Record<string, BusinessLayer> = {};
  const competitors: Record<string, PoiPoint[]> = {};

  for (const b of BUSINESSES) {
    const supplyNoise = makeNoiseField(`supply:${b.id}`);
    const pockets = SUPPLY_POCKETS.filter((p) => p.business_id === b.id);
    const lambdaCell = new Float32Array(n);
    const existingRaw = new Uint8Array(n);
    const points: PoiPoint[] = [];

    for (let i = 0; i < n; i++) {
      let lambda = b.rate * (pop[i] / 1000) * (1 + b.student_boost * student[i]);
      for (const type of anchorTypes) {
        const w = b.anchor_weights[type];
        if (w) lambda += w * influence[type][i];
      }
      lambdaCell[i] = lambda;

      let supply = Math.exp(0.26 * supplyNoise(lat[i], lng[i]));
      for (const p of pockets) {
        const d = distKm(lat[i], lng[i], p.lat, p.lng);
        const reach = d <= p.radius_km ? 1 : Math.exp(-(((d - p.radius_km) / 0.35) ** 2));
        supply *= 1 + (p.factor - 1) * reach;
      }

      const rand = mulberry32(hashString(`${b.id}:${cells[i]}`));
      const mean = lambda * supply;
      const count = Math.min(255, Math.floor(mean) + (rand() < mean - Math.floor(mean) ? 1 : 0));
      existingRaw[i] = count;

      for (let k = 0; k < count; k++) {
        const angle = rand() * Math.PI * 2;
        const r = Math.sqrt(rand()) * 0.12; // km, stays inside the hexagon
        points.push({
          id: `${b.id}-${cells[i]}-${k}`,
          label: `${b.short_name} — synthetic point`,
          position: [
            lng[i] + (Math.cos(angle) * r) / KM_PER_DEG_LNG,
            lat[i] + (Math.sin(angle) * r) / KM_PER_DEG_LAT,
          ],
          h3_index: cells[i],
        });
      }
    }

    const existing = new Uint16Array(n);
    const lambdaCatch = new Float32Array(n);
    const popCatch = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      let e = 0;
      let l = 0;
      let p = 0;
      for (const j of disks[b.ring][i]) {
        e += existingRaw[j];
        l += lambdaCell[j];
        p += pop[j];
      }
      existing[i] = e;
      lambdaCatch[i] = l;
      popCatch[i] = p;
    }

    // Similarity: rank cells by modelled demand, then take the nearest ranks
    // that are not physical neighbours (so an area is never compared to itself).
    const order = Array.from({ length: n }, (_, i) => i).sort((a, c) => lambdaCatch[a] - lambdaCatch[c]);
    const rankOf = new Uint32Array(n);
    order.forEach((cell, rank) => (rankOf[cell] = rank));

    const peers = new Uint32Array(n * PEER_COUNT);
    const expected = new Float32Array(n);
    const gap = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const r = rankOf[i];
      let found = 0;
      let sum = 0;
      for (let offset = 1; found < PEER_COUNT && offset < n; offset++) {
        for (const candidateRank of [r - offset, r + offset]) {
          if (found >= PEER_COUNT || candidateRank < 0 || candidateRank >= n) continue;
          const j = order[candidateRank];
          if (distKm(lat[i], lng[i], lat[j], lng[j]) < PEER_MIN_DISTANCE_KM) continue;
          peers[i * PEER_COUNT + found] = j;
          sum += existing[j];
          found++;
        }
      }
      expected[i] = found > 0 ? sum / found : 0;
      gap[i] = expected[i] - existing[i];
    }

    let maxExpected = 0.5;
    for (let i = 0; i < n; i++) maxExpected = Math.max(maxExpected, expected[i]);
    const feasibility = new Float32Array(n);
    const percentile = new Float32Array(n);
    const byExpected = Array.from({ length: n }, (_, i) => i).sort((a, c) => expected[a] - expected[c]);
    byExpected.forEach((cell, rank) => (percentile[cell] = (rank / Math.max(1, n - 1)) * 100));
    for (let i = 0; i < n; i++) feasibility[i] = clamp((expected[i] / maxExpected) * 100, 0, 100);

    layers[b.id] = { existingRaw, existing, lambdaCatch, popCatch, expected, gap, feasibility, percentile, peers };
    competitors[b.id] = points;
  }

  return { n, cells, index, lat, lng, area, pop, student, coverage, disks, layers, competitors, population };
}

let gridPromise: Promise<Grid> | null = null;

/** Built once, off the first paint. ~3,200 cells × 9 business types. */
export function getGrid(): Promise<Grid> {
  if (!gridPromise) {
    gridPromise = new Promise((resolve, reject) => {
      setTimeout(() => {
        try {
          resolve(buildGrid());
        } catch (error) {
          gridPromise = null;
          reject(error);
        }
      }, 0);
    });
  }
  return gridPromise;
}

function business(id: string): BusinessConfig {
  const found = BUSINESSES.find((b) => b.id === id);
  if (!found) throw new Error(`Unknown business type: ${id}`);
  return found;
}

/* -------------------------------------------------------- scoring pieces */

function confidenceFor(
  grid: Grid,
  i: number,
  b: BusinessConfig,
): { level: ConfidenceLevel; reason: string } {
  const layer = grid.layers[b.id];
  if (b.pattern === "clustered" && layer.existing[i] === 0) {
    return {
      level: "low",
      reason: `No ${b.short_name.toLowerCase()} nearby yet — clustered businesses usually need a proven scene.`,
    };
  }
  const cov = grid.coverage[i];
  if (cov >= 0.62) return { level: "high", reason: "Business counts here agree across all three open sources." };
  if (cov >= 0.4) return { level: "medium", reason: "Two of three open sources cover this area well." };
  return {
    level: "low",
    reason: "Sparse open-data coverage here — small businesses are likely under-mapped.",
  };
}

function userFitFor(
  b: BusinessConfig,
  profile: UserProfile,
  budgetIdr: number,
): RecommendationItem["user_fit"] {
  const reasons: string[] = [];
  let tier = 0; // 0 good, 1 conditional, 2 low
  const raise = (to: number) => (tier = Math.max(tier, to));

  if (budgetIdr > 0) {
    if (b.capital_min_idr > budgetIdr) {
      raise(2);
      reasons.push(`Typical start-up capital starts at ${formatIdr(b.capital_min_idr)} — above your budget.`);
    } else if (b.capital_min_idr > budgetIdr * 0.8) {
      reasons.push("Fits your budget, but uses most of it — little buffer left.");
    } else {
      reasons.push("Start-up capital fits your budget.");
    }
  }

  const hasSkill = b.skill ? profile.skills.includes(b.skill.id) : false;
  if (b.id === "pharmacy") {
    raise(1);
    reasons.push(
      hasSkill
        ? "Requires a licensed pharmacist in charge — your health background helps, the licence is still mandatory."
        : "Requires a licensed pharmacist in charge — you would need to hire one.",
    );
  } else if (b.skill) {
    if (hasSkill) reasons.push(`Matches your ${b.skill.label} background.`);
    else if (profile.skills.length > 0) {
      raise(1);
      reasons.push(`Needs ${b.skill.label} skills — plan for training or a skilled hire.`);
    }
  } else if (profile.skills.length > 0) {
    reasons.push("Needs no particular trade skill — your listed skills are not an advantage here.");
  }

  if (profile.time) {
    const need = b.time_need;
    if (profile.time === "passive" && need === "full_time") {
      raise(2);
      reasons.push("Needs hands-on, full-time running — not suited to a passive owner.");
    } else if (profile.time === "passive" && need === "part_time") {
      raise(1);
      reasons.push("Needs a few hours a day — passive only with a trusted operator.");
    } else if (profile.time === "part_time" && need === "full_time") {
      raise(1);
      reasons.push("Runs full-time — workable part-time only with staff.");
    } else {
      reasons.push(`Works with a ${profile.time.replace("_", "-")} schedule.`);
    }
  }

  if (profile.risk) {
    const order = { low: 0, medium: 1, high: 2 } as const;
    if (order[b.risk_class] - order[profile.risk] >= 2) {
      raise(1);
      reasons.push("Earnings swing more than a low-risk profile usually accepts.");
    } else if (order[b.risk_class] > order[profile.risk]) {
      reasons.push("Slightly riskier than your stated tolerance.");
    }
  }

  const profileGiven = Boolean(profile.time || profile.risk || profile.skills.length || profile.assets?.length);
  if (!profileGiven) {
    reasons.push("Add your profile for a personal fit check.");
  }

  const level: UserFitLevel = tier === 0 ? "good_fit" : tier === 1 ? "conditional_fit" : "low_fit";
  return { level, reasons, basis: profileGiven ? "profile" : "budget" };
}

function anchorsNear(grid: Grid, i: number, radiusKm: number): Record<AnchorType, string[]> {
  const out: Record<AnchorType, string[]> = {
    campus: [],
    station: [],
    hospital: [],
    market: [],
    mall: [],
    office: [],
  };
  for (const a of ANCHORS) {
    if (distKm(grid.lat[i], grid.lng[i], a.lat, a.lng) <= radiusKm) out[a.type].push(a.name);
  }
  return out;
}

function factorValueLabel(
  grid: Grid,
  i: number,
  b: BusinessConfig,
  factorId: FactorId,
  near: Record<AnchorType, string[]>,
): string {
  if (factorId === "residents") {
    return `${formatInt(grid.layers[b.id].popCatch[i])} residents`;
  }
  if (factorId === "students") {
    return `${formatPct(grid.student[i] * 100, 0)} of residents`;
  }
  const count = near[factorId].length;
  const label = ANCHOR_TYPE_LABEL[factorId];
  return `${count} ${count === 1 ? label.one : label.many}`;
}

function requiredCustomersPerDay(d: RecommendationItem["break_even_defaults"]): number {
  const monthlyTarget =
    d.initial_capital_idr / d.payback_months + d.monthly_rent_idr + d.other_monthly_costs_idr + (d.owner_income_idr ?? 0);
  const profitPerCustomer = d.avg_ticket_idr * (d.gross_margin_pct / 100);
  return monthlyTarget / (profitPerCustomer * d.open_days_per_month);
}

function buildItem(
  grid: Grid,
  i: number,
  b: BusinessConfig,
  ctx: { rank: number; profile: UserProfile; budgetIdr: number },
): RecommendationItem {
  const layer = grid.layers[b.id];
  const near = anchorsNear(grid, i, 1);
  const peerCells: RecommendationItem["comparable_areas"]["peer_cells"] = [];
  for (let k = 0; k < PEER_COUNT; k++) {
    const j = layer.peers[i * PEER_COUNT + k];
    peerCells.push({
      h3_index: grid.cells[j],
      area_name: grid.area[j],
      existing: layer.existing[j],
      centroid: [grid.lng[j], grid.lat[j]],
    });
  }

  const existing = layer.existing[i];
  const confidence = confidenceFor(grid, i, b);
  const risks: string[] = [];
  if (existing > 0) {
    risks.push(
      `Shares its catchment with ${existing} existing ${b.short_name.toLowerCase()} business${existing === 1 ? "" : "es"} within ${b.catchment_radius_m} m.`,
    );
  } else if (b.pattern === "dispersed") {
    risks.push(
      `No ${b.short_name.toLowerCase()} mapped within ${b.catchment_radius_m} m. Open data under-counts small businesses — walk the area before committing.`,
    );
  }
  if (grid.student[i] > 0.22) {
    risks.push("Demand follows the academic calendar — expect quieter weeks during semester breaks.");
  }
  if (near.mall.length > 0 || near.office.length > 0) {
    const place = near.mall[0] ?? near.office[0];
    risks.push(`Rent near ${place} often runs above the default assumption — adjust the rent slider.`);
  }
  if (confidence.level === "low") {
    risks.push("Data confidence is low here: treat the gap as a lead to verify, not a finding.");
  }
  risks.push(
    "Herd effect: if many people act on the same recommendation, this gap closes and nearby small businesses feel it too.",
  );

  const capital =
    ctx.budgetIdr > 0 ? clamp(ctx.budgetIdr, b.capital_min_idr, b.capital_max_idr) : b.capital_min_idr;

  return {
    id: `${b.id}:${grid.cells[i]}`,
    rank: ctx.rank,
    business_id: b.id,
    business_name: b.name,
    area_name: grid.area[i],
    h3_index: grid.cells[i],
    centroid: [grid.lng[i], grid.lat[i]],
    catchment_radius_m: b.catchment_radius_m,
    competition_pattern: b.pattern,
    scores: {
      feasibility: Math.round(layer.feasibility[i]),
      feasibility_percentile: Math.round(layer.percentile[i]),
      expected_count: Number(layer.expected[i].toFixed(2)),
      existing_count: existing,
      gap: Number(layer.gap[i].toFixed(2)),
    },
    confidence,
    user_fit: userFitFor(b, ctx.profile, ctx.budgetIdr),
    comparable_areas: {
      peer_count: PEER_COUNT,
      peer_avg_existing: Number(layer.expected[i].toFixed(2)),
      peer_cells: peerCells,
      top_factors: b.factors.map((f) => ({
        factor: f.label,
        weight_pct: f.weight_pct,
        value_label: factorValueLabel(grid, i, b, f.id, near),
      })),
    },
    risks,
    permit: {
      kbli_code: b.kbli_code,
      kbli_title: b.kbli_title,
      risk_level: b.permit_risk,
      license_summary: b.license_summary,
      special_requirements: b.special_requirements,
      zoning_status: "not_available",
      gistaru_url: GISTARU_URL,
    },
    break_even_defaults: {
      catchment_population: Math.round(layer.popCatch[i]),
      initial_capital_idr: capital,
      monthly_rent_idr: b.monthly_rent_idr,
      other_monthly_costs_idr: b.other_monthly_costs_idr,
      avg_ticket_idr: b.avg_ticket_idr,
      gross_margin_pct: b.gross_margin_pct,
      payback_months: 18,
      open_days_per_month: 30,
      assumptions_meta: {
        catchment_population: "WorldPop 2025",
        initial_capital_idr: ctx.budgetIdr > 0 ? "your budget" : "assumption",
        monthly_rent_idr: "assumption",
        other_monthly_costs_idr: "assumption",
        avg_ticket_idr: "assumption",
        gross_margin_pct: "assumption",
        payback_months: "assumption",
        open_days_per_month: "assumption",
      },
    },
    citations: RECOMMENDATION_CITATIONS,
  };
}

/** Best cells for one business: eligible, sorted by gap, kept ≥ `minSepKm` apart. */
function topCellsForBusiness(
  grid: Grid,
  b: BusinessConfig,
  opts: { limit: number; minSepKm: number; within?: (i: number) => boolean },
): number[] {
  const layer = grid.layers[b.id];
  const candidates: number[] = [];
  for (let i = 0; i < grid.n; i++) {
    if (layer.percentile[i] < FEASIBILITY_THRESHOLD_PCT) continue;
    if (opts.within && !opts.within(i)) continue;
    if (b.pattern === "clustered" && layer.existing[i] === 0) continue;
    if (layer.gap[i] <= 0.25) continue;
    candidates.push(i);
  }
  candidates.sort((a, c) => layer.gap[c] - layer.gap[a]);
  const picked: number[] = [];
  for (const i of candidates) {
    if (picked.length >= opts.limit) break;
    if (picked.some((j) => distKm(grid.lat[i], grid.lng[i], grid.lat[j], grid.lng[j]) < opts.minSepKm)) continue;
    picked.push(i);
  }
  return picked;
}

const FIT_ORDER: Record<UserFitLevel, number> = { good_fit: 0, conditional_fit: 0, low_fit: 1 };

function saturatedFor(grid: Grid, within?: (i: number) => boolean): SaturatedItem[] {
  const items: SaturatedItem[] = [];
  for (const b of BUSINESSES) {
    const layer = grid.layers[b.id];
    let worst = -1;
    for (let i = 0; i < grid.n; i++) {
      if (within && !within(i)) continue;
      if (worst === -1 || layer.gap[i] < layer.gap[worst]) worst = i;
    }
    if (worst === -1 || layer.gap[worst] > -1) continue;
    items.push({
      id: `avoid:${b.id}:${grid.cells[worst]}`,
      business_id: b.id,
      business_name: b.name,
      area_name: grid.area[worst],
      h3_index: grid.cells[worst],
      centroid: [grid.lng[worst], grid.lat[worst]],
      expected_count: Number(layer.expected[worst].toFixed(2)),
      existing_count: layer.existing[worst],
      gap: Number(layer.gap[worst].toFixed(2)),
      note: `${layer.existing[worst]} already operate where similar areas support about ${formatDecimal(layer.expected[worst])}.`,
    });
  }
  return items.sort((a, c) => a.gap - c.gap).slice(0, 3);
}

/* ------------------------------------------------------------ public API */

export async function mockCityProfile(): Promise<CityProfile> {
  const grid = await getGrid();
  return {
    id: CITY_ID,
    name: CITY_NAME,
    center: CITY_CENTER,
    zoom: CITY_ZOOM,
    cell_count: grid.n,
    population: grid.population,
    h3_resolution: H3_RESOLUTION,
    data_layers: ["Population grid", "Existing businesses", "Demand anchors", "Licensing table"],
    area_names: AREAS.map((a) => ({ name: a.name, position: [a.lng, a.lat] as LngLat })),
  };
}

export function mockBusinessTypes(): BusinessType[] {
  return BUSINESSES.map((b) => ({
    id: b.id,
    name: b.name,
    short_name: b.short_name,
    kbli_code: b.kbli_code,
    competition_pattern: b.pattern,
    catchment_radius_m: b.catchment_radius_m,
    capital_min_idr: b.capital_min_idr,
    capital_max_idr: b.capital_max_idr,
    segment_label: b.segment_label,
  }));
}

export function mockAnchors(): AnchorPoint[] {
  return ANCHORS.map((a) => ({ id: a.id, name: a.name, type: a.type, position: [a.lng, a.lat] }));
}

export async function mockCellLayer(businessId: string): Promise<CellLayerResponse> {
  const grid = await getGrid();
  const b = business(businessId);
  const layer = grid.layers[b.id];
  return {
    city: CITY_ID,
    business_id: b.id,
    feasibility_threshold_pct: FEASIBILITY_THRESHOLD_PCT,
    cells: grid.cells.map((h3, i) => ({
      h3_index: h3,
      area_name: grid.area[i],
      feasibility: Math.round(layer.feasibility[i]),
      expected_count: Number(layer.expected[i].toFixed(2)),
      existing_count: layer.existing[i],
      gap: Number(layer.gap[i].toFixed(2)),
      eligible: layer.percentile[i] >= FEASIBILITY_THRESHOLD_PCT,
      confidence: confidenceFor(grid, i, b).level,
    })),
  };
}

export async function mockCompetitors(businessId: string): Promise<PoiPoint[]> {
  const grid = await getGrid();
  return grid.competitors[business(businessId).id];
}

export async function mockDossier(params: {
  h3_index: string;
  business_id: string;
  budget_idr: number;
  profile: UserProfile;
}): Promise<RecommendationItem | null> {
  const grid = await getGrid();
  const i = grid.index.get(params.h3_index);
  if (i === undefined) return null;
  return buildItem(grid, i, business(params.business_id), {
    rank: 0,
    profile: params.profile,
    budgetIdr: params.budget_idr,
  });
}

export async function mockMethodology(): Promise<MethodologyReport> {
  const grid = await getGrid();
  // Per-source shares are invented; only the merged total matches the fixture map.
  const rows: DataCoverageRow[] = BUSINESSES.map((b) => {
    const merged = grid.competitors[b.id].length;
    const rand = mulberry32(hashString(`coverage:${b.id}`));
    return {
      category: b.name,
      overture: Math.round(merged * (0.55 + rand() * 0.15)),
      foursquare: Math.round(merged * (0.6 + rand() * 0.18)),
      osm: Math.round(merged * (0.22 + rand() * 0.2)),
      merged,
    };
  });
  return {
    holdout: HOLDOUT_FIXTURE,
    coverage: { status: "fixture", rows },
    sources: DATA_SOURCES,
  };
}

/** Area names + centroid for the composer's "near …" parsing and the M3 jump list. */
export function findAreaByName(text: string): { name: string; position: LngLat } | null {
  const haystack = text.toLowerCase();
  let best: (typeof AREAS)[number] | null = null;
  for (const a of AREAS) {
    if (haystack.includes(a.name.toLowerCase()) && (!best || a.name.length > best.name.length)) best = a;
  }
  // Common short forms people type.
  if (!best && /\brungkut\b/.test(haystack)) best = AREAS.find((a) => a.name === "Kali Rungkut") ?? null;
  if (!best && /\bits\b/.test(haystack)) best = AREAS.find((a) => a.name === "Keputih") ?? null;
  return best ? { name: best.name, position: [best.lng, best.lat] } : null;
}

/* ----------------------------------------------------------- agent stream */

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException("Aborted", "AbortError"));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        reject(new DOMException("Aborted", "AbortError"));
      },
      { once: true },
    );
  });
}

interface StepOutput {
  summary: string;
  raw_output: Record<string, unknown>;
  map_action?: MapAction;
}

function budgetLabel(idr: number): string {
  return formatIdr(idr).replace("IDR ", "");
}

function templateSynthesis(
  parts: { text: string; step?: AgentStepEvent }[],
): AgentSynthesis {
  const citations: AgentSynthesis["citations"] = [];
  for (const p of parts) {
    if (p.step && !citations.some((c) => c.step_id === p.step!.step_id)) {
      citations.push({ step_id: p.step.step_id, label: p.step.tool });
    }
  }
  return {
    text: parts.map((p) => p.text).join(" "),
    citations,
    flagged_numbers: [],
    origin: "template",
  };
}

/**
 * Simulated SSE run. Emits the same `AgentStreamEvent` union the FastAPI
 * endpoint will stream, with artificial latency so the timeline and the map
 * choreography can be built and tuned against it.
 */
export async function* mockAgentStream(
  req: AgentRunRequest,
  signal?: AbortSignal,
): AsyncGenerator<AgentStreamEvent, void, void> {
  const grid = await getGrid();
  const runId = `run-${hashString(JSON.stringify(req) + Date.now()).toString(36)}`;
  let stepIndex = 0;
  const doneSteps: AgentStepEvent[] = [];

  async function* step(
    tool: AgentToolName,
    label: string,
    compute: () => StepOutput,
    latencyMs = 520,
  ): AsyncGenerator<AgentStreamEvent, AgentStepEvent, void> {
    stepIndex += 1;
    const base = { step_id: `${runId}-s${stepIndex}`, index: stepIndex, tool, label };
    yield { type: "step", data: { ...base, status: "running" } };
    const started = performance.now();
    const output = compute();
    await sleep(latencyMs + (hashString(base.step_id) % 260), signal);
    const done: AgentStepEvent = {
      ...base,
      status: "done",
      summary: output.summary,
      duration_ms: Math.round(performance.now() - started),
      raw_output: output.raw_output,
      map_action: output.map_action,
    };
    doneSteps.push(done);
    yield { type: "step", data: done };
    return done;
  }

  if (req.query_text?.includes("simulate:error")) {
    yield* step("get_city_profile", `get_city_profile(${CITY_NAME})`, () => ({
      summary: `${formatInt(grid.n)} H3 cells · 4 open data layers`,
      raw_output: { city: CITY_ID, cells: grid.n },
    }));
    yield { type: "error", data: { message: "The agent service did not respond (simulated failure)." } };
    return;
  }

  const baseResult = {
    run_id: runId,
    mode: req.mode,
    city: CITY_ID,
    request: req,
  };

  const cityStep = () =>
    step("get_city_profile", `get_city_profile(${CITY_NAME})`, () => ({
      summary: `${formatInt(grid.n)} H3 cells · 4 open data layers`,
      raw_output: {
        city: CITY_ID,
        h3_resolution: H3_RESOLUTION,
        cells: grid.n,
        population: grid.population,
        data_layers: ["population_grid", "existing_businesses", "demand_anchors", "licensing_table"],
      },
      map_action: { type: "fly_to", target: CITY_CENTER, zoom: CITY_ZOOM },
    }));

  const similarStep = (item: RecommendationItem) =>
    step(
      "get_similar_areas",
      `get_similar_areas(cell=${shortH3(item.h3_index)}, ${item.business_id})`,
      () => ({
        summary: `${item.comparable_areas.peer_count} peer areas avg ${formatDecimal(item.comparable_areas.peer_avg_existing)} vs ${item.scores.existing_count} actual`,
        raw_output: {
          cell: item.h3_index,
          business: item.business_id,
          expected_count: item.scores.expected_count,
          existing_count: item.scores.existing_count,
          gap: item.scores.gap,
          peers: item.comparable_areas.peer_cells.map((p) => ({
            h3_index: p.h3_index,
            area: p.area_name,
            existing: p.existing,
          })),
          factors: item.comparable_areas.top_factors,
        },
        map_action: {
          type: "show_peers",
          target: item.centroid,
          h3_cells: item.comparable_areas.peer_cells.map((p) => p.h3_index),
        },
      }),
    );

  const permitStep = (item: RecommendationItem) =>
    step("check_permit", `check_permit(KBLI ${item.permit.kbli_code})`, () => ({
      summary: `${item.permit.license_summary.split(" — ")[0]} · RDTR zoning not available`,
      raw_output: { ...item.permit },
    }));

  const breakEvenStep = (item: RecommendationItem) =>
    step(
      "required_customers",
      `required_customers(${item.business_id}, ${shortH3(item.h3_index)}, ${budgetLabel(item.break_even_defaults.initial_capital_idr)})`,
      () => {
        const perDay = requiredCustomersPerDay(item.break_even_defaults);
        const share = (perDay / item.break_even_defaults.catchment_population) * 100;
        return {
          summary: `${Math.ceil(perDay)} customers/day · ${formatPct(share, 2)} of ${formatInt(item.break_even_defaults.catchment_population)} residents`,
          raw_output: {
            required_customers_per_day: Number(perDay.toFixed(1)),
            share_of_catchment_pct: Number(share.toFixed(2)),
            inputs: item.break_even_defaults,
          },
        };
      },
    );

  /* ------------------------------------------------------ M3: inspect point */
  if (req.mode === "inspect_point") {
    const point = req.point ?? CITY_CENTER;
    const h3 = latLngToCell(point[1], point[0], H3_RESOLUTION);
    const i = grid.index.get(h3);
    if (i === undefined) {
      yield {
        type: "result",
        data: {
          ...baseResult,
          heatmap_business_id: null,
          recommendations: [],
          avoid: [],
          synthesis: null,
          inspected_point: { h3_index: h3, centroid: point, area_name: "Outside pilot area", in_coverage: false },
          empty: {
            reason: "That point is outside the Surabaya pilot grid, so there is no data to score it.",
            suggestions: ["Click a point inside the city boundary.", "Use “Jump to area” to start from a district."],
          },
        },
      };
      return;
    }
    const centroid: LngLat = [grid.lng[i], grid.lat[i]];
    const near = anchorsNear(grid, i, 1);

    yield* step("get_demand", `get_demand(cell=${shortH3(h3)})`, () => ({
      summary: `${formatInt(grid.layers.laundry.popCatch[i])} residents within 500 m · ${formatPct(grid.student[i] * 100, 0)} students & renters`,
      raw_output: {
        cell: h3,
        area: grid.area[i],
        residents_500m: Math.round(grid.layers.laundry.popCatch[i]),
        residents_800m: Math.round(grid.layers.pharmacy.popCatch[i]),
        student_renter_share_pct: Number((grid.student[i] * 100).toFixed(1)),
      },
      map_action: { type: "fly_to", target: centroid, zoom: 14.2 },
    }));

    yield* step("get_anchors", `get_anchors(cell=${shortH3(h3)}, radius=1km)`, () => {
      const total = Object.values(near).reduce((sum, list) => sum + list.length, 0);
      const parts = (Object.keys(near) as AnchorType[])
        .filter((t) => near[t].length > 0)
        .map((t) => `${near[t].length} ${near[t].length === 1 ? ANCHOR_TYPE_LABEL[t].one : ANCHOR_TYPE_LABEL[t].many}`);
      return {
        summary: total > 0 ? `${parts.join(" · ")} within 1 km` : "No major anchors within 1 km",
        raw_output: { cell: h3, radius_m: 1000, anchors: near },
      };
    });

    yield* step("get_competitors", `get_competitors(all, cell=${shortH3(h3)})`, () => {
      const counts = Object.fromEntries(BUSINESSES.map((b) => [b.id, grid.layers[b.id].existing[i]]));
      const total = Object.values(counts).reduce((sum, c) => sum + c, 0);
      return {
        summary: `${total} existing businesses across ${BUSINESSES.length} categories in catchment`,
        raw_output: { cell: h3, existing_by_business: counts },
      };
    });

    const ranked = BUSINESSES.map((b) => buildItem(grid, i, b, { rank: 0, profile: req.profile, budgetIdr: req.budget_idr }))
      .sort((a, c) => FIT_ORDER[a.user_fit.level] - FIT_ORDER[c.user_fit.level] || c.scores.gap - a.scores.gap);
    const positive = ranked.filter((r) => r.scores.gap > 0.25).slice(0, 5).map((r, k) => ({ ...r, rank: k + 1 }));
    const avoid: SaturatedItem[] = ranked
      .filter((r) => r.scores.gap < -0.75)
      .sort((a, c) => a.scores.gap - c.scores.gap)
      .slice(0, 3)
      .map((r) => ({
        id: `avoid:${r.id}`,
        business_id: r.business_id,
        business_name: r.business_name,
        area_name: r.area_name,
        h3_index: r.h3_index,
        centroid: r.centroid,
        expected_count: r.scores.expected_count,
        existing_count: r.scores.existing_count,
        gap: r.scores.gap,
        note: `${r.scores.existing_count} already operate where similar areas support about ${formatDecimal(r.scores.expected_count)}.`,
      }));

    const scoreStep = yield* step(
      "score_locations",
      `score_locations(point=${shortH3(h3)}, all business types)`,
      () => ({
        summary:
          positive.length > 0
            ? `${BUSINESSES.length} business types ranked · top gap ${formatSigned(positive[0].scores.gap)}`
            : `${BUSINESSES.length} business types ranked · no open gap at this point`,
        raw_output: {
          cell: h3,
          ranking: ranked.map((r) => ({
            business: r.business_id,
            feasibility: r.scores.feasibility,
            expected: r.scores.expected_count,
            existing: r.scores.existing_count,
            gap: r.scores.gap,
            user_fit: r.user_fit.level,
          })),
        },
        map_action:
          positive.length > 0
            ? { type: "highlight_cells", h3_cells: [h3], business_id: positive[0].business_id }
            : undefined,
      }),
    );

    if (positive.length === 0) {
      yield {
        type: "result",
        data: {
          ...baseResult,
          heatmap_business_id: ranked[0]?.business_id ?? null,
          recommendations: [],
          avoid,
          synthesis: null,
          inspected_point: { h3_index: h3, centroid, area_name: grid.area[i], in_coverage: true },
          empty: {
            reason: `Every business type we track is already at or above what similar areas support around ${grid.area[i]}.`,
            suggestions: [
              "Try a point a few blocks away — gaps change quickly between hexagons.",
              "Switch to Recommend mode to find the nearest open gap.",
            ],
          },
        },
      };
      return;
    }

    const top = positive[0];
    const permit = yield* permitStep(top);
    yield {
      type: "result",
      data: {
        ...baseResult,
        heatmap_business_id: top.business_id,
        recommendations: positive,
        avoid,
        inspected_point: { h3_index: h3, centroid, area_name: grid.area[i], in_coverage: true },
        synthesis: templateSynthesis([
          {
            text: `At this point in ${grid.area[i]}, ${top.business_name.toLowerCase()} shows the largest open gap: similar areas support about ${formatDecimal(top.scores.expected_count)}, and ${top.scores.existing_count} operate here (gap ${formatSigned(top.scores.gap)}).`,
            step: scoreStep,
          },
          {
            text: `Licensing for it is ${top.permit.license_summary.split(" — ")[0].toLowerCase()}; zoning could not be checked because RDTR data is not available.`,
            step: permit,
          },
          ...(avoid.length > 0
            ? [
                {
                  text: `${avoid[0].business_name} is the most crowded option here (gap ${formatSigned(avoid[0].gap)}).`,
                  step: scoreStep,
                },
              ]
            : []),
        ]),
      },
    };
    return;
  }

  /* ---------------------------------------------------- M1 / M2: city-wide */
  yield* cityStep();

  const home = req.home;
  const maxKm = req.max_distance_km ?? 3;
  const within = home
    ? (i: number) => distKm(grid.lat[i], grid.lng[i], home[1], home[0]) <= maxKm
    : undefined;

  const isFind = req.mode === "find_location";
  const scoped = isFind
    ? BUSINESSES.filter((b) => b.id === req.business_id)
    : BUSINESSES.filter((b) => b.capital_min_idr <= req.budget_idr);

  const pool: RecommendationItem[] = [];
  let evaluated = 0;
  for (const b of scoped) {
    const cellsInScope = within ? Array.from({ length: grid.n }, (_, i) => i).filter(within).length : grid.n;
    evaluated += cellsInScope;
    const picks = topCellsForBusiness(grid, b, {
      limit: isFind ? 5 : 2,
      minSepKm: isFind ? 1.5 : 1.2,
      within,
    });
    for (const i of picks) pool.push(buildItem(grid, i, b, { rank: 0, profile: req.profile, budgetIdr: req.budget_idr }));
  }
  pool.sort((a, c) => FIT_ORDER[a.user_fit.level] - FIT_ORDER[c.user_fit.level] || c.scores.gap - a.scores.gap);
  const recommendations = pool.slice(0, 5).map((r, k) => ({ ...r, rank: k + 1 }));
  // Mirrors `engine.mark_same_name`: a crowded spot named like a lead says it is a different spot.
  const avoid = (isFind ? [] : saturatedFor(grid, within)).map((a) => {
    const twin = recommendations.find((r) => r.business_id === a.business_id && r.area_name === a.area_name);
    if (!twin) return a;
    const km = Number(distKm(a.centroid[1], a.centroid[0], twin.centroid[1], twin.centroid[0]).toFixed(1));
    return { ...a, note: `${a.note} A different spot from #${twin.rank} in ${a.area_name}, ${km} km away.` };
  });

  const filters = {
    mode: req.mode,
    budget_idr: req.budget_idr,
    business: isFind ? req.business_id : "all within budget",
    home: home ?? null,
    max_distance_km: home ? maxKm : null,
    feasibility_threshold: `top ${100 - FEASIBILITY_THRESHOLD_PCT}% of city`,
  };

  const scoreLabel = isFind
    ? `score_locations(business=${req.business_id})`
    : `score_locations(budget=${budgetLabel(req.budget_idr)}${home ? `, radius=${maxKm}km` : ""})`;

  const scoreStep = yield* step(
    "score_locations",
    scoreLabel,
    () => ({
      summary:
        recommendations.length > 0
          ? `${formatInt(evaluated)} cell × business pairs scored · top gap ${formatSigned(recommendations[0].scores.gap)}`
          : `${formatInt(evaluated)} cell × business pairs scored · nothing passed the filters`,
      raw_output: {
        filters,
        business_types_in_budget: scoped.map((b) => b.id),
        evaluated_pairs: evaluated,
        top: recommendations.map((r) => ({
          rank: r.rank,
          business: r.business_id,
          area: r.area_name,
          h3_index: r.h3_index,
          feasibility: r.scores.feasibility,
          expected: r.scores.expected_count,
          existing: r.scores.existing_count,
          gap: r.scores.gap,
          user_fit: r.user_fit.level,
        })),
      },
      map_action:
        recommendations.length > 0
          ? {
              type: "highlight_cells",
              h3_cells: recommendations.map((r) => r.h3_index),
              business_id: recommendations[0].business_id,
            }
          : undefined,
    }),
    760,
  );

  if (recommendations.length === 0) {
    const cheapest = [...BUSINESSES].sort((a, c) => a.capital_min_idr - c.capital_min_idr)[0];
    const suggestions: string[] = [];
    if (!isFind && scoped.length === 0) {
      suggestions.push(
        `Raise the budget to at least ${formatIdr(cheapest.capital_min_idr)} — the lowest entry point (${cheapest.short_name}).`,
      );
    }
    if (home) suggestions.push(`Widen the distance from home beyond ${maxKm} km, or remove the home pin.`);
    if (isFind) suggestions.push("Try another business type — this one has no open gap in a high-feasibility area.");
    if (suggestions.length === 0) suggestions.push("Loosen a filter and run again.");
    yield {
      type: "result",
      data: {
        ...baseResult,
        heatmap_business_id: isFind ? (req.business_id ?? null) : null,
        recommendations: [],
        avoid,
        synthesis: null,
        empty: {
          reason:
            !isFind && scoped.length === 0
              ? `No tracked business type starts at ${formatIdr(req.budget_idr)} or less.`
              : "No area passed the feasibility, gap and distance filters.",
          suggestions,
        },
      },
    };
    return;
  }

  const top = recommendations[0];
  const similar = yield* similarStep(top);

  let saturatedStep: AgentStepEvent | undefined;
  if (!isFind) {
    saturatedStep = yield* step(
      "get_saturated",
      `get_saturated(${CITY_NAME}${home ? `, within ${maxKm}km` : ""})`,
      () => ({
        summary:
          avoid.length > 0
            ? `Most saturated: ${avoid[0].business_name} · ${avoid[0].area_name} (${formatSigned(avoid[0].gap)})`
            : "No strongly saturated business type in this area",
        raw_output: {
          saturated: avoid.map((a) => ({
            business: a.business_id,
            area: a.area_name,
            expected: a.expected_count,
            existing: a.existing_count,
            gap: a.gap,
          })),
        },
      }),
    );
  }

  const permit = yield* permitStep(top);
  const breakEven = yield* breakEvenStep(top);
  const perDay = requiredCustomersPerDay(top.break_even_defaults);

  yield {
    type: "result",
    data: {
      ...baseResult,
      heatmap_business_id: top.business_id,
      recommendations,
      avoid,
      synthesis: templateSynthesis([
        {
          text: `The strongest lead is ${top.business_name.toLowerCase()} in ${top.area_name}: ${top.comparable_areas.peer_count} similar areas average ${formatDecimal(top.comparable_areas.peer_avg_existing)} of them, and ${top.scores.existing_count} operate here (gap ${formatSigned(top.scores.gap)}).`,
          step: similar,
        },
        {
          text: `It sits in the top quarter of the city for feasibility (${top.scores.feasibility}/100).`,
          step: scoreStep,
        },
        {
          text: `To pay back ${formatIdr(top.break_even_defaults.initial_capital_idr)} in ${top.break_even_defaults.payback_months} months it needs about ${Math.ceil(perDay)} customers a day under the default assumptions.`,
          step: breakEven,
        },
        {
          text: `Licensing is ${top.permit.license_summary.split(" — ")[0].toLowerCase()}; zoning is unverified because RDTR data is not available.`,
          step: permit,
        },
        ...(saturatedStep && avoid.length > 0
          ? [
              {
                text: `Avoid ${avoid[0].business_name.toLowerCase()} around ${avoid[0].area_name} (gap ${formatSigned(avoid[0].gap)}).`,
                step: saturatedStep,
              },
            ]
          : []),
      ]),
    },
  };
}
