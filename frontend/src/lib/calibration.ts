import { requiredCustomers, type BreakEvenInputs } from "./breakEven.ts";
import { formatIdr, formatInt, formatSigned } from "./format.ts";
import { localizeBusinessName, localizeFitLabel, type Locale } from "./i18n.ts";
import { localizeSpecialRequirement } from "./i18nData.ts";
import { effectiveBasis, rankedGap } from "./ranking.ts";
import type {
  BlueprintSnapshot,
  BreakEvenOverrides,
  CalibrationResult,
  CalibrationVerdict,
  FieldFindings,
  PermitRiskLevel,
  RankingBasis,
  RecommendationItem,
} from "@/types/citylyst";

export const EMPTY_FIELD_FINDINGS: FieldFindings = {
  extra_unmapped_competitors: 0,
  closed_competitor_ids: [],
  actual_monthly_rent_idr: null,
  zoning_check: "unchecked",
  checked_items: [],
  notes: "",
};

/** Stable storage key for per-spot user overrides, field calibration, and shortlist entries. */
export function spotStorageKey(city: string, itemId: string): string {
  return `${city}:${itemId}`;
}

export function hasFieldChanges(findings: FieldFindings | undefined | null): boolean {
  if (!findings) return false;
  return (
    findings.extra_unmapped_competitors > 0 ||
    findings.closed_competitor_ids.length > 0 ||
    findings.actual_monthly_rent_idr !== null ||
    findings.zoning_check !== "unchecked" ||
    findings.checked_items.length > 0 ||
    findings.notes.trim().length > 0
  );
}

/** Merge default break-even assumptions with user slider edits and field-verified rent. */
export function mergeBreakEvenInputs(
  defaults: BreakEvenInputs,
  overrides?: BreakEvenOverrides | null,
  actualRentIdr?: number | null,
): BreakEvenInputs {
  const meta: Record<string, string> = { ...defaults.assumptions_meta };
  const merged: BreakEvenInputs = { ...defaults, assumptions_meta: meta };
  const keys: (keyof BreakEvenOverrides)[] = [
    "monthly_rent_idr",
    "avg_ticket_idr",
    "gross_margin_pct",
    "payback_months",
    "owner_income_idr",
  ];
  if (overrides) {
    for (const k of keys) {
      const val = overrides[k];
      if (val !== undefined && val !== null) {
        (merged as Record<string, unknown>)[k] = val;
        meta[k] = "user adjusted";
      }
    }
  }
  if (actualRentIdr !== undefined && actualRentIdr !== null) {
    merged.monthly_rent_idr = actualRentIdr;
    meta.monthly_rent_idr = "field verified";
  }
  return merged;
}

const VERDICT_LABEL: Record<Locale, Record<CalibrationVerdict, string>> = {
  en: {
    go: "Go — field numbers support moving forward",
    caution: "Proceed with caution — verify remaining items",
    reconsider: "Reconsider — field reality narrows or blocks this spot",
  },
  id: {
    go: "Layak Lanjut — fakta lapangan mendukung",
    caution: "Lanjut dengan Catatan — cek risiko tersisa",
    reconsider: "Pertimbangkan Ulang — celah tertutup atau terkendala",
  },
};

/**
 * Pure deterministic client-side mirror of `backend/app/engine.py:calibrate_spot`.
 * Gives 0 ms recalculation as the user enters field findings; live mode can also
 * request a verified LLM summary from `POST /cities/{city}/calibrate`.
 */
