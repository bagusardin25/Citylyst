"use client";

import { Chip } from "@/components/blueprint/primitives";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { RiskTolerance, TimeAvailability } from "@/types/citylyst";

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
  { id: "low", label: "Low" },
  { id: "medium", label: "Medium" },
  { id: "high", label: "High" },
];

function Group({ legend, children }: { legend: string; children: React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mono-label text-ink-3">{legend}</legend>
      <div className="mt-1.5 flex flex-wrap gap-1.5">{children}</div>
    </fieldset>
  );
}

/**
 * Three quick questions that turn a location score into a personal fit label.
 * Inline and optional: it never blocks the map or the run.
 */
export function ProfileIntake() {
  const profile = useWorkspaceStore((s) => s.profile);
  const toggleSkill = useWorkspaceStore((s) => s.toggleSkill);
  const setTime = useWorkspaceStore((s) => s.setTime);
  const setRisk = useWorkspaceStore((s) => s.setRisk);

  return (
    <div className="space-y-3">
      <Group legend="Background / skills">
        {SKILLS.map((skill) => (
          <Chip key={skill.id} pressed={profile.skills.includes(skill.id)} onClick={() => toggleSkill(skill.id)}>
            {skill.label}
          </Chip>
        ))}
      </Group>
      <Group legend="Time you can give">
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
      <Group legend="Risk tolerance">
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
    </div>
  );
}

export function profileSummary(profile: { skills: string[]; time: TimeAvailability | null; risk: RiskTolerance | null }): string {
  const parts: string[] = [];
  if (profile.skills.length > 0) {
    parts.push(profile.skills.map((id) => SKILLS.find((s) => s.id === id)?.label ?? id).join(", "));
  }
  if (profile.time) parts.push(TIMES.find((t) => t.id === profile.time)!.label);
  if (profile.risk) parts.push(`${RISKS.find((r) => r.id === profile.risk)!.label} risk`);
  return parts.join(" · ");
}
