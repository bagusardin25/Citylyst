"use client";

import { Chip } from "@/components/blueprint/primitives";
import { formatIdr } from "@/lib/format";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { RiskTolerance, TimeAvailability, UserProfile } from "@/types/citylyst";

const SKILLS: { id: string; label: string }[] = [
  { id: "cooking", label: "Food & beverage" },
  { id: "retail", label: "Retail" },
  { id: "service", label: "Service / repair" },
  { id: "health", label: "Health / pharma" },
  { id: "admin", label: "Admin / office" },
];

const TIMES: { id: TimeAvailability; label: string }[] = [
  { id: "full_time", label: "Full-time" },
  { id: "part_time", label: "Part-time" },
  { id: "passive", label: "Passive" },
];

const RISKS: { id: RiskTolerance; label: string }[] = [
  { id: "low", label: "Play it safe" },
  { id: "medium", label: "Balanced" },
  { id: "high", label: "Higher upside" },
];

/** Default payback when none is chosen; mirrors `engine.PAYBACK_MONTHS`. */
const DEFAULT_PAYBACK = 18;
const PAYBACKS = [12, 18, 24, 36];
const INCOMES = [3_000_000, 5_000_000, 8_000_000];

function Group({ legend, hint, children }: { legend: string; hint?: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mono-label text-ink-3">{legend}</legend>
      <div className="mt-1.5 flex flex-wrap gap-1.5">{children}</div>
      {hint && <p className="mt-1 text-[11.5px] leading-snug text-ink-3">{hint}</p>}
    </fieldset>
  );
}

/**
 * Quick questions that turn a location score into a personal fit and a
 * personal break-even. Inline and optional: it never blocks the map or the run.
 * None of these answers changes Feasibility or Gap — they filter, order by
 * risk, and set the break-even inputs.
 */
export function ProfileIntake() {
  const profile = useWorkspaceStore((s) => s.profile);
  const home = useWorkspaceStore((s) => s.home);
  const toggleSkill = useWorkspaceStore((s) => s.toggleSkill);
  const setTime = useWorkspaceStore((s) => s.setTime);
  const setRisk = useWorkspaceStore((s) => s.setRisk);
  const toggleAsset = useWorkspaceStore((s) => s.toggleAsset);
  const setPaybackMonths = useWorkspaceStore((s) => s.setPaybackMonths);
  const setIncomeTarget = useWorkspaceStore((s) => s.setIncomeTarget);
  const ownsSpace = profile.assets?.includes("owns_space") ?? false;

  return (
    <div className="space-y-3">
      <Group legend="Your experience / skills">
        {SKILLS.map((skill) => (
          <Chip key={skill.id} pressed={profile.skills.includes(skill.id)} onClick={() => toggleSkill(skill.id)}>
            {skill.label}
          </Chip>
        ))}
      </Group>
      <Group legend="Time you can commit">
        {TIMES.map((time) => (
          <Chip
            key={time.id}
            pressed={profile.time === time.id}
            onClick={() => setTime(profile.time === time.id ? null : time.id)}
          >
            {time.label}
          </Chip>
        ))}
      </Group>
      <Group
        legend="Risk comfort"
        hint={
          profile.risk === "low"
            ? "Focuses on safer areas with reliable local data."
            : profile.risk === "medium"
              ? "Uses typical numbers from similar neighborhoods."
              : profile.risk === "high"
                ? "Includes higher-upside leads based on area averages."
                : undefined
        }
      >
        {RISKS.map((risk) => (
          <Chip
            key={risk.id}
            pressed={profile.risk === risk.id}
            onClick={() => setRisk(profile.risk === risk.id ? null : risk.id)}
          >
            {risk.label}
          </Chip>
        ))}
      </Group>
      <Group
        legend="Your space"
        hint={
          ownsSpace
            ? home
              ? "Rent is set to Rp0 for the area around your home pin."
              : "Pin your home on the map to set rent to Rp0 for that spot."
            : undefined
        }
      >
        <Chip pressed={ownsSpace} onClick={() => toggleAsset("owns_space")}>
          I already have a place
        </Chip>
      </Group>
      <Group legend="Target payback time" hint={profile.payback_months ? undefined : `Default ${DEFAULT_PAYBACK} months.`}>
        {PAYBACKS.map((months) => (
          <Chip
            key={months}
            pressed={profile.payback_months === months}
            onClick={() => setPaybackMonths(profile.payback_months === months ? null : months)}
          >
            {months} months
          </Chip>
        ))}
      </Group>
      <Group
        legend="Monthly take-home target"
        hint={
          profile.income_target_idr
            ? "Added as a monthly expense in your daily customer goal."
            : "Not set — shows break-even only."
        }
      >
        {INCOMES.map((idr) => (
          <Chip
            key={idr}
            pressed={profile.income_target_idr === idr}
            onClick={() => setIncomeTarget(profile.income_target_idr === idr ? null : idr)}
          >
            {formatIdr(idr)}
          </Chip>
        ))}
      </Group>
    </div>
  );
}

export function profileSummary(profile: UserProfile): string {
  const parts: string[] = [];
  if (profile.skills.length > 0) {
    parts.push(profile.skills.map((id) => SKILLS.find((s) => s.id === id)?.label ?? id).join(", "));
  }
  if (profile.time) parts.push(TIMES.find((t) => t.id === profile.time)!.label);
  if (profile.risk) parts.push(RISKS.find((r) => r.id === profile.risk)!.label);
  if (profile.assets?.includes("owns_space")) parts.push("Own space");
  if (profile.payback_months) parts.push(`${profile.payback_months} mo payback`);
  if (profile.income_target_idr) parts.push(`${formatIdr(profile.income_target_idr)}/mo goal`);
  return parts.join(" · ");
}
