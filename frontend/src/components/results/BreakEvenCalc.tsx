"use client";

import { useId, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, RotateCcw, ShieldAlert } from "lucide-react";
import { MonoLabel, SourceTag, cx } from "@/components/blueprint/primitives";
import { requiredCustomers, type BreakEvenInputs } from "@/lib/breakEven";
import { mergeBreakEvenInputs } from "@/lib/calibration";
import { computeFinancialStress, defaultCapitalAllocation } from "@/lib/financialStress";
import { formatDistance, formatIdr, formatInt, formatPct, formatUsdApprox } from "@/lib/format";
import { useI18n } from "@/lib/useI18n";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { CapitalAllocationOverrides } from "@/types/citylyst";

type SliderKey = "monthly_rent_idr" | "avg_ticket_idr" | "gross_margin_pct" | "payback_months" | "owner_income_idr";

const SLIDERS: {
  key: SliderKey;
  label: string;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  hint?: (value: number) => string;
}[] = [
  {
    key: "monthly_rent_idr",
    label: "Monthly rent",
    min: 0,
    max: 15_000_000,
    step: 250_000,
    format: (v) => formatIdr(v),
    hint: (v) => formatUsdApprox(v),
  },
  {
    key: "avg_ticket_idr",
    label: "Avg. spend per customer",
    min: 5_000,
    max: 150_000,
    step: 1_000,
    format: (v) => formatIdr(v, { compact: false }),
    hint: (v) => formatUsdApprox(v),
  },
  { key: "gross_margin_pct", label: "Profit margin per sale", min: 5, max: 80, step: 1, format: (v) => `${v}%` },
  { key: "payback_months", label: "Time to earn back capital", min: 6, max: 48, step: 1, format: (v) => `${v} months` },
  {
    key: "owner_income_idr",
    label: "Your monthly take-home",
    min: 0,
    max: 20_000_000,
    step: 250_000,
    format: (v) => (v > 0 ? formatIdr(v) : "none"),
    hint: (v) => (v > 0 ? formatUsdApprox(v) : "break-even only"),
  },
];

