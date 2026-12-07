"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, CheckSquare, Printer, ShieldCheck, Square } from "lucide-react";
import { Button, FixtureBadge, MonoLabel, SourceTag, cx } from "@/components/blueprint/primitives";
import { BrandMark, LocaleToggle } from "@/components/layout/TopNav";
import { requiredCustomers } from "@/lib/breakEven";
import {
  buildLaunchRoadmap,
  computeCalibration,
  hasFieldChanges,
  loadBlueprintSnapshot,
  mergeBreakEvenInputs,
} from "@/lib/calibration";
import { computeFinancialStress } from "@/lib/financialStress";
import { formatDecimal, formatDistance, formatIdr, formatInt, formatPct, formatSigned } from "@/lib/format";
import { loadSavedLocale } from "@/lib/i18n";
import {
  localizeChecklistItem,
  localizeFactor,
  localizeRankingBasisName,
  localizeSourceLicense,
} from "@/lib/i18nData";
import { effectiveBasis, rankedGap } from "@/lib/ranking";
import { useI18n } from "@/lib/useI18n";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import { ShareSpotButton } from "./ShareSpotButton";
import type { BlueprintSnapshot, Locale, PermitRiskLevel } from "@/types/citylyst";

const RISK_COPY: Record<Locale, Record<PermitRiskLevel, string>> = {
  en: {
    low: "Low risk · NIB only",
    medium_low: "Medium-low · NIB + self-declared standard",
    medium_high: "Medium-high · NIB + verified standard",
    high: "High risk · NIB + full operating permit",
  },
  id: {
    low: "Risiko rendah · cukup NIB",
    medium_low: "Menengah rendah · NIB + standar mandiri",
    medium_high: "Menengah tinggi · NIB + standar terverifikasi",
    high: "Risiko tinggi · NIB + izin usaha penuh",
  },
};

