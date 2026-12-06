import { requiredCustomers, type BreakEvenInputs } from "./breakEven.ts";
import type { CapitalAllocationOverrides } from "@/types/citylyst";

export type RunwayStatus = "healthy" | "tight" | "underfunded";

export interface StressScenarioRow {
  id: "base" | "rent_shock" | "slow_ramp";
  label: string;
  detail: string;
  customersPerDay: number;
  deltaPerDay: number;
  sharePct: number;
  monthlyBurnIdr: number;
}

export interface CapitalAllocationReport {
  totalCapitalIdr: number;
  leaseDepositIdr: number;
  equipmentFitoutIdr: number;
  initialStockIdr: number;
  upfrontTotalIdr: number;
  workingCapitalIdr: number;
  recommendedBufferIdr: number;
  full3MoBurnIdr: number;
  runwayMonths: number;
  status: RunwayStatus;
  statusHeadline: string;
  statusDetail: string;
}

export interface FinancialStressReport {
  monthlyOperatingBurnIdr: number;
  rampShortfall3MoIdr: number;
  scenarios: StressScenarioRow[];
  allocation: CapitalAllocationReport;
}

const STEP_IDR = 250_000;

function snap(value: number): number {
  return Math.max(0, Math.round(value / STEP_IDR) * STEP_IDR);
}

/** Category-aware default CapEx split (all marked ASSUMPTION and user-editable). */
const CATEGORY_SPLIT: Record<string, { equip: number; stock: number }> = {
  laundry: { equip: 0.44, stock: 0.08 },
  pharmacy: { equip: 0.22, stock: 0.42 },
  coffee_shop: { equip: 0.42, stock: 0.14 },
  eatery: { equip: 0.34, stock: 0.18 },
  bakery: { equip: 0.42, stock: 0.16 },
  grocery: { equip: 0.18, stock: 0.48 },
  barbershop: { equip: 0.44, stock: 0.08 },
  print_copy: { equip: 0.48, stock: 0.12 },
  moto_repair: { equip: 0.36, stock: 0.26 },
  workshop: { equip: 0.36, stock: 0.26 },
  beauty_salon: { equip: 0.42, stock: 0.14 },
  phone_counter: { equip: 0.24, stock: 0.40 },
  building_supply: { equip: 0.16, stock: 0.50 },
  digital_printing: { equip: 0.50, stock: 0.12 },
  vehicle_wash: { equip: 0.46, stock: 0.08 },
  tutoring: { equip: 0.32, stock: 0.08 },
  pet_shop: { equip: 0.24, stock: 0.40 },
};

export function defaultCapitalAllocation(
  businessId: string,
  initialCapitalIdr: number,
  monthlyRentIdr: number,
): Required<CapitalAllocationOverrides> {
  const split = CATEGORY_SPLIT[businessId] ?? { equip: 0.36, stock: 0.18 };
  // Typical Indonesian shophouse lease asks 6–12 months upfront; cap default at 28% of capital so buffer stays visible.
  const lease = monthlyRentIdr <= 0 ? 0 : snap(Math.min(monthlyRentIdr * 6, initialCapitalIdr * 0.28));
  const equip = snap(initialCapitalIdr * split.equip);
  const stock = snap(initialCapitalIdr * split.stock);
  return {
    lease_deposit_idr: lease,
    equipment_fitout_idr: equip,
    initial_stock_idr: stock,
  };
}

/**
 * Pure deterministic 3-scenario stress test + capital allocation runway check.
 * Never forecasts revenue — only computes required daily customers and cash buffer
 * needed to survive higher rent or a slow 3-month ramp-up.
 */
