"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowUpRight, Bookmark, Box, Square, Volume2, VolumeX } from "lucide-react";
import { buttonClass, cx } from "@/components/blueprint/primitives";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import { CitySwitcher } from "./CitySwitcher";
import type { AppMode } from "@/types/citylyst";

export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 24 24" className="shrink-0">
      <path d="M12 1.5 21 6.75v10.5L12 22.5 3 17.25V6.75Z" fill="none" stroke="var(--ink-primary)" strokeWidth="1.25" />
      <path d="M12 7.2 16.2 9.6v4.8L12 16.8 7.8 14.4V9.6Z" fill="var(--signal-orange)" />
    </svg>
  );
}

export function SfxToggle() {
  const sfxEnabled = useWorkspaceStore((s) => s.sfxEnabled);
  const toggleSfx = useWorkspaceStore((s) => s.toggleSfx);
  const Icon = sfxEnabled ? Volume2 : VolumeX;
  return (
    <button
      type="button"
      onClick={toggleSfx}
      aria-pressed={sfxEnabled}
      aria-label="Interface sounds"
      title={sfxEnabled ? "Turn interface sounds off" : "Turn interface sounds on (off by default)"}
      className={cx(
        "mono-label inline-flex h-8 items-center gap-1.5 rounded-bp border px-2 transition-colors duration-200 ease-bp",
        sfxEnabled ? "border-strong bg-ink text-surface" : "border-hairline bg-surface text-ink-2 hover:border-strong hover:text-ink",
      )}
    >
      <Icon aria-hidden size={13} strokeWidth={1.5} />
      {/* Icon only on a phone: with the label, the bar ran 9 px past a 375 px screen and cut off "Guide". */}
      <span className="hidden sm:inline">Sound: {sfxEnabled ? "On" : "Off"}</span>
    </button>
  );
}

export function ViewToggle() {
  const view3d = useWorkspaceStore((s) => s.view3d);
  const toggle3d = useWorkspaceStore((s) => s.toggle3d);
  return (
    <div role="group" aria-label="Map view" className="flex h-8 rounded-bp border border-hairline bg-surface p-0.5">
      {[
        { label: "2D", active: !view3d, Icon: Square },
        { label: "3D", active: view3d, Icon: Box },
      ].map(({ label, active, Icon }) => (
        <button
          key={label}
          type="button"
          aria-pressed={active}
          onClick={() => !active && toggle3d()}
          title={label === "3D" ? "3D view: taller columns mean stronger local demand" : "Flat 2D map"}
          className={cx(
            "mono-label inline-flex items-center gap-1 rounded-[2px] px-2 transition-colors duration-200 ease-bp",
            active ? "bg-ink text-surface" : "text-ink-2 hover:text-ink",
          )}
        >
          <Icon aria-hidden size={12} strokeWidth={1.5} />
          {label}
        </button>
      ))}
    </div>
  );
}

const MODES: { id: AppMode; label: string; short: string; hint: string }[] = [
  { id: "recommend", label: "Recommend", short: "Recommend", hint: "What business should I open?" },
  { id: "find_location", label: "Find a spot", short: "Find spot", hint: "Where should I open this business?" },
  { id: "inspect_point", label: "Check a spot", short: "Check spot", hint: "I have a spot — what fits here?" },
  {
    id: "service_desert",
    label: "Service deserts",
    short: "Deserts",
    hint: "Populated neighborhoods with 0 mapped essential services",
  },
];

