"use client";

import { useId, useMemo, useState } from "react";
import { RotateCcw } from "lucide-react";
import { SourceTag } from "@/components/blueprint/primitives";
import { requiredCustomers, type BreakEvenInputs } from "@/lib/breakEven";
import { mergeBreakEvenInputs } from "@/lib/calibration";
import { formatDistance, formatIdr, formatInt, formatPct, formatUsdApprox } from "@/lib/format";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";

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
}: {
  defaults: BreakEvenInputs;
  catchmentRadiusM: number;
  spotKey?: string;
}) {
  const [localInputs, setLocalInputs] = useState<BreakEvenInputs>(defaults);
  const storedOverrides = useWorkspaceStore((s) => (spotKey ? s.breakEvenOverrides[spotKey] : undefined));
  const fieldRent = useWorkspaceStore((s) => (spotKey ? s.fieldFindings[spotKey]?.actual_monthly_rent_idr : undefined));
  const setBreakEvenOverride = useWorkspaceStore((s) => s.setBreakEvenOverride);
  const resetBreakEvenOverrides = useWorkspaceStore((s) => s.resetBreakEvenOverrides);
  const updateFieldFindings = useWorkspaceStore((s) => s.updateFieldFindings);

  const inputs = useMemo(
    () => (spotKey ? mergeBreakEvenInputs(defaults, storedOverrides, fieldRent) : localInputs),
    [spotKey, defaults, storedOverrides, fieldRent, localInputs],
  );
  const result = useMemo(() => requiredCustomers(inputs), [inputs]);
  const meta = inputs.assumptions_meta;
  const value = (source: BreakEvenInputs, key: SliderKey): number => source[key] ?? 0;
  const changed = SLIDERS.some((slider) => value(inputs, slider.key) !== value(defaults, slider.key));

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
      to pay back <span className="font-mono text-ink">{formatIdr(inputs.initial_capital_idr)}</span> in{" "}
      <span className="font-mono text-ink">{inputs.payback_months} months</span>
      {income > 0 && (
        <>
          {" "}
          and pay you <span className="font-mono text-ink">{formatIdr(income)}</span> a month
        </>
      )}
    </>
  );

  return (
    <div>
      <div className="border border-strong bg-surface p-3">
        <p className="flex items-baseline gap-2 font-mono leading-none" aria-live="polite">
          <span className="text-[40px] font-semibold tracking-tight text-ink">{formatInt(Math.ceil(result.perDay))}</span>
          <span className="text-[13px] text-ink-2">customers / day</span>
        </p>
        {hasResidents ? (
          <>
            <p className="mt-2 text-[13px] leading-snug text-ink-2">
              <span className="font-mono font-medium text-ink">{formatPct(result.sharePct, 2)}</span> of the{" "}
              <span className="font-mono text-ink">{formatInt(inputs.catchment_population)}</span> residents within{" "}
              {formatDistance(catchmentRadiusM)}, every open day, {purpose}.
            </p>
            <div className="mt-2.5" role="img" aria-label={`${formatPct(result.sharePct, 2)} of nearby residents`}>
              <div className="relative h-1.5 bg-subtle">
                <span className="absolute inset-y-0 left-0 bg-signal" style={{ width: `${shareWidth}%` }} />
              </div>
              <div className="mt-0.5 flex justify-between font-mono text-[10px] text-ink-3">
                <span>0%</span>
                <span>share of nearby residents</span>
                <span>5%+</span>
              </div>
            </div>
          </>
        ) : (
          <p className="mt-2 text-[13px] leading-snug text-ink-2">
            Needed every open day {purpose}. No residents are mapped within {formatDistance(catchmentRadiusM)}, so
            these customers would have to be workers or passing traffic.
          </p>
        )}
        <p className="mt-2 text-[11.5px] leading-snug text-ink-3">
          This is the daily customer target needed — not a forecast of how many will come.
        </p>
      </div>

      <div className="mt-3 space-y-2.5">
        {SLIDERS.map((slider) => (
          <AssumptionSlider
            key={slider.key}
            config={slider}
            value={value(inputs, slider.key)}
            source={meta[slider.key] ?? "assumption"}
            onChange={(nextValue) => updateSlider(slider.key, nextValue)}
          />
        ))}
      </div>

      <dl className="mt-3 space-y-1 border-t border-hairline pt-2">
        {[
          { label: "Starting capital", value: formatIdr(inputs.initial_capital_idr), source: meta.initial_capital_idr },
          { label: "Other monthly costs", value: formatIdr(inputs.other_monthly_costs_idr), source: meta.other_monthly_costs_idr },
          { label: "Open days / month", value: String(inputs.open_days_per_month), source: meta.open_days_per_month },
          {
            label: "Nearby residents",
            value: hasResidents ? formatInt(inputs.catchment_population) : "none",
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
          Formula: monthly costs + capital payback ÷ profit per customer ÷ open days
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
    </div>
  );
}