export function computeFinancialStress(
  inputs: BreakEvenInputs,
  businessId: string,
  allocationOverrides?: CapitalAllocationOverrides | null,
): FinancialStressReport {
  const ownerIncome = inputs.owner_income_idr ?? 0;
  const baseBurn = inputs.monthly_rent_idr + inputs.other_monthly_costs_idr + ownerIncome;
  const baseRes = requiredCustomers(inputs);
  const basePerDay = Math.ceil(baseRes.perDay);

  // Scenario 2: +25% monthly rent shock
  const shockedRent = Math.round(inputs.monthly_rent_idr * 1.25);
  const rentShockBurn = shockedRent + inputs.other_monthly_costs_idr + ownerIncome;
  const rentShockRes = requiredCustomers({ ...inputs, monthly_rent_idr: shockedRent });
  const rentShockPerDay = Math.ceil(rentShockRes.perDay);

  // Scenario 3: First 3 months at 50% of operating break-even volume
  // Shortfall over 3 months = 3 * 0.5 * baseBurn = 1.5 months of operating burn.
  // To still pay back initial capital + cover that shortfall over the remaining months:
  const rampShortfall3Mo = Math.round(baseBurn * 1.5);
  const full3MoBurn = Math.round(baseBurn * 3);
  const remainingMonths = Math.max(3, inputs.payback_months - 3);
  const catchUpRes = requiredCustomers({
    ...inputs,
    initial_capital_idr: inputs.initial_capital_idr + rampShortfall3Mo,
    payback_months: remainingMonths,
  });
  const catchUpPerDay = Math.ceil(catchUpRes.perDay);

  const scenarios: StressScenarioRow[] = [
    {
      id: "base",
      label: "Base assumptions",
      detail: "Current rent, price, margin, and payback target",
      customersPerDay: basePerDay,
      deltaPerDay: 0,
      sharePct: baseRes.sharePct,
      monthlyBurnIdr: baseBurn,
    },
    {
      id: "rent_shock",
      label: "Rent +25% shock",
      detail:
        inputs.monthly_rent_idr > 0
          ? "Tests a higher lease quote on the main street"
          : "Rent is IDR 0 (own premises) — shielded from lease hikes",
      customersPerDay: rentShockPerDay,
      deltaPerDay: rentShockPerDay - basePerDay,
      sharePct: rentShockRes.sharePct,
      monthlyBurnIdr: rentShockBurn,
    },
    {
      id: "slow_ramp",
      label: "Slow start (3 mo at 50%)",
      detail: "Volume needed after month 3 to recover a quiet launch period",
      customersPerDay: catchUpPerDay,
      deltaPerDay: catchUpPerDay - basePerDay,
      sharePct: catchUpRes.sharePct,
      monthlyBurnIdr: baseBurn,
    },
  ];

  const defaults = defaultCapitalAllocation(businessId, inputs.initial_capital_idr, inputs.monthly_rent_idr);
  const leaseDepositIdr = allocationOverrides?.lease_deposit_idr ?? defaults.lease_deposit_idr;
  const equipmentFitoutIdr = allocationOverrides?.equipment_fitout_idr ?? defaults.equipment_fitout_idr;
  const initialStockIdr = allocationOverrides?.initial_stock_idr ?? defaults.initial_stock_idr;
  const upfrontTotalIdr = leaseDepositIdr + equipmentFitoutIdr + initialStockIdr;
  const workingCapitalIdr = inputs.initial_capital_idr - upfrontTotalIdr;
  const recommendedBufferIdr = rampShortfall3Mo;
  const runwayMonths =
    baseBurn > 0 ? Number((Math.max(0, workingCapitalIdr) / baseBurn).toFixed(1)) : 12;

  let status: RunwayStatus;
  let statusHeadline: string;
  let statusDetail: string;

  if (workingCapitalIdr < 0) {
    status = "underfunded";
    statusHeadline = "Upfront setup exceeds your starting capital";
    statusDetail = "Trim fit-out, lease deposit, or initial stock so you do not open with zero cash buffer.";
  } else if (baseBurn > 0 && workingCapitalIdr < baseBurn) {
    status = "underfunded";
    statusHeadline = "Less than 1 month of cash runway left";
    statusDetail = "A slow first month could drain your working capital before repeat customers build up.";
  } else if (workingCapitalIdr < recommendedBufferIdr) {
    status = "tight";
    statusHeadline = "Tight launch buffer — under 3-month slow-start reserve";
    statusDetail = "Covers upfront setup, but keep extra personal savings or reduce CapEx to survive a quiet opening.";
  } else {
    status = "healthy";
    statusHeadline = "Healthy cash buffer for a 3-month ramp-up";
    statusDetail = "Remaining working capital covers a 50%-traffic slow start across your first 3 months.";
  }

  return {
    monthlyOperatingBurnIdr: baseBurn,
    rampShortfall3MoIdr: rampShortfall3Mo,
    scenarios,
    allocation: {
      totalCapitalIdr: inputs.initial_capital_idr,
      leaseDepositIdr,
      equipmentFitoutIdr,
      initialStockIdr,
      upfrontTotalIdr,
      workingCapitalIdr,
      recommendedBufferIdr,
      full3MoBurnIdr: full3MoBurn,
      runwayMonths,
      status,
      statusHeadline,
      statusDetail,
    },
  };
}
