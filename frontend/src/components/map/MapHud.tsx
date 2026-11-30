"use client";

import { useState } from "react";
import { ChevronDown, Layers, Maximize } from "lucide-react";
import { FixtureBadge, cx } from "@/components/blueprint/primitives";
import { IS_FIXTURE } from "@/lib/api/client";
import { formatCoord } from "@/lib/format";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import { GAP_STOPS } from "./layers";

function LayerToggle({
  label,
  checked,
  onChange,
  swatch,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  swatch: React.ReactNode;
}) {
  return (
    <label className="flex min-h-7 cursor-pointer items-center gap-2 text-[12px] text-ink-2 hover:text-ink">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-3.5 cursor-pointer accent-[var(--ink-primary)]"
      />
      {swatch}
      {label}
    </label>
  );
}

export function MapHud({
  layerLabel,
  loading,
  hover,
  defaultOpen = true,
}: {
  layerLabel: string | null;
  loading: boolean;
  hover: { h3: string; lat: number; lng: number } | null;
  defaultOpen?: boolean;
}) {
  const showCompetitors = useWorkspaceStore((s) => s.showCompetitors);
  const showAnchors = useWorkspaceStore((s) => s.showAnchors);
  const setLayer = useWorkspaceStore((s) => s.setLayer);
  const resetCamera = useWorkspaceStore((s) => s.resetCamera);
  const [open, setOpen] = useState(defaultOpen);

  return (
    <div className="pointer-events-none absolute left-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-col items-start gap-2">
      <div className="pointer-events-auto w-[272px] max-w-full border border-hairline bg-surface/95 shadow-float backdrop-blur-[2px]">
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex w-full items-center gap-2 px-2.5 py-2 text-left"
        >
          <Layers aria-hidden size={14} strokeWidth={1.5} className="shrink-0 text-ink-3" />
          <span className="min-w-0 flex-1">
            <span className="mono-label block text-ink-3">Layer · H3 res-9</span>
            <span className="block truncate font-mono text-[12px] text-ink">
              {loading ? "Loading layer…" : (layerLabel ?? "No layer yet — run an analysis")}
            </span>
          </span>
          <ChevronDown
            aria-hidden
            size={14}
            strokeWidth={1.5}
            className={cx("shrink-0 text-ink-3 transition-transform duration-200 ease-bp", open && "rotate-180")}
          />
        </button>
        {open && (
          <div className="border-t border-hairline px-2.5 py-2">
            <dl className="grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 font-mono text-[11px]">
              <dt className="text-ink-3">CELL</dt>
              <dd className="truncate text-ink">{hover?.h3 ?? "—"}</dd>
              <dt className="text-ink-3">POS</dt>
              <dd className="truncate text-ink">{hover ? formatCoord(hover.lat, hover.lng) : "—"}</dd>
            </dl>
            <div className="mt-2 flex flex-wrap gap-x-4 border-t border-hairline pt-1.5">
              <LayerToggle
                label="Competitors"
                checked={showCompetitors}
                onChange={(value) => setLayer("showCompetitors", value)}
                swatch={<span aria-hidden className="size-2 rounded-full bg-ink ring-1 ring-surface" />}
              />
              <LayerToggle
                label="Anchors"
                checked={showAnchors}
                onChange={(value) => setLayer("showAnchors", value)}
                swatch={<span aria-hidden className="size-2.5 rounded-full border-2 border-blueprint bg-surface" />}
              />
            </div>
          </div>
        )}
      </div>
      <div className="pointer-events-auto flex flex-wrap items-center gap-1.5">
        {IS_FIXTURE && <FixtureBadge className="shadow-float" />}
        <button
          type="button"
          onClick={resetCamera}
          className="mono-label inline-flex h-7 items-center gap-1 rounded-bp border border-hairline bg-surface px-1.5 text-ink-2 shadow-float hover:border-strong hover:text-ink"
        >
          <Maximize aria-hidden size={11} strokeWidth={1.5} />
          City view
        </button>
      </div>
    </div>
  );
}

export function MapLegend({ visible }: { visible: boolean }) {
  const gradient = GAP_STOPS.map((stop, i) => {
    const [r, g, b] = stop.color;
    return `rgb(${r} ${g} ${b}) ${(i / (GAP_STOPS.length - 1)) * 100}%`;
  }).join(", ");

  return (
    <div className="pointer-events-none absolute bottom-3 left-3 z-10 max-w-[calc(100%-1.5rem)]">
      <div className="pointer-events-auto w-[272px] max-w-full border border-hairline bg-surface/95 px-2.5 py-2 shadow-float backdrop-blur-[2px]">
        {visible && (
          <>
            <div className="flex items-baseline justify-between">
              <span className="mono-label text-ink">Opportunity gap</span>
              <span className="mono-label text-ink-3">expected − existing</span>
            </div>
            <div
              aria-hidden
              className="mt-1.5 h-2 border border-hairline"
              style={{ background: `linear-gradient(to right, ${gradient})` }}
            />
            <div className="mt-1 flex justify-between font-mono text-[10px] text-ink-3">
              {GAP_STOPS.map((stop) => (
                <span key={stop.gap}>{stop.label}</span>
              ))}
            </div>
            <div className="mt-0.5 flex justify-between font-mono text-[10px] text-ink-2">
              <span>Saturated</span>
              <span>Balanced</span>
              <span>High gap</span>
            </div>
            <p className="mt-1.5 border-t border-hairline pt-1.5 text-[11px] leading-snug text-ink-3">
              Faded cells are below the feasibility threshold (outside the city&apos;s top 25%). In 3D, height =
              feasibility.
            </p>
          </>
        )}
        <p className={cx("font-mono text-[10px] leading-snug text-ink-3", visible && "mt-1.5 border-t border-hairline pt-1.5")}>
          Data: {IS_FIXTURE ? "Overture · Foursquare OS · OSM · WorldPop" : "Overture · OSM · Meta HRSL · BPS"}
        </p>
      </div>
    </div>
  );
}