export function computeCalibration(
  item: RecommendationItem,
  findings: FieldFindings,
  overrides?: BreakEvenOverrides | null,
  runBasis?: RankingBasis,
  locale: Locale = "en",
): CalibrationResult {
  const isId = locale === "id";
  const basis = effectiveBasis(item, runBasis);
  const spread = item.scores.peer_spread;
  const rawExisting = Math.round(item.scores.existing_count);
  const closedCount = Math.min(rawExisting, new Set(findings.closed_competitor_ids).size);
  const extra = Math.max(0, Math.round(findings.extra_unmapped_competitors));
  const adjustedExisting = Math.max(0, rawExisting - closedCount + extra);

  const expected = item.scores.expected_count;
  const rawGap = Number(item.scores.gap.toFixed(2));
  const adjustedGap = Number((expected - adjustedExisting).toFixed(2));
  const adjMedian = spread ? Number((spread.median - adjustedExisting).toFixed(2)) : null;
  const adjQ25 = spread ? Number((spread.q25 - adjustedExisting).toFixed(2)) : null;
  const rawRanked = Number(rankedGap(item, basis).toFixed(2));
  const adjustedRanked =
    basis === "conservative" && adjQ25 !== null
      ? adjQ25
      : basis === "median" && adjMedian !== null
        ? adjMedian
        : adjustedGap;

  const effectiveBe = mergeBreakEvenInputs(item.break_even_defaults, overrides, findings.actual_monthly_rent_idr);
  const rawBe = requiredCustomers(item.break_even_defaults);
  const adjBe = requiredCustomers(effectiveBe);
  const rawPerDay = Math.ceil(rawBe.perDay);
  const adjPerDay = Math.ceil(adjBe.perDay);
  const pop = Math.round(effectiveBe.catchment_population);
  const adjShare = pop > 0 ? Number(((adjPerDay / pop) * 100).toFixed(2)) : null;

  const reasons: string[] = [];
  let blockers = 0;
  let cautions = 0;

  if (findings.zoning_check === "restricted") {
    blockers += 1;
    reasons.push(
      isId
        ? "Zonasi RDTR tercatat terbatas/dilarang di GISTARU — jangan menandatangani sewa sebelum ada kejelasan izin."
        : "GISTARU zoning check marked this spot as restricted — do not sign a lease without formal clearance.",
    );
  } else if (findings.zoning_check === "allowed") {
    reasons.push(
      isId
        ? "Zonasi RDTR sudah dikonfirmasi diizinkan melalui cek lapangan/GISTARU."
        : "RDTR zoning confirmed as allowed during field verification.",
    );
  } else {
    cautions += 1;
    reasons.push(
      isId
        ? "Zonasi RDTR di GISTARU belum dikonfirmasi."
        : "RDTR zoning on GISTARU has not been confirmed yet.",
    );
  }

  if (extra > 0 || closedCount > 0) {
    if (adjustedRanked <= 0) {
      blockers += 1;
      reasons.push(
        isId
          ? `Setelah temuan lapangan (${adjustedExisting} pesaing aktif vs ${rawExisting} di peta), celah turun dari ${formatSigned(rawRanked)} menjadi ${formatSigned(adjustedRanked)} — pasar sudah terpenuhi.`
          : `With field count (${adjustedExisting} active rivals vs ${rawExisting} mapped), the gap shifts from ${formatSigned(rawRanked)} to ${formatSigned(adjustedRanked)} — supply now meets or exceeds peer areas.`,
      );
    } else if (adjustedRanked < 0.75) {
      cautions += 1;
      reasons.push(
        isId
          ? `Setelah koreksi lapangan (${adjustedExisting} pesaing aktif), celah menyempit dari ${formatSigned(rawRanked)} menjadi ${formatSigned(adjustedRanked)} (margin tipis).`
          : `After field adjustments (${adjustedExisting} active rivals), the gap narrows from ${formatSigned(rawRanked)} to ${formatSigned(adjustedRanked)} (thin margin).`,
      );
    } else {
      reasons.push(
        isId
          ? `Dengan ${adjustedExisting} pesaing aktif di lapangan, celah masih terbuka sebesar ${formatSigned(adjustedRanked)} dibanding area pembanding.`
          : `With ${adjustedExisting} active rivals on the ground, an open gap of ${formatSigned(adjustedRanked)} still holds against similar areas.`,
      );
    }
  } else if (adjustedRanked <= 0) {
    blockers += 1;
    reasons.push(
      isId
        ? `Celah pasokan saat ini ${formatSigned(adjustedRanked)} (sudah di atas atau sama dengan rata-rata area mirip).`
        : `Current supply gap is ${formatSigned(adjustedRanked)} (at or above similar areas).`,
    );
  } else if (adjustedRanked < 0.75) {
    cautions += 1;
    reasons.push(
      isId
        ? `Celah awal ${formatSigned(adjustedRanked)} cukup tipis — 1 pesaing rumahan tak terdata bisa langsung menutupnya.`
        : `Initial gap of ${formatSigned(adjustedRanked)} is thin — even 1 unmapped local rival could close it.`,
    );
  }

  if (effectiveBe.monthly_rent_idr !== item.break_even_defaults.monthly_rent_idr || adjPerDay !== rawPerDay) {
    reasons.push(
      isId
        ? `Dengan sewa ${formatIdr(effectiveBe.monthly_rent_idr)}/bln, target balik modal berubah dari ${rawPerDay} menjadi ${adjPerDay} pelanggan/hari` +
            (adjShare !== null ? ` (${adjShare.toFixed(2)}% dari ${formatInt(pop)} penduduk sekitar).` : ".")
        : `At ${formatIdr(effectiveBe.monthly_rent_idr)}/mo rent, break-even shifts from ${rawPerDay} to ${adjPerDay} customers/day` +
            (adjShare !== null ? ` (${adjShare.toFixed(2)}% of ${formatInt(pop)} nearby residents).` : "."),
    );
  }

  if (adjShare !== null && adjShare > 4.0) {
    blockers += 1;
    reasons.push(
      isId
        ? `Target ${adjPerDay} pelanggan/hari (${adjShare.toFixed(2)}% penduduk radius ${Math.round(item.catchment_radius_m)} m) terlalu berat untuk UMKM baru.`
        : `Needing ${adjPerDay} customers/day (${adjShare.toFixed(2)}% of residents within ${Math.round(item.catchment_radius_m)} m) is steep for a new MSME.`,
    );
  } else if (adjShare !== null && adjShare > 2.0) {
    cautions += 1;
    reasons.push(
      isId
        ? `Target ${adjPerDay} pelanggan/hari (${adjShare.toFixed(2)}% penduduk sekitar) butuh lokasi pinggir jalan utama atau harga/margin lebih sehat.`
        : `Target of ${adjPerDay} customers/day (${adjShare.toFixed(2)}% of nearby residents) needs strong street visibility or tighter costs.`,
    );
  }

  if (item.user_fit.level !== "good_fit") {
    cautions += 1;
    reasons.push(
      isId
        ? `Kecocokan profil masih “${localizeFitLabel(item.user_fit.level, item.user_fit.basis, "id")}” — perhatikan syarat keahlian, waktu, atau izin khusus.`
        : `Personal fit is ${item.user_fit.level.replace("_", " ")} — account for skill, time, or licensing conditions.`,
    );
  }

  const verdict: CalibrationVerdict = blockers > 0 ? "reconsider" : cautions > 0 ? "caution" : "go";
  const label = VERDICT_LABEL[locale][verdict];
  const displayName = localizeBusinessName(item.business_id, item.business_name, locale);
  const synthText = isId
    ? `Hasil kalibrasi lapangan untuk ${displayName} di ${item.area_name}: ${label}. ` +
      `Dengan ${adjustedExisting} pesaing aktif (awal ${rawExisting} di peta, +${extra} rumahan, −${closedCount} tutup) ` +
      `dibanding angka wajar ${expected.toFixed(1)}, celah terkoreksi menjadi ${formatSigned(adjustedRanked)}. ` +
      `Dengan sewa ${formatIdr(effectiveBe.monthly_rent_idr)}/bulan, usaha ini butuh sekitar ${adjPerDay} pelanggan/hari` +
      (adjShare !== null ? ` (${adjShare.toFixed(2)}% dari ${formatInt(pop)} penduduk sekitar).` : ".")
    : `Field calibration for ${displayName} in ${item.area_name}: ${label}. ` +
      `With ${adjustedExisting} active competitors (${rawExisting} mapped, +${extra} unmapped, −${closedCount} closed) ` +
      `against ${expected.toFixed(1)} expected in similar areas, the adjusted gap is ${formatSigned(adjustedRanked)}. ` +
      `At ${formatIdr(effectiveBe.monthly_rent_idr)}/month rent, this requires about ${adjPerDay} customers per day` +
      (adjShare !== null ? ` (${adjShare.toFixed(2)}% of ${formatInt(pop)} nearby residents).` : ".");

  return {
    h3_index: item.h3_index,
    business_id: item.business_id,
    area_name: item.area_name,
    raw_existing: rawExisting,
    closed_mapped_count: closedCount,
    extra_unmapped_competitors: extra,
    adjusted_existing: adjustedExisting,
    expected_count: Number(expected.toFixed(2)),
    raw_gap: rawGap,
    adjusted_gap: adjustedGap,
    ranking_basis: basis,
    raw_ranked_gap: rawRanked,
    adjusted_ranked_gap: adjustedRanked,
    adjusted_gap_median: adjMedian,
    adjusted_gap_q25: adjQ25,
    effective_rent_idr: effectiveBe.monthly_rent_idr,
    raw_customers_per_day: rawPerDay,
    adjusted_customers_per_day: adjPerDay,
    catchment_population: pop,
    adjusted_share_pct: adjShare,
    zoning_check: findings.zoning_check,
    verdict,
    verdict_label: label,
    reasons,
    synthesis: {
      text: synthText,
      citations: [{ step_id: "calibration", label: isId ? "Hitungan kalibrasi lapangan" : "Field calibration math" }],
      flagged_numbers: [],
      origin: "template",
    },
  };
}