export function ModeSwitcher({ className }: { className?: string }) {
  const mode = useWorkspaceStore((s) => s.mode);
  const setMode = useWorkspaceStore((s) => s.setMode);
  return (
    <div
      role="group"
      aria-label="Analysis mode"
      className={cx("flex h-8 rounded-bp border border-hairline bg-surface p-0.5", className)}
    >
      {MODES.map((m) => {
        const active = m.id === mode;
        return (
          <button
            key={m.id}
            type="button"
            aria-pressed={active}
            onClick={() => setMode(m.id)}
            title={m.hint}
            className={cx(
              "inline-flex flex-1 items-center justify-center rounded-[2px] px-2.5 text-[12.5px] font-medium whitespace-nowrap",
              "transition-colors duration-200 ease-bp",
              active ? "bg-ink text-surface" : "text-ink-2 hover:text-ink",
            )}
          >
            <span className="xl:hidden">{m.short}</span>
            <span className="hidden xl:inline">{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/**
 * Shared top bar. `variant="workspace"` adds the mode switcher and map
 * controls; on narrow screens the switcher drops to a second row.
 */
export function ShortlistButton() {
  const count = useWorkspaceStore((s) => s.shortlist.length);
  const setShortlistOpen = useWorkspaceStore((s) => s.setShortlistOpen);
  return (
    <button
      type="button"
      onClick={() => setShortlistOpen(true)}
      title="Open saved shortlist & export Launch Blueprints"
      className={cx(
        "mono-label inline-flex h-8 items-center gap-1.5 rounded-bp border px-2 transition-colors duration-200 ease-bp",
        count > 0
          ? "border-strong bg-signal-soft text-ink hover:bg-signal"
          : "border-hairline bg-surface text-ink-2 hover:border-strong hover:text-ink",
      )}
    >
      <Bookmark aria-hidden size={12} strokeWidth={1.75} fill={count > 0 ? "currentColor" : "none"} />
      <span className="hidden sm:inline">Shortlist</span>
      {count > 0 && (
        <span className="inline-flex size-4 items-center justify-center rounded-[2px] bg-ink font-mono text-[10px] font-semibold text-surface">
          {count}
        </span>
      )}
    </button>
  );
}

export function TopNav({ variant = "site", active }: { variant?: "site" | "workspace"; active?: "home" | "methodology" }) {
  const isWorkspace = variant === "workspace";
  let right: ReactNode;
  if (isWorkspace) {
    right = (
      <>
        <ShortlistButton />
        <ViewToggle />
        <SfxToggle />
        <Link
          href="/methodology"
          className={cx(buttonClass("ghost", "sm"), "px-2")}
          title="How scores are calculated and tested"
        >
          <span className="hidden md:inline">How it works</span>
          <span className="md:hidden">Guide</span>
          <ArrowUpRight aria-hidden size={13} strokeWidth={1.5} />
        </Link>
      </>
    );
  } else {
    right = (
      <>
        <Link
          href="/methodology"
          aria-current={active === "methodology" ? "page" : undefined}
          className={cx(buttonClass("ghost", "sm"), active === "methodology" && "bg-subtle text-ink")}
        >
          How it works
        </Link>
        {/* Sounds only matter in the workspace; drop the toggle where the bar is tight. */}
        <span className="hidden sm:inline-flex">
          <SfxToggle />
        </span>
        <Link href="/explore" className={buttonClass("primary", "sm")}>
          <span className="sm:hidden">Explore</span>
          <span className="hidden sm:inline">Open workspace</span>
        </Link>
      </>
    );
  }

  return (
    <header className="relative z-30 shrink-0 border-b border-hairline bg-surface">
      <div className="flex h-12 items-center gap-2 px-3 sm:gap-3 sm:px-4">
        <Link href="/" className="flex items-center gap-2" aria-label="Citylyst home">
          <BrandMark />
          <span className="text-[15px] font-bold tracking-[0.04em]">CITYLYST</span>
          <span className="mono-label hidden text-ink-3 sm:inline">v0.3</span>
        </Link>
        <CitySwitcher className="hidden border-l border-hairline pl-3 md:flex" />
        {isWorkspace && <ModeSwitcher className="ml-2 hidden lg:flex" />}
        <div className="ml-auto flex items-center gap-1.5">{right}</div>
      </div>
      {isWorkspace && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 border-t border-hairline px-3 py-1.5 lg:hidden">
          <CitySwitcher className="shrink-0 md:hidden" />
          {/* The city picker is as wide as its longest name. On a phone that leaves too little
              for three modes, so the switcher keeps its full width and takes the next line
              instead of pushing "Check spot" off the screen. */}
          <ModeSwitcher className="min-w-max flex-1" />
        </div>
      )}
    </header>
  );
}
