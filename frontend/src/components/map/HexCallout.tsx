"use client";

import { Marker } from "react-map-gl/maplibre";
import { formatDecimal, formatSigned } from "@/lib/format";
import type { LngLat } from "@/types/citylyst";

/**
 * Leader-line annotation pinned to a hexagon — the "instruction manual" call-out.
 * Purely informational, so it never intercepts pointer events. `side` flips it
 * so the card stays inside the map when the hexagon is near the right edge.
 */
export function HexCallout({
  position,
  title,
  expected,
  existing,
  gap,
  note,
  side = "right",
}: {
  position: LngLat;
  title: string;
  expected: number;
  existing: number;
  gap: number;
  note?: string;
  side?: "left" | "right";
}) {
  const left = side === "left";
  return (
    <Marker
      longitude={position[0]}
      latitude={position[1]}
      anchor={left ? "bottom-right" : "bottom-left"}
      style={{ pointerEvents: "none", zIndex: 3 }}
    >
      <div className="relative h-[92px] w-[250px]">
        <svg
          aria-hidden
          width="74"
          height="62"
          className="absolute bottom-0 overflow-visible text-ink"
          style={left ? { right: 0, transform: "scaleX(-1)" } : { left: 0 }}
        >
          <path
            d="M0 62 L42 14 L74 14"
            fill="none"
            stroke="currentColor"
            strokeWidth="1"
            className="bp-draw"
            style={{ ["--dash" as string]: 110 }}
          />
          <circle cx="0" cy="62" r="3" fill="currentColor" />
        </svg>
        <div
          className="absolute top-0 max-w-[176px] border border-strong bg-surface px-2 py-1.5 shadow-float"
          style={left ? { right: 74 } : { left: 74 }}
        >
          <p className="mono-label truncate text-signal-text">{title}</p>
          <p className="mt-0.5 font-mono text-[11.5px] leading-tight text-ink">
            {formatDecimal(expected)} exp vs {existing} here
          </p>
          <p className="truncate font-mono text-[11.5px] leading-tight text-ink-2">
            gap {formatSigned(gap)}
            {note ? ` · ${note}` : ""}
          </p>
        </div>
      </div>
    </Marker>
  );
}