export interface LaunchPhase {
  window: string;
  title: string;
  steps: string[];
}

const OSS_STEP_BY_RISK: Record<Locale, Record<PermitRiskLevel, string>> = {
  en: {
    low: "Register NIB (Nomor Induk Berusaha) on oss.go.id under KBLI — low-risk tier issues NIB immediately as your operating permit.",
    medium_low:
      "Register NIB on oss.go.id and sign the self-declared Standard Certificate (Sertifikat Standar pernyataan mandiri).",
    medium_high:
      "Register NIB on oss.go.id and complete regional/agency verification for your Standard Certificate before opening doors.",
    high: "Register NIB on oss.go.id and obtain full verified business license approval (Izin) prior to commercial operation.",
  },
  id: {
    low: "Daftarkan NIB (Nomor Induk Berusaha) di oss.go.id sesuai KBLI — untuk risiko rendah, NIB langsung terbit sekaligus berlaku sebagai izin usaha.",
    medium_low:
      "Daftarkan NIB di oss.go.id dan tandatangani Sertifikat Standar pernyataan mandiri secara daring.",
    medium_high:
      "Daftarkan NIB di oss.go.id dan selesaikan verifikasi Sertifikat Standar oleh dinas/instansi terkait sebelum resmi buka.",
    high: "Daftarkan NIB di oss.go.id dan urus persetujuan Izin usaha penuh terverifikasi sebelum beroperasi komersial.",
  },
};

