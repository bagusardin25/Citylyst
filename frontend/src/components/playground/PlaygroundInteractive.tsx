"use client";

import { useState } from "react";
import { Button, Chip, MonoLabel } from "@/components/blueprint/primitives";
import { playSfx, type SfxName } from "@/lib/sound/sfx";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";

const SOUNDS: { name: SfxName; label: string; note: string }[] = [
  { name: "tick", label: "tick", note: "select a hexagon or tab" },
  { name: "step", label: "step", note: "an agent step completes" },
  { name: "ready", label: "ready", note: "ranking is ready" },
];

export function PlaygroundInteractive() {
  const sfxEnabled = useWorkspaceStore((s) => s.sfxEnabled);
  const [chips, setChips] = useState<string[]>(["Part-time"]);
  const [value, setValue] = useState(40);

  return (
    <div className="mt-4 grid gap-4 md:grid-cols-3">
      <div className="border border-hairline bg-surface p-3">
        <MonoLabel>Chips</MonoLabel>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {["Full-time", "Part-time", "Passive"].map((label) => (
            <Chip
              key={label}
              pressed={chips.includes(label)}
              onClick={() => setChips((current) => (current.includes(label) ? current.filter((c) => c !== label) : [...current, label]))}
            >
              {label}
            </Chip>
          ))}
        </div>
      </div>
      <div className="border border-hairline bg-surface p-3">
        <div className="flex items-baseline justify-between">
          <MonoLabel as="label">Range slider</MonoLabel>
          <span className="font-mono text-[12px]">{value}%</span>
        </div>
        <input
          type="range"
          aria-label="Sample range"
          min={0}
          max={100}
          value={value}
          onChange={(event) => setValue(Number(event.target.value))}
          className="bp-range mt-1"
          style={{ ["--fill" as string]: `${value}%` }}
        />
      </div>
      <div className="border border-hairline bg-surface p-3">
        <MonoLabel>Micro-sounds · {sfxEnabled ? "on" : "off — enable SFX in the top bar"}</MonoLabel>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {SOUNDS.map((sound) => (
            <Button
              key={sound.name}
              size="sm"
              disabled={!sfxEnabled}
              title={sound.note}
              onClick={() => playSfx(sound.name)}
            >
              {sound.label}
            </Button>
          ))}
        </div>
      </div>
    </div>
  );
}