export function BlueprintDocument() {
  const searchParams = useSearchParams();
  const id = searchParams.get("id");
  const { locale, t, bi, bizName } = useI18n();
  const [snapshot, setSnapshot] = useState<BlueprintSnapshot | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const saved = loadSavedLocale();
    if (saved !== useWorkspaceStore.getState().locale) {
      useWorkspaceStore.setState({ locale: saved });
      if (typeof document !== "undefined") document.documentElement.lang = saved;
    }
    setSnapshot(loadBlueprintSnapshot(id));
    setLoaded(true);
  }, [id]);

  if (!loaded) {
    return (
      <div className="bp-grid flex min-h-dvh items-center justify-center bg-canvas p-6">
        <p className="mono-label bp-pulse text-ink-3">
          {bi("Preparing Launch Blueprint…", "Menyiapkan Blueprint Peluncuran…")}
        </p>
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div className="bp-grid flex min-h-dvh flex-col items-center justify-center bg-canvas p-6 text-center">
        <div className="max-w-md border border-strong bg-surface p-6">
          <div className="mb-3 flex items-center justify-between gap-2">
            <MonoLabel tone="signal">{bi("No blueprint snapshot found", "Belum ada blueprint tersimpan")}</MonoLabel>
            <LocaleToggle />
          </div>
          <h1 className="mt-2 text-[20px] font-semibold text-ink">
            {bi("Open a spot first to export its Blueprint", "Buka lokasi terlebih dahulu untuk mencetak Blueprint")}
          </h1>
          <p className="mt-2 text-[13px] leading-relaxed text-ink-2">
            {bi(
              <>
                Select any recommendation in the workspace or your Shortlist, optionally enter field verification
                findings, then click <strong>Print</strong>.
              </>,
              <>
                Pilih salah satu rekomendasi di peta atau Daftar Simpanan, masukkan temuan survei lapangan bila ada,
                lalu klik <strong>Cetak</strong>.
              </>,
            )}
          </p>
          <div className="mt-4">
            <Link
              href="/explore"
              className="inline-flex h-9 items-center gap-1.5 rounded-bp border border-strong bg-signal px-3.5 text-[13px] font-medium text-ink hover:bg-signal-dark hover:text-surface"
            >
              <ArrowLeft aria-hidden size={14} />
              {bi("Return to workspace", "Kembali ke peta")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const { item, fieldContext, fieldFindings, breakEvenOverrides, capitalAllocation, discussionTakeaways } = snapshot;
  const calibration =
    snapshot.calibration && snapshot.calibration.synthesis.origin === "llm"
      ? snapshot.calibration
      : hasFieldChanges(fieldFindings) && fieldFindings
        ? computeCalibration(item, fieldFindings, breakEvenOverrides, snapshot.rankingBasis, locale)
        : snapshot.calibration;

  const basis = effectiveBasis(item, snapshot.rankingBasis);
  const rawGap = rankedGap(item, basis);
  const effectiveBe = mergeBreakEvenInputs(
    item.break_even_defaults,
    breakEvenOverrides,
    fieldFindings?.actual_monthly_rent_idr,
  );
  const beRes = requiredCustomers(effectiveBe);
  const stress = computeFinancialStress(effectiveBe, item.business_id, capitalAllocation);
  const perDay = Math.ceil(beRes.perDay);
  const hasResidents = effectiveBe.catchment_population > 0;
  const roadmap = buildLaunchRoadmap(item, perDay, calibration, locale);
  const generatedDate = new Date(snapshot.createdAt).toLocaleDateString(locale === "id" ? "id-ID" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
  const displayName = bizName(item.business_id, item.business_name);
  const checkedSet = new Set(fieldFindings?.checked_items ?? []);
  const closedSet = new Set(fieldFindings?.closed_competitor_ids ?? []);

  const allocStatusLabel =
    stress.allocation.status === "healthy"
      ? bi("healthy", "sehat")
      : stress.allocation.status === "tight"
        ? bi("tight", "tipis")
        : bi("underfunded", "kurang modal");

  return (
    <div className="min-h-dvh bg-canvas pb-12 text-ink print:bg-white print:pb-0">
      {/* Screen-only action bar */}
      <div className="sticky top-0 z-30 border-b border-hairline bg-surface px-4 py-2.5 print:hidden">
        <div className="mx-auto flex max-w-[820px] flex-wrap items-center gap-2">
          <Link
            href="/explore"
            className="inline-flex h-8 items-center gap-1.5 rounded-bp border border-hairline bg-surface px-2.5 text-[12.5px] font-medium text-ink-2 hover:border-strong hover:text-ink"
          >
            <ArrowLeft aria-hidden size={13} />
            {t("bp.back")}
          </Link>
          <p className="hidden text-[12px] text-ink-3 sm:block">
            {bi("2-page A4 layout · Choose “Save as PDF” in the print dialog", "Tata letak A4 2 halaman · Pilih “Simpan sebagai PDF” saat mencetak")}
          </p>
          <div className="ml-auto flex items-center gap-2">
            <LocaleToggle />
            <ShareSpotButton item={item} cityId={snapshot.city} />
            <Button size="sm" variant="primary" onClick={() => window.print()}>
              <Printer aria-hidden size={13} strokeWidth={1.75} />
              {t("bp.print")}
            </Button>
          </div>
        </div>
      </div>

      <main className="mx-auto mt-6 max-w-[820px] space-y-6 px-4 print:mt-0 print:max-w-none print:space-y-0 print:px-0">
        {/* ============================================================ PAGE 1 */}
        <article className="bp-page-break border border-strong bg-surface p-6 shadow-float print:border-0 print:p-0 print:shadow-none">
          {/* Masthead */}
          <header className="flex flex-wrap items-start justify-between gap-3 border-b-2 border-strong pb-3">
            <div className="flex items-center gap-2.5">
              <BrandMark size={24} />
              <div>
                <p className="text-[14px] font-bold tracking-[0.06em] text-ink">CITYLYST</p>
                <p className="mono-label text-ink-3">
                  {bi("Survey & 30-Day Launch Blueprint · Page 1 of 2", "Blueprint Survei & Peluncuran 30 Hari · Halaman 1 dari 2")}
                </p>
              </div>
            </div>
            <div className="text-right font-mono text-[10.5px] text-ink-2">
              <div className="flex items-center justify-end gap-2">
                {snapshot.isFixture && <FixtureBadge locale={locale} />}
                <span>{bi("Generated", "Dibuat")} {generatedDate}</span>
              </div>
              <p className="mt-0.5 text-ink-3">
                {snapshot.cityLabel} · H3 {item.h3_index}
              </p>
              <p className="text-ink-3">
                {bi("Coords:", "Koordinat:")} {item.centroid[1].toFixed(5)}, {item.centroid[0].toFixed(5)}
              </p>
            </div>
          </header>

          {/* Spot Title + Decision Status */}
          <section className="mt-4 flex flex-wrap items-start justify-between gap-4">
            <div>
              <MonoLabel tone="signal">{bi("Candidate business & neighborhood", "Kandidat usaha & lingkungan")}</MonoLabel>
              <h1 className="mt-0.5 text-[24px] font-bold leading-tight tracking-tight text-ink">
                {displayName} — {item.area_name}
              </h1>
              <p className="mt-1 text-[13px] text-ink-2">
                {bi("Catchment radius", "Radius jangkauan")} {formatDistance(item.catchment_radius_m)} ·{" "}
                {bi("Pattern:", "Pola:")}{" "}
                {item.competition_pattern === "clustered"
                  ? bi("Thrives in busy hubs", "Tumbuh di pusat ramai")
                  : bi("Less rivalry is better", "Lebih sepi pesaing lebih baik")}{" "}
                · KBLI <span className="font-mono font-medium text-ink">{item.permit.kbli_code}</span>
              </p>
            </div>
            <div
              className={cx(
                "border px-3 py-2 text-right",
                calibration
                  ? calibration.verdict === "go"
                    ? "border-fit bg-fit/10"
                    : calibration.verdict === "reconsider"
                      ? "border-avoid bg-avoid/10"
                      : "border-warn bg-warn/10"
                  : "border-strong bg-canvas",
              )}
            >
              <p className="mono-label text-[9.5px] text-ink-3">{bi("Decision status", "Status keputusan")}</p>
              <p className="mt-0.5 font-mono text-[14px] font-bold uppercase text-ink">
                {calibration
                  ? calibration.verdict === "reconsider"
                    ? bi("RECONSIDER", "PERTIMBANGKAN ULANG")
                    : calibration.verdict === "go"
                      ? bi("GO · VERIFIED", "LANJUT · TERVERIFIKASI")
                      : bi("CAUTION", "HATI-HATI")
                  : bi("PRE-SURVEY LEAD", "PELUANG PRA-SURVEI")}
              </p>
            </div>
          </section>

          {calibration && (
            <section className="bp-avoid-break mt-3 border-l-2 border-strong bg-canvas px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <MonoLabel tone="ink">{bi("Field calibration summary", "Ringkasan kalibrasi lapangan")}</MonoLabel>
                <span className="mono-label inline-flex items-center gap-1 text-fit">
                  <ShieldCheck aria-hidden size={11} />
                  {calibration.synthesis.origin === "llm"
                    ? bi("Numbers verified", "Angka terverifikasi")
                    : bi("Direct from math", "Hitungan langsung")}
                </span>
              </div>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink">{calibration.synthesis.text}</p>
            </section>
          )}

          {/* Score & Peer Benchmark Table */}
          <section className="bp-avoid-break mt-5">
            <h2 className="mono-label border-b border-hairline pb-1 text-ink">
              {bi("1. Spatial opportunity & calibration math", "1. Peluang spasial & hitungan kalibrasi")}
            </h2>
            <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="border border-hairline bg-canvas p-2.5">
                <p className="mono-label text-[9.5px] text-ink-3">{bi("Demand (Feasibility)", "Permintaan lokal")}</p>
                <p className="mt-1 font-mono text-[20px] font-bold text-ink">{item.scores.feasibility}/100</p>
                <p className="font-mono text-[10px] text-ink-3">
                  {bi(
                    `Top ${100 - item.scores.feasibility_percentile}% of city`,
                    `${100 - item.scores.feasibility_percentile}% teratas kota`,
                  )}
                </p>
              </div>
              <div className="border border-hairline bg-canvas p-2.5">
                <p className="mono-label text-[9.5px] text-ink-3">{bi("Peer benchmark", "Patokan area mirip")}</p>
                <p className="mt-1 font-mono text-[20px] font-bold text-ink">
                  {formatDecimal(item.scores.expected_count)}
                </p>
                <p className="font-mono text-[10px] text-ink-3">
                  {bi(
                    `avg of ${item.comparable_areas.peer_count} similar areas`,
                    `rata-rata ${item.comparable_areas.peer_count} area mirip`,
                  )}
                </p>
              </div>
              <div className="border border-hairline bg-canvas p-2.5">
                <p className="mono-label text-[9.5px] text-ink-3">{bi("Existing rivals", "Pesaing tercatat")}</p>
                <p className="mt-1 font-mono text-[20px] font-bold text-ink">
                  {calibration ? calibration.adjusted_existing : item.scores.existing_count}
                </p>
                <p className="font-mono text-[10px] text-ink-3">
                  {calibration
                    ? bi(
                        `mapped ${calibration.raw_existing} (+${calibration.extra_unmapped_competitors} / −${calibration.closed_mapped_count})`,
                        `di peta ${calibration.raw_existing} (+${calibration.extra_unmapped_competitors} / −${calibration.closed_mapped_count})`,
                      )
                    : bi("mapped in open data", "tercatat di data terbuka")}
                </p>
              </div>
              <div className="border border-strong bg-signal-soft p-2.5">
                <p className="mono-label text-[9.5px] text-ink-3">
                  {calibration ? bi("Calibrated gap", "Ruang terkalibrasi") : bi("Estimated gap", "Perkiraan ruang buka")}
                </p>
                <p className="mt-1 font-mono text-[20px] font-bold text-ink">
                  {formatSigned(calibration ? calibration.adjusted_ranked_gap : rawGap)}
                </p>
                <p className="font-mono text-[10px] text-ink-3">
                  {calibration
                    ? `${bi("raw", "awal")} ${formatSigned(rawGap)}`
                    : `${bi("basis:", "dasar:")} ${localizeRankingBasisName(basis, locale)}`}
                </p>
              </div>
            </div>

            {item.comparable_areas.top_factors.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-2 text-[11.5px] text-ink-2">
                <span className="mono-label text-ink-3">{bi("Top demand drivers:", "Faktor pendorong utama:")}</span>
                {item.comparable_areas.top_factors.slice(0, 4).map((f) => {
                  const lf = localizeFactor(f.factor, f.value_label, locale);
                  return (
                    <span key={f.factor} className="rounded-[2px] border border-hairline bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink">
                      {lf.factor}: {lf.valueLabel} ({f.weight_pct}%)
                    </span>
                  );
                })}
              </div>
            )}
          </section>

          {/* Reverse Break-Even Table */}
          <section className="bp-avoid-break mt-5">
            <h2 className="mono-label border-b border-hairline pb-1 text-ink">
              {bi(
                "2. Reverse break-even target (not a revenue forecast)",
                "2. Target titik impas balik modal (bukan ramalan omzet)",
              )}
            </h2>
            <div className="mt-2 grid gap-3 sm:grid-cols-[200px_1fr]">
              <div className="border border-strong bg-canvas p-3">
                <p className="mono-label text-[9.5px] text-ink-3">{bi("Required volume", "Volume minimal")}</p>
                <p className="mt-1 font-mono text-[30px] font-bold leading-none text-ink">{formatInt(perDay)}</p>
                <p className="mt-0.5 text-[12px] text-ink-2">{bi("customers / open day", "pelanggan / hari buka")}</p>
                <p className="mt-2 text-[11.5px] leading-snug text-ink-2">
                  {hasResidents
                    ? bi(
                        `${formatPct(beRes.sharePct, 2)} of ${formatInt(effectiveBe.catchment_population)} nearby residents`,
                        `${formatPct(beRes.sharePct, 2)} dari ${formatInt(effectiveBe.catchment_population)} warga sekitar`,
                      )
                    : bi(
                        "No residents mapped — relies on worker or passing traffic",
                        "Tidak ada warga tercatat — mengandalkan pekerja atau lalu-lalang",
                      )}
                </p>
              </div>
              <table className="w-full border-collapse text-[12px]">
                <tbody className="divide-y divide-hairline">
                  {[
                    { label: bi("Starting capital", "Modal awal"), val: formatIdr(effectiveBe.initial_capital_idr), src: effectiveBe.assumptions_meta.initial_capital_idr },
                    { label: bi("Monthly rent", "Sewa tempat / bulan"), val: formatIdr(effectiveBe.monthly_rent_idr), src: effectiveBe.assumptions_meta.monthly_rent_idr },
                    { label: bi("Other monthly costs", "Biaya operasional lain"), val: formatIdr(effectiveBe.other_monthly_costs_idr), src: effectiveBe.assumptions_meta.other_monthly_costs_idr },
                    { label: bi("Avg. spend / customer", "Rata-rata belanja / pelanggan"), val: formatIdr(effectiveBe.avg_ticket_idr, { compact: false }), src: effectiveBe.assumptions_meta.avg_ticket_idr },
                    { label: bi("Gross margin", "Margin laba kotor"), val: `${effectiveBe.gross_margin_pct}%`, src: effectiveBe.assumptions_meta.gross_margin_pct },
                    { label: bi("Capital payback target", "Target balik modal"), val: `${effectiveBe.payback_months} ${bi("months", "bulan")}`, src: effectiveBe.assumptions_meta.payback_months },
                    {
                      label: bi("Owner monthly take-home", "Target penghasilan pemilik / bln"),
                      val: effectiveBe.owner_income_idr ? formatIdr(effectiveBe.owner_income_idr) : bi("None (break-even)", "Belum diatur (impas)"),
                      src: effectiveBe.assumptions_meta.owner_income_idr,
                    },
                  ].map((row) => (
                    <tr key={row.label}>
                      <td className="py-1 text-ink-2">{row.label}</td>
                      <td className="py-1 text-right">
                        <SourceTag source={row.src ?? "assumption"} locale={locale} />
                      </td>
                      <td className="w-28 py-1 text-right font-mono font-medium text-ink">{row.val}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* 3-Scenario Stress Test & Capital Split strip */}
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="border border-hairline bg-canvas p-2.5 text-[11.5px]">
                <p className="mono-label text-[9.5px] text-ink-3">{t("bp.stressHeading")}</p>
                <ul className="mt-1.5 space-y-1">
                  {stress.scenarios.map((sc) => (
                    <li key={sc.id} className="flex items-baseline justify-between gap-2">
                      <span className="text-ink-2">
                        {locale === "id"
                          ? sc.id === "base"
                            ? "Asumsi dasar"
                            : sc.id === "rent_shock"
                              ? "Sewa naik +25%"
                              : "Start pelan (3 bln 50%)"
                          : sc.label}
                      </span>
                      <span className="font-mono font-semibold text-ink">
                        {sc.customersPerDay}/{bi("day", "hari")}
                        {sc.deltaPerDay > 0 ? ` (+${sc.deltaPerDay})` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
                <p className="mt-1.5 border-t border-hairline pt-1 text-[10.5px] text-ink-3">
                  {bi("3-mo slow-start reserve:", "Cadangan start pelan 3 bln:")}{" "}
                  <span className="font-mono text-ink">{formatIdr(stress.rampShortfall3MoIdr)}</span>
                </p>
              </div>
              <div className="border border-hairline bg-canvas p-2.5 text-[11.5px]">
                <div className="flex items-center justify-between gap-2">
                  <p className="mono-label text-[9.5px] text-ink-3">{t("bp.capitalHeading")}</p>
                  <span className="mono-label text-[9.5px] font-semibold uppercase text-ink">
                    {allocStatusLabel} · {stress.allocation.runwayMonths} {t("be.monthsShort")}
                  </span>
                </div>
                <ul className="mt-1.5 space-y-1 font-mono text-[11px]">
                  <li className="flex justify-between">
                    <span className="font-sans text-ink-2">{t("be.leaseDeposit")}</span>
                    <span>{formatIdr(stress.allocation.leaseDepositIdr)}</span>
                  </li>
                  <li className="flex justify-between">
                    <span className="font-sans text-ink-2">{t("be.equipment")}</span>
                    <span>{formatIdr(stress.allocation.equipmentFitoutIdr)}</span>
                  </li>
                  <li className="flex justify-between">
                    <span className="font-sans text-ink-2">{t("be.initialStock")}</span>
                    <span>{formatIdr(stress.allocation.initialStockIdr)}</span>
                  </li>
                  <li className="flex justify-between border-t border-hairline pt-1 font-semibold">
                    <span className="font-sans text-ink">{t("be.cashBuffer")}</span>
                    <span>
                      {stress.allocation.workingCapitalIdr < 0
                        ? `−${formatIdr(Math.abs(stress.allocation.workingCapitalIdr))}`
                        : formatIdr(stress.allocation.workingCapitalIdr)}
                    </span>
                  </li>
                </ul>
              </div>
            </div>
          </section>

          {/* Nearest Mapped Competitors */}
          <section className="bp-avoid-break mt-5">
            <h2 className="mono-label border-b border-hairline pb-1 text-ink">
              {bi(
                `3. Mapped competitors within ${formatDistance(item.catchment_radius_m)} to verify on site`,
                `3. Pesaing tercatat dalam radius ${formatDistance(item.catchment_radius_m)} untuk dicek di lapangan`,
              )}
            </h2>
            {fieldContext && fieldContext.nearest_competitors.length > 0 ? (
              <table className="mt-2 w-full border-collapse text-[12px]">
                <thead>
                  <tr className="border-b border-hairline text-left">
                    <th className="py-1 font-mono text-[10px] uppercase text-ink-3">{bi("Name", "Nama")}</th>
                    <th className="py-1 font-mono text-[10px] uppercase text-ink-3">{bi("Distance", "Jarak")}</th>
                    <th className="py-1 font-mono text-[10px] uppercase text-ink-3">{bi("Source", "Sumber")}</th>
                    <th className="py-1 text-right font-mono text-[10px] uppercase text-ink-3">
                      {bi("Field status", "Status lapangan")}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {fieldContext.nearest_competitors.slice(0, 6).map((c) => {
                    const closed = closedSet.has(c.poi_id);
                    return (
                      <tr key={c.poi_id}>
                        <td className={cx("py-1 font-medium", closed ? "text-ink-3 line-through" : "text-ink")}>
                          {c.name}
                        </td>
                        <td className="py-1 font-mono text-ink-2">~{formatInt(c.distance_m)} m</td>
                        <td className="py-1 font-mono text-[11px] text-ink-3">{c.sources}</td>
                        <td className="py-1 text-right font-mono text-[11px]">
                          {closed
                            ? bi("Marked closed", "Ditandai tutup")
                            : bi("☐ Open  ☐ Closed", "☐ Buka  ☐ Tutup")}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <p className="mt-1.5 text-[12px] text-ink-2">
                {bi(
                  `No competitors are mapped in open datasets within ${formatDistance(item.catchment_radius_m)}. Walk the neighborhood carefully to count unmapped informal shops.`,
                  `Belum ada pesaing tercatat pada data terbuka dalam radius ${formatDistance(item.catchment_radius_m)}. Susuri lingkungan sekitar dengan cermat untuk menghitung usaha rumahan yang belum terdata.`,
                )}
              </p>
            )}
          </section>

          {/* Discussion Takeaways (if any) */}
          {discussionTakeaways.length > 0 && (
            <section className="bp-avoid-break mt-5">
              <h2 className="mono-label border-b border-hairline pb-1 text-ink">
                {bi("4. Verified advisor discussion notes", "4. Catatan diskusi terverifikasi dengan Penasihat AI")}
              </h2>
              <ul className="mt-2 space-y-2">
                {discussionTakeaways.map((note, idx) => (
                  <li key={idx} className="border border-hairline bg-canvas px-2.5 py-2 text-[12px]">
                    <p className="font-semibold text-ink">
                      {bi("Q:", "T:")} {note.question}
                    </p>
                    <p className="mt-0.5 leading-snug text-ink-2">{note.answer}</p>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </article>

        {/* ============================================================ PAGE 2 */}
        <article className="border border-strong bg-surface p-6 shadow-float print:border-0 print:p-0 print:shadow-none">
          <header className="flex items-center justify-between border-b-2 border-strong pb-2.5">
            <div>
              <p className="text-[13px] font-bold tracking-[0.06em] text-ink">
                CITYLYST · {displayName} ({item.area_name})
              </p>
              <p className="mono-label text-ink-3">
                {bi(
                  "Field Survey Sheet & 30-Day Indonesia Launch Roadmap · Page 2 of 2",
                  "Lembar Survei Lapangan & Rencana Peluncuran 30 Hari · Halaman 2 dari 2",
                )}
              </p>
            </div>
            <p className="font-mono text-[10.5px] text-ink-3">KBLI {item.permit.kbli_code}</p>
          </header>

          {/* Printable On-Site Field Survey Checklist */}
          <section className="mt-4">
            <h2 className="mono-label border-b border-hairline pb-1 text-ink">
              {bi("5. On-site field survey checklist", "5. Daftar cek survei langsung di lokasi")}
            </h2>
            {fieldContext && fieldContext.checklist.length > 0 ? (
              <ul className="mt-2 space-y-2">
                {fieldContext.checklist.map((rawTask) => {
                  const task = localizeChecklistItem(rawTask, locale);
                  const done = checkedSet.has(task.id);
                  const BoxIcon = done ? CheckSquare : Square;
                  return (
                    <li key={task.id} className="bp-avoid-break flex items-start gap-2 border border-hairline px-2.5 py-2">
                      <BoxIcon aria-hidden size={14} strokeWidth={1.75} className="mt-0.5 shrink-0 text-ink" />
                      <div className="min-w-0 flex-1">
                        <p className="text-[12.5px] font-medium text-ink">{task.title}</p>
                        <p className="mt-0.5 text-[11.5px] leading-snug text-ink-2">{task.detail}</p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="mt-2 text-[12px] text-ink-2">
                {bi(
                  "Verify nearby rivals, ask 2–3 landlords for rent quotes, observe peak traffic, and confirm RDTR zoning on GISTARU.",
                  "Periksa pesaing sekitar, tanyakan harga sewa ke 2–3 pemilik tempat, amati jam ramai, dan pastikan zonasi RDTR di GISTARU.",
                )}
              </p>
            )}

            {/* Write-in field recording box */}
            <div className="bp-avoid-break mt-3 grid gap-2 border border-strong bg-canvas p-3 text-[12px] sm:grid-cols-3">
              <div>
                <p className="mono-label text-[9.5px] text-ink-3">
                  {bi("Unmapped rivals counted", "Pesaing rumahan terhitung")}
                </p>
                <p className="mt-1 font-mono text-[13px] font-semibold text-ink">
                  {fieldFindings && fieldFindings.extra_unmapped_competitors > 0
                    ? bi(
                        `+${fieldFindings.extra_unmapped_competitors} recorded`,
                        `+${fieldFindings.extra_unmapped_competitors} tercatat`,
                      )
                    : bi("_____ shops", "_____ usaha")}
                </p>
              </div>
              <div>
                <p className="mono-label text-[9.5px] text-ink-3">
                  {bi("Actual monthly rent quoted", "Harga sewa asli / bulan")}
                </p>
                <p className="mt-1 font-mono text-[13px] font-semibold text-ink">
                  {fieldFindings?.actual_monthly_rent_idr !== null && fieldFindings?.actual_monthly_rent_idr !== undefined
                    ? formatIdr(fieldFindings.actual_monthly_rent_idr)
                    : bi("Rp ______________ / mo", "Rp ______________ / bln")}
                </p>
              </div>
              <div>
                <p className="mono-label text-[9.5px] text-ink-3">
                  {bi("GISTARU RDTR zoning check", "Hasil cek zonasi RDTR GISTARU")}
                </p>
                <p className="mt-1 font-mono text-[12px] font-semibold text-ink">
                  {fieldFindings?.zoning_check === "allowed"
                    ? bi("☑ Allowed", "☑ Diizinkan")
                    : fieldFindings?.zoning_check === "restricted"
                      ? bi("☑ Restricted", "☑ Dibatasi")
                      : bi("☐ Allowed   ☐ Restricted", "☐ Diizinkan   ☐ Dibatasi")}
                </p>
              </div>
              <div className="border-t border-hairline pt-2 sm:col-span-3">
                <p className="mono-label text-[9.5px] text-ink-3">
                  {bi(
                    "Field notes (parking, visibility, drainage, peak hours)",
                    "Catatan lapangan (parkir, visibilitas, saluran air, jam ramai)",
                  )}
                </p>
                <p className="mt-1 min-h-8 text-[12px] text-ink">
                  {fieldFindings?.notes?.trim()
                    ? fieldFindings.notes
                    : "______________________________________________________________________________________"}
                </p>
              </div>
            </div>
          </section>

          {/* 30-Day Indonesia Launch & OSS-RBA Licensing Roadmap */}
          <section className="mt-5">
            <h2 className="mono-label border-b border-hairline pb-1 text-ink">
              {bi(
                "6. 30-day action & Indonesia OSS-RBA licensing roadmap",
                "6. Rencana aksi 30 hari & panduan perizinan OSS-RBA Indonesia",
              )}
            </h2>
            <div className="bp-avoid-break mt-2 flex flex-wrap items-center justify-between gap-2 border border-hairline bg-canvas px-3 py-2 text-[12px]">
              <div>
                <span className="font-mono font-semibold text-ink">KBLI {item.permit.kbli_code}</span> —{" "}
                <span className="text-ink">{item.permit.kbli_title}</span>
              </div>
              <span className="mono-label text-ink-2">{RISK_COPY[locale][item.permit.risk_level]}</span>
            </div>

            <div className="mt-3 space-y-2.5">
              {roadmap.map((phase) => (
                <div key={phase.window} className="bp-avoid-break border border-hairline p-3">
                  <div className="flex items-baseline gap-2">
                    <span className="mono-label border border-strong bg-signal-soft px-1.5 py-0.5 font-semibold text-ink">
                      {phase.window}
                    </span>
                    <h3 className="text-[13.5px] font-semibold text-ink">{phase.title}</h3>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {phase.steps.map((s) => (
                      <li key={s} className="flex gap-2 text-[12px] leading-snug text-ink-2">
                        <span aria-hidden className="font-mono text-ink">☐</span>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>

          {/* Open Data Provenance & Responsible AI Footer */}
          <section className="bp-avoid-break mt-5 border-t border-strong pt-3">
            <h2 className="mono-label text-ink">
              {bi("7. Data provenance & limitations", "7. Sumber data & keterbatasan")}
            </h2>
            <ul className="mt-1.5 grid gap-x-4 gap-y-1 text-[11px] sm:grid-cols-2">
              {item.citations.map((c) => (
                <li key={c.source} className="flex items-baseline justify-between gap-2 border-b border-hairline/70 py-0.5">
                  <span className="truncate text-ink">{c.source}</span>
                  <span className="shrink-0 font-mono text-[10px] text-ink-3">
                    {localizeSourceLicense(c.license, locale)} · {c.as_of}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2.5 text-[11px] leading-snug text-ink-2">
              <strong>{bi("Important notice:", "Catatan penting:")}</strong>{" "}
              {bi(
                <>
                  Citylyst is a spatial research aid — not financial, investment, or legal advice. Open POI datasets
                  under-count informal MSMEs, break-even figures reflect editable assumptions rather than revenue
                  forecasts, and RDTR zoning must be verified on <span className="font-mono">{item.permit.gistaru_url}</span>{" "}
                  before signing a lease.
                </>,
                <>
                  Citylyst adalah alat bantu riset lokasi — bukan nasihat keuangan, investasi, atau hukum. Data POI
                  terbuka dapat melewatkan UMKM informal/rumahan, angka titik impas adalah asumsi yang dapat diubah
                  (bukan ramalan omzet), dan zonasi RDTR wajib diverifikasi langsung di{" "}
                  <span className="font-mono">{item.permit.gistaru_url}</span> sebelum menandatangani sewa.
                </>,
              )}
            </p>
          </section>
        </article>
      </main>
    </div>
  );
}