function AssumptionSlider({
  config,
  value,
  source,
  onChange,
}: {
  config: (typeof SLIDERS)[number];
  value: number;
  source: string;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const clamped = Math.min(config.max, Math.max(config.min, value));
  return (
    <div>
      <div className="flex items-center gap-2">
        <label htmlFor={id} className="min-w-0 flex-1 truncate text-[12.5px] text-ink-2">
          {config.label}
        </label>
        <SourceTag source={source} />
        <output htmlFor={id} className="shrink-0 font-mono text-[12.5px] font-medium text-ink">
          {config.format(value)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={config.min}
        max={config.max}
        step={config.step}
        value={clamped}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-valuetext={config.format(value)}
        className="bp-range"
        style={{ ["--fill" as string]: `${((clamped - config.min) / (config.max - config.min)) * 100}%` }}
      />
      {config.hint && <p className="-mt-0.5 text-right font-mono text-[10px] text-ink-3">{config.hint(value)}</p>}
    </div>
  );
}

/**
 * Reverse break-even: how many customers a day this business would *need*.
 * Recomputed synchronously on every slider tick — pure arithmetic, no network.
 */
export function BreakEvenCalc({
  defaults,
  catchmentRadiusM,
  spotKey,
  businessId = "generic",
}: {
  defaults: BreakEvenInputs;
  catchmentRadiusM: number;
  spotKey?: string;
  businessId?: string;
}) {
  const [localInputs, setLocalInputs] = useState<BreakEvenInputs>(defaults);
  const [localAlloc, setLocalAlloc] = useState<CapitalAllocationOverrides>({});
  const [stressOpen, setStressOpen] = useState(true);
  const { locale, t, bi } = useI18n();
  const sliderLabels: Record<SliderKey, string> = {
    monthly_rent_idr: bi("Monthly rent", "Sewa tempat / bulan"),
    avg_ticket_idr: bi("Avg. spend per customer", "Rata-rata belanja / pelanggan"),
    gross_margin_pct: bi("Profit margin per sale", "Margin kotor per transaksi"),
    payback_months: bi("Time to earn back capital", "Target balik modal"),
    owner_income_idr: bi("Your monthly take-home", "Target penghasilan / bulan"),
  };
  const storedOverrides = useWorkspaceStore((s) => (spotKey ? s.breakEvenOverrides[spotKey] : undefined));
  const storedAlloc = useWorkspaceStore((s) => (spotKey ? s.capitalAllocations[spotKey] : undefined));
  const fieldRent = useWorkspaceStore((s) => (spotKey ? s.fieldFindings[spotKey]?.actual_monthly_rent_idr : undefined));
  const setBreakEvenOverride = useWorkspaceStore((s) => s.setBreakEvenOverride);
  const resetBreakEvenOverrides = useWorkspaceStore((s) => s.resetBreakEvenOverrides);
  const setCapitalAllocation = useWorkspaceStore((s) => s.setCapitalAllocation);
  const resetCapitalAllocation = useWorkspaceStore((s) => s.resetCapitalAllocation);
  const updateFieldFindings = useWorkspaceStore((s) => s.updateFieldFindings);

  const inputs = useMemo(
    () => (spotKey ? mergeBreakEvenInputs(defaults, storedOverrides, fieldRent) : localInputs),
    [spotKey, defaults, storedOverrides, fieldRent, localInputs],
  );
  const activeAlloc = spotKey ? storedAlloc : localAlloc;
  const result = useMemo(() => requiredCustomers(inputs), [inputs]);
  const stress = useMemo(
    () => computeFinancialStress(inputs, businessId, activeAlloc),
    [inputs, businessId, activeAlloc],
  );
  const allocDefaults = useMemo(
    () => defaultCapitalAllocation(businessId, inputs.initial_capital_idr, inputs.monthly_rent_idr),
    [businessId, inputs.initial_capital_idr, inputs.monthly_rent_idr],
  );
  const allocChanged =
    (activeAlloc?.lease_deposit_idr !== undefined && activeAlloc.lease_deposit_idr !== allocDefaults.lease_deposit_idr) ||
    (activeAlloc?.equipment_fitout_idr !== undefined &&
      activeAlloc.equipment_fitout_idr !== allocDefaults.equipment_fitout_idr) ||
    (activeAlloc?.initial_stock_idr !== undefined && activeAlloc.initial_stock_idr !== allocDefaults.initial_stock_idr);
  const meta = inputs.assumptions_meta;
  const value = (source: BreakEvenInputs, key: SliderKey): number => source[key] ?? 0;
  const changed = SLIDERS.some((slider) => value(inputs, slider.key) !== value(defaults, slider.key));

  function updateAlloc(key: keyof CapitalAllocationOverrides, nextValue: number) {
    if (!spotKey) {
      setLocalAlloc((current) => ({ ...current, [key]: nextValue }));
      return;
    }
    setCapitalAllocation(spotKey, { [key]: nextValue });
  }

  function handleResetAlloc() {
    if (!spotKey) {
      setLocalAlloc({});
      return;
    }
    resetCapitalAllocation(spotKey);
  }

  function updateSlider(key: SliderKey, nextValue: number) {
    if (!spotKey) {
      setLocalInputs((current) => ({ ...current, [key]: nextValue }));
      return;
    }
    if (key === "monthly_rent_idr" && fieldRent !== undefined && fieldRent !== null) {
      updateFieldFindings(spotKey, { actual_monthly_rent_idr: nextValue });
    } else {
      setBreakEvenOverride(spotKey, { [key]: nextValue });
    }
  }

  function handleReset() {
    if (!spotKey) {
      setLocalInputs(defaults);
      return;
    }
    resetBreakEvenOverrides(spotKey);
    if (fieldRent !== undefined && fieldRent !== null) {
      updateFieldFindings(spotKey, { actual_monthly_rent_idr: null });
    }
  }
  const income = inputs.owner_income_idr ?? 0;
  const shareWidth = Math.min(100, result.sharePct * 20); // bar spans 0–5% of the catchment
  // Ports, industrial estates and the like have no residents mapped nearby: a share of zero residents is
  // meaningless there, so say who the customers would have to be instead.
  const hasResidents = inputs.catchment_population > 0;
  const purpose = (
    <>
      {bi("to pay back ", "untuk balik modal ")}
      <span className="font-mono text-ink">{formatIdr(inputs.initial_capital_idr)}</span> {bi("in ", "dalam ")}
      <span className="font-mono text-ink">
        {inputs.payback_months} {bi("months", "bulan")}
      </span>
      {income > 0 && (
        <>
          {" "}
          {bi("and pay you ", "dan memberi penghasilan ")}
          <span className="font-mono text-ink">{formatIdr(income)}</span> {bi("a month", "per bulan")}
        </>
      )}
    </>
  );

  return (
    <div>
      <div className="border border-strong bg-surface p-3">
        <p className="flex items-baseline gap-2 font-mono leading-none" aria-live="polite">
          <span className="text-[40px] font-semibold tracking-tight text-ink">{formatInt(Math.ceil(result.perDay))}</span>
          <span className="text-[13px] text-ink-2">{t("be.customersPerDay")}</span>
        </p>
        {hasResidents ? (
          <>
            <p className="mt-2 text-[13px] leading-snug text-ink-2">
              <span className="font-mono font-medium text-ink">{formatPct(result.sharePct, 2)}</span>{" "}
              {bi("of the ", "dari ")}
              <span className="font-mono text-ink">{formatInt(inputs.catchment_population)}</span>{" "}
              {bi("residents within ", "warga dalam radius ")}
              {formatDistance(catchmentRadiusM)}, {bi("every open day, ", "setiap hari buka, ")}
              {purpose}.
            </p>
            <div
              className="mt-2.5"
              role="img"
              aria-label={bi(`${formatPct(result.sharePct, 2)} of nearby residents`, `${formatPct(result.sharePct, 2)} dari warga sekitar`)}
            >
              <div className="relative h-1.5 bg-subtle">
                <span className="absolute inset-y-0 left-0 bg-signal" style={{ width: `${shareWidth}%` }} />
              </div>
              <div className="mt-0.5 flex justify-between font-mono text-[10px] text-ink-3">
                <span>0%</span>
                <span>{bi("share of nearby residents", "porsi warga sekitar")}</span>
                <span>5%+</span>
              </div>
            </div>
          </>
        ) : (
          <p className="mt-2 text-[13px] leading-snug text-ink-2">
            {bi("Needed every open day ", "Dibutuhkan setiap hari buka ")}
            {purpose}.{" "}
            {bi(
              `No residents are mapped within ${formatDistance(catchmentRadiusM)}, so these customers would have to be workers or passing traffic.`,
              `Tidak ada penduduk tercatat dalam radius ${formatDistance(catchmentRadiusM)}, sehingga pelanggan bergantung pada pekerja atau lalu-lalang.`,
            )}
          </p>
        )}
        <p className="mt-2 text-[11.5px] leading-snug text-ink-3">
          {bi(
            "This is the daily customer target needed — not a forecast of how many will come.",
            "Ini adalah target pelanggan harian minimum agar impas — bukan ramalan omzet.",
          )}
        </p>
      </div>

      <div className="mt-3 space-y-2.5">
        {SLIDERS.map((slider) => (
          <AssumptionSlider
            key={slider.key}
            config={{
              ...slider,
              label: sliderLabels[slider.key],
              format:
                slider.key === "payback_months"
                  ? (v) => `${v} ${bi("months", "bulan")}`
                  : slider.key === "owner_income_idr"
                    ? (v) => (v > 0 ? formatIdr(v) : bi("none", "tidak ada"))
                    : slider.format,
              hint:
                slider.key === "owner_income_idr"
                  ? (v) => (v > 0 ? formatUsdApprox(v) : bi("break-even only", "hanya balik modal"))
                  : slider.hint,
            }}
            value={value(inputs, slider.key)}
            source={meta[slider.key] ?? "assumption"}
            onChange={(nextValue) => updateSlider(slider.key, nextValue)}
          />
        ))}
      </div>

      <dl className="mt-3 space-y-1 border-t border-hairline pt-2">
        {[
          { label: bi("Starting capital", "Modal awal"), value: formatIdr(inputs.initial_capital_idr), source: meta.initial_capital_idr },
          { label: bi("Other monthly costs", "Biaya operasional lain"), value: formatIdr(inputs.other_monthly_costs_idr), source: meta.other_monthly_costs_idr },
          { label: bi("Open days / month", "Hari buka / bulan"), value: String(inputs.open_days_per_month), source: meta.open_days_per_month },
          {
            label: bi("Nearby residents", "Warga sekitar"),
            value: hasResidents ? formatInt(inputs.catchment_population) : bi("none", "tidak ada"),
            source: meta.catchment_population,
          },
        ].map((row) => (
          <div key={row.label} className="flex items-center gap-2">
            <dt className="min-w-[7.5rem] flex-1 truncate text-[12px] text-ink-2">{row.label}</dt>
            <dd className="flex min-w-0 justify-end">
              <SourceTag source={row.source ?? "assumption"} />
            </dd>
            <dd className="w-[76px] shrink-0 text-right font-mono text-[12px] text-ink">{row.value}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-2.5 flex items-start gap-2">
        <p className="min-w-0 flex-1 text-[11px] leading-relaxed text-ink-3">
          {bi(
            "Formula: monthly costs + capital payback ÷ profit per customer ÷ open days",
            "Rumus: (biaya bulanan + cicilan balik modal) ÷ laba per pelanggan ÷ hari buka",
          )}
        </p>
        <button
          type="button"
          disabled={!changed}
          onClick={handleReset}
          className="flex h-7 shrink-0 items-center gap-1 rounded-bp border border-hairline px-2 text-[12px] text-ink-2 hover:border-strong hover:text-ink disabled:opacity-40"
        >
          <RotateCcw aria-hidden size={11} strokeWidth={1.5} />
          Reset
        </button>
      </div>

      {/* -------------------------------------- 3-Scenario Stress Test & Capital Allocation */}
      <div className="mt-4 border border-hairline bg-canvas">
        <button
          type="button"
          onClick={() => setStressOpen((v) => !v)}
          aria-expanded={stressOpen}
          className="flex w-full items-center gap-2 px-3 py-2 text-left"
        >
          <MonoLabel tone="ink" className="flex-1">
            {t("be.stressToggle")}
          </MonoLabel>
          <span
            className={cx(
              "mono-label rounded-[2px] px-1.5 py-0.5 text-[9.5px] font-semibold",
              stress.allocation.status === "healthy"
                ? "bg-fit/15 text-fit"
                : stress.allocation.status === "tight"
                  ? "bg-warn/20 text-warn-text"
                  : "bg-avoid/15 text-avoid",
            )}
          >
            {stress.allocation.workingCapitalIdr < 0
              ? bi("Over budget", "Melebihi modal")
              : `${stress.allocation.runwayMonths} ${t("be.monthsShort")} ${bi("buffer", "napas kas")}`}
          </span>
          <ChevronDown
            aria-hidden
            size={13}
            className={cx("shrink-0 text-ink-3 transition-transform duration-200 ease-bp", stressOpen && "rotate-180")}
          />
        </button>

        {stressOpen && (
          <div className="space-y-3.5 border-t border-hairline px-3 py-3">
            {/* 3-Scenario Stress Test table */}
            <div>
              <p className="mono-label text-ink-3">{bi("3-scenario stress test", "Uji stress test 3 skenario")}</p>
              <ul className="mt-1.5 divide-y divide-hairline border border-hairline bg-surface">
                {stress.scenarios.map((sc) => {
                  const scLabel =
                    locale === "id"
                      ? sc.id === "base"
                        ? "Asumsi dasar"
                        : sc.id === "rent_shock"
                          ? "Sewa naik +25%"
                          : "Start pelan (3 bln awal 50%)"
                      : sc.label;
                  const scDetail =
                    locale === "id"
                      ? sc.id === "base"
                        ? "Sesuai sewa, harga jual, margin, dan target balik modal saat ini"
                        : sc.id === "rent_shock"
                          ? inputs.monthly_rent_idr === 0
                            ? "Terlindungi (sewa Rp0 di tempat sendiri)"
                            : `Simulasi sewa bulanan naik ke ${formatIdr(Math.round(inputs.monthly_rent_idr * 1.25))}`
                          : "Omzet 50% selama 3 bulan pertama; kejar balik modal di sisa bulan"
                      : sc.detail;
                  return (
                    <li key={sc.id} className="flex items-start justify-between gap-2 px-2.5 py-2">
                      <div className="min-w-0">
                        <p className="text-[12px] font-medium text-ink">{scLabel}</p>
                        <p className="text-[11px] leading-snug text-ink-3">{scDetail}</p>
                      </div>
                      <div className="shrink-0 text-right font-mono">
                        <p className="text-[13px] font-semibold text-ink">
                          {sc.customersPerDay}/{bi("day", "hari")}
                        </p>
                        <p className={cx("text-[10px]", sc.deltaPerDay > 0 ? "text-warn-text" : "text-ink-3")}>
                          {sc.deltaPerDay > 0 ? `+${sc.deltaPerDay}/${bi("day", "hari")}` : bi("baseline", "dasar")}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <p className="mt-1.5 text-[11px] leading-snug text-ink-2">
                {bi("Slow 3-month ramp-up reserve (50% shortfall):", "Cadangan masa start pelan 3 bulan (defisit 50%):")}{" "}
                <span className="font-mono font-semibold text-ink">{formatIdr(stress.rampShortfall3MoIdr)}</span> ·{" "}
                {bi("Full 3-month fixed burn:", "Biaya tetap 3 bulan penuh:")}{" "}
                <span className="font-mono text-ink">{formatIdr(stress.allocation.full3MoBurnIdr)}</span>.
              </p>
            </div>

            {/* Capital Allocation: CapEx vs Working-Capital Buffer */}
            <div className="border-t border-hairline pt-3">
              <div className="flex items-center justify-between gap-2">
                <p className="mono-label text-ink-3">{t("be.capexTitle")}</p>
                {allocChanged && (
                  <button
                    type="button"
                    onClick={handleResetAlloc}
                    className="inline-flex items-center gap-1 text-[11px] text-ink-3 hover:text-ink"
                  >
                    <RotateCcw aria-hidden size={10} />
                    Reset
                  </button>
                )}
              </div>

              {/* Stacked bar */}
              {(() => {
                const cap = Math.max(1, stress.allocation.totalCapitalIdr);
                const pct = (v: number) => `${Math.min(100, Math.max(0, (v / cap) * 100))}%`;
                const wc = Math.max(0, stress.allocation.workingCapitalIdr);
                return (
                  <div className="mt-2">
                    <div className="flex h-2.5 w-full overflow-hidden border border-strong/40 bg-subtle">
                      <span className="h-full bg-ink" style={{ width: pct(stress.allocation.leaseDepositIdr) }} title={t("be.leaseDeposit")} />
                      <span className="h-full bg-blueprint" style={{ width: pct(stress.allocation.equipmentFitoutIdr) }} title={t("be.equipment")} />
                      <span className="h-full bg-signal" style={{ width: pct(stress.allocation.initialStockIdr) }} title={t("be.initialStock")} />
                      <span
                        className={cx(
                          "h-full",
                          stress.allocation.status === "healthy"
                            ? "bg-fit"
                            : stress.allocation.status === "tight"
                              ? "bg-warn"
                              : "bg-avoid",
                        )}
                        style={{ width: pct(wc) }}
                        title={t("be.cashBuffer")}
                      />
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-2.5 gap-y-0.5 font-mono text-[9.5px] text-ink-3">
                      <span className="inline-flex items-center gap-1">
                        <span className="size-1.5 bg-ink" /> {bi("Lease", "DP sewa")}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="size-1.5 bg-blueprint" /> {bi("Equipment", "Alat")}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="size-1.5 bg-signal" /> {bi("Stock/permits", "Stok/izin")}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="size-1.5 bg-fit" /> {bi("Cash buffer", "Kas cadangan")}
                      </span>
                    </div>
                  </div>
                );
              })()}

              {/* Allocation sliders */}
              <div className="mt-2.5 space-y-2">
                {(
                  [
                    {
                      key: "lease_deposit_idr",
                      label: t("be.leaseDeposit"),
                      val: stress.allocation.leaseDepositIdr,
                      edited: activeAlloc?.lease_deposit_idr !== undefined,
                    },
                    {
                      key: "equipment_fitout_idr",
                      label: t("be.equipment"),
                      val: stress.allocation.equipmentFitoutIdr,
                      edited: activeAlloc?.equipment_fitout_idr !== undefined,
                    },
                    {
                      key: "initial_stock_idr",
                      label: t("be.initialStock"),
                      val: stress.allocation.initialStockIdr,
                      edited: activeAlloc?.initial_stock_idr !== undefined,
                    },
                  ] as const
                ).map((item) => {
                  const maxVal = Math.max(5_000_000, inputs.initial_capital_idr);
                  const clamped = Math.min(maxVal, Math.max(0, item.val));
                  return (
                    <div key={item.key}>
                      <div className="flex items-center gap-1.5">
                        <span className="min-w-0 flex-1 truncate text-[12px] text-ink-2">{item.label}</span>
                        <SourceTag source={item.edited ? "user adjusted" : "assumption"} />
                        <span className="shrink-0 font-mono text-[12px] font-medium text-ink">
                          {formatIdr(item.val)}
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label={item.label}
                        min={0}
                        max={maxVal}
                        step={250_000}
                        value={clamped}
                        onChange={(e) => updateAlloc(item.key, Number(e.target.value))}
                        className="bp-range"
                        style={{ ["--fill" as string]: `${(clamped / maxVal) * 100}%` }}
                      />
                    </div>
                  );
                })}
              </div>

              {/* Runway verdict box */}
              <div
                className={cx(
                  "mt-2.5 border p-2.5 text-[12px]",
                  stress.allocation.status === "healthy"
                    ? "border-fit/60 bg-fit/10"
                    : stress.allocation.status === "tight"
                      ? "border-warn/60 bg-warn/10"
                      : "border-avoid/60 bg-avoid/10",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="flex items-center gap-1.5 font-semibold text-ink">
                    {stress.allocation.status === "healthy" ? (
                      <CheckCircle2 aria-hidden size={13} className="shrink-0 text-fit" />
                    ) : stress.allocation.status === "tight" ? (
                      <AlertTriangle aria-hidden size={13} className="shrink-0 text-warn-text" />
                    ) : (
                      <ShieldAlert aria-hidden size={13} className="shrink-0 text-avoid" />
                    )}
                    {locale === "id"
                      ? stress.allocation.status === "healthy"
                        ? "Cadangan kas sehat"
                        : stress.allocation.status === "tight"
                          ? "Cadangan kas cukup tipis"
                          : stress.allocation.workingCapitalIdr < 0
                            ? "Belanja awal melebihi modal"
                            : "Dana operasional kurang aman"
                      : stress.allocation.statusHeadline}
                  </p>
                </div>
                <p className="mt-1 text-[11.5px] leading-snug text-ink-2">
                  {locale === "id"
                    ? stress.allocation.workingCapitalIdr < 0
                      ? `Total biaya awal melebihi modal sebesar ${formatIdr(Math.abs(stress.allocation.workingCapitalIdr))}. Kurangi DP sewa/peralatan atau naikkan modal.`
                      : `Sisa kas operasional ${formatIdr(stress.allocation.workingCapitalIdr)} cukup untuk sekitar ${stress.allocation.runwayMonths} bulan biaya tetap (anjuran min. ${formatIdr(stress.allocation.recommendedBufferIdr)}).`
                    : stress.allocation.statusDetail}
                </p>
                <dl className="mt-2 grid grid-cols-2 gap-2 border-t border-strong/15 pt-1.5 font-mono text-[11px]">
                  <div>
                    <dt className="text-ink-3">{t("be.cashBuffer")}</dt>
                    <dd
                      className={cx(
                        "font-semibold",
                        stress.allocation.workingCapitalIdr < 0 ? "text-avoid" : "text-ink",
                      )}
                    >
                      {stress.allocation.workingCapitalIdr < 0
                        ? `−${formatIdr(Math.abs(stress.allocation.workingCapitalIdr))}`
                        : formatIdr(stress.allocation.workingCapitalIdr)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-ink-3">{bi("Recommended 3-mo buffer", "Anjuran cadangan 3 bln")}</dt>
                    <dd className="font-semibold text-ink">{formatIdr(stress.allocation.recommendedBufferIdr)}</dd>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