/** Build a concrete 30-day Indonesia MSME field + OSS-RBA launch roadmap tailored to the spot. */
export function buildLaunchRoadmap(
  item: RecommendationItem,
  customersPerDay: number,
  calibration?: CalibrationResult | null,
  locale: Locale = "en",
): LaunchPhase[] {
  const isId = locale === "id";
  const radius = Math.round(item.catchment_radius_m);
  const zoningDone = calibration?.zoning_check === "allowed";
  const permitSteps = isId
    ? [
        `Siapkan KTP, NPWP, email aktif, dan bukti sewa/kepemilikan tempat untuk KBLI ${item.permit.kbli_code} (${item.permit.kbli_title}).`,
        OSS_STEP_BY_RISK.id[item.permit.risk_level],
        ...item.permit.special_requirements.map(
          (r) => `Syarat khusus: ${localizeSpecialRequirement(r.text, "id")}`,
        ),
      ]
    : [
        `Prepare KTP, NPWP, active email, and lease/ownership proof for KBLI ${item.permit.kbli_code} (${item.permit.kbli_title}).`,
        OSS_STEP_BY_RISK.en[item.permit.risk_level],
        ...item.permit.special_requirements.map((r) => `Special requirement: ${r.text}`),
      ];

  if (isId) {
    return [
      {
        window: "Hari 1–7",
        title: "Survei lapangan & cek lokasi sewa",
        steps: [
          `Susuri radius ${radius} m di sekitar ${item.area_name} pada jam sibuk hari kerja dan akhir pekan untuk menghitung pesaing rumahan yang belum ada di peta.`,
          zoningDone
            ? "Zonasi RDTR sudah dikonfirmasi diizinkan — simpan tangkapan layar cek GISTARU bersama dokumen sewa."
            : `Periksa kesesuaian zonasi lahan di GISTARU (${item.permit.gistaru_url}) sebelum membayar uang muka sewa.`,
          "Bandingkan penawaran dari 2–3 kios/ruko sekitar, cek pasokan air, daya listrik, saluran pembuangan, dan parkir motor.",
        ],
      },
      {
        window: "Hari 8–16",
        title: `Perizinan OSS-RBA Indonesia (KBLI ${item.permit.kbli_code})`,
        steps: permitSteps,
      },
      {
        window: "Hari 17–30",
        title: "Persiapan tempat, dana cadangan & soft launch",
        steps: [
          "Sisihkan minimal 2–3 bulan biaya sewa dan operasional sebagai dana cadangan sebelum membelanjakan anggaran renovasi.",
          `Pantau jumlah pelanggan harian terhadap target balik modal sebesar ${customersPerDay} pelanggan/hari (ini target impas, bukan ramalan omzet).`,
          "Buka secara bertahap dengan papan nama yang jelas, daftarkan Google Business Profile, dan buat promo pembukaan menyasar titik ramai terdekat.",
        ],
      },
    ];
  }

  return [
    {
      window: "Days 1–7",
      title: "Ground-truth survey & lease check",
      steps: [
        `Walk the ${radius} m radius around ${item.area_name} during both weekday peak and weekend hours to count unmapped home-based rivals.`,
        zoningDone
          ? "RDTR zoning already confirmed as allowed — keep a screenshot of your GISTARU check with the lease file."
          : `Check parcel zoning compatibility on GISTARU (${item.permit.gistaru_url}) before paying any deposit.`,
        "Compare quotes from 2–3 nearby kiosks/ruko, verifying water, electricity capacity, drainage, and motorbike parking.",
      ],
    },
    {
      window: "Days 8–16",
      title: `Indonesia OSS-RBA licensing (KBLI ${item.permit.kbli_code})`,
      steps: permitSteps,
    },
    {
      window: "Days 17–30",
      title: "Setup, cash buffer & soft launch",
      steps: [
        "Reserve at least 2–3 months of rent and operating costs as working-capital buffer before spending on fit-out.",
        `Track daily customer count against your reverse break-even benchmark of ${customersPerDay} customers/day (this is a target, not a forecast).`,
        "Launch locally with neighborhood signage, Google Business Profile listing, and intro promos targeting nearby demand anchors.",
      ],
    },
  ];
}

/* ------------------------------------------------------------------ Blueprint snapshot storage */
const BLUEPRINT_PREFIX = "citylyst.blueprint.";
const BLUEPRINT_LATEST_KEY = "citylyst.blueprint.latest";

export function saveBlueprintSnapshot(snapshot: BlueprintSnapshot): string {
  try {
    const raw = JSON.stringify(snapshot);
    window.localStorage.setItem(`${BLUEPRINT_PREFIX}${snapshot.id}`, raw);
    window.localStorage.setItem(BLUEPRINT_LATEST_KEY, snapshot.id);
  } catch {
    // Storage quota or private mode: caller still navigates and handles missing state gracefully.
  }
  return snapshot.id;
}

export function loadBlueprintSnapshot(id?: string | null): BlueprintSnapshot | null {
  try {
    const targetId = id || window.localStorage.getItem(BLUEPRINT_LATEST_KEY);
    if (!targetId) return null;
    const raw = window.localStorage.getItem(`${BLUEPRINT_PREFIX}${targetId}`);
    if (!raw) return null;
    return JSON.parse(raw) as BlueprintSnapshot;
  } catch {
    return null;
  }
}
