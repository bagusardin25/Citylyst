"use client";

import { useEffect, useState } from "react";
import { ChevronDown, Layers, Map as MapIcon, Maximize, Satellite, type LucideIcon } from "lucide-react";
import { PlaceSearchBox } from "@/components/agent/PlaceSearchBox";
import { FixtureBadge, cx } from "@/components/blueprint/primitives";
import { IS_FIXTURE } from "@/lib/api/client";
import { formatCoord } from "@/lib/format";
import { useI18n } from "@/lib/useI18n";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { Basemap } from "./BlueprintMap";
import { GAP_STOPS } from "./layers";
import { usePointer, type PointerStore } from "./MapTooltip";

const BASEMAPS: { id: Basemap; label: string; title: string; Icon: LucideIcon }[] = [
  { id: "map", label: "Map", title: "Street map", Icon: MapIcon },
  { id: "satellite", label: "Satellite", title: "Aerial imagery with street names on top", Icon: Satellite },
];

/** Street atlas or aerial imagery under the data layers. Always visible, even when the panel is folded. */
function BasemapSwitch() {
  const basemap = useWorkspaceStore((s) => s.basemap);
  const setBasemap = useWorkspaceStore((s) => s.setBasemap);
  const { t, bi } = useI18n();
  return (
    <div
      role="group"
      aria-label={bi("Base map", "Peta dasar")}
      className="inline-flex h-7 overflow-hidden rounded-bp border border-hairline bg-surface shadow-float"
    >
      {BASEMAPS.map(({ id, title, Icon }) => {
        const active = basemap === id;
        const label = id === "map" ? t("hud.basemapMap") : t("hud.basemapSat");
        return (
          <button
            key={id}
            type="button"
            title={title}
            aria-pressed={active}
            onClick={() => setBasemap(id)}
            className={cx(
              "mono-label inline-flex items-center gap-1 px-1.5 transition-colors duration-150 ease-bp",
              active ? "bg-ink text-surface" : "text-ink-2 hover:text-ink",
            )}
          >
            <Icon aria-hidden size={11} strokeWidth={1.5} />
            {label}
          </button>
        );
      })}
    </div>
  );
}

function LayerToggle({
  label,
  title,
  checked,
  onChange,
  swatch,
}: {
  label: string;
  title?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  swatch: React.ReactNode;
}) {
  return (
    <label title={title} className="flex min-h-7 cursor-pointer items-center gap-2 text-[12px] text-ink-2 hover:text-ink">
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

/** How the hexagons are being drawn right now, which decides what the legend has to explain. */
export type LegendView = "flat" | "outline" | "columns";

const LEGEND_NOTE: Record<LegendView, string> = {
  flat: "In 3D, taller bars mean stronger demand.",
  outline: "Up close, areas are drawn as outlines so you can read the streets. Colors mean the same.",
  columns: "Taller bars mean stronger demand. Bars are see-through so you can read the streets.",
};

/** The colour scale and the note under it, shared by the desktop legend and the mobile panel. */
function LegendScale({ view }: { view: LegendView }) {
  const { bi } = useI18n();
  const gradient = GAP_STOPS.map((stop, i) => {
    const [r, g, b] = stop.color;
    return `rgb(${r} ${g} ${b}) ${(i / (GAP_STOPS.length - 1)) * 100}%`;
  }).join(", ");

  return (
    <>
      <div className="flex items-baseline justify-between">
        <span className="mono-label text-ink">{bi("Room to open", "Ruang buka")}</span>
        <span className="mono-label text-ink-3">{bi("typical − existing", "wajar − ada")}</span>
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
      <div className="mt-0.5 flex justify-between text-[10.5px] text-ink-2">
        <span>{bi("Crowded", "Padat")}</span>
        <span>{bi("Balanced", "Seimbang")}</span>
        <span>{bi("More room", "Peluang")}</span>
      </div>
      <p className="mt-1.5 border-t border-hairline pt-1.5 text-[11px] leading-snug text-ink-3">
        {bi(
          `Faded areas have lower local demand (outside the city's top 25%). ${LEGEND_NOTE[view]}`,
          "Area pudar punya permintaan lokal lebih rendah (di luar 25% teratas kota).",
        )}
      </p>
    </>
  );
}

/** The line naming whatever is under the pointer. It alone re-renders as the pointer moves. */
function PointerReadout({ pointer }: { pointer: PointerStore }) {
  const at = usePointer(pointer);
  const { bi } = useI18n();
  return (
    <p className="mt-1.5 truncate border-t border-hairline pt-1.5 font-mono text-[10.5px] text-ink-3">
      {at
        ? at.cell
          ? `${at.cell.area_name} · ${formatCoord(at.lat, at.lng, 3)}`
          : formatCoord(at.lat, at.lng, 4)
        : bi("Hover the map to preview any area", "Arahkan kursor ke peta untuk melihat nama area")}
    </p>
  );
}

export function MapHud({
  layerLabel,
  loading,
  pointer,
  defaultOpen = true,
  legendView = null,
  onLayoutChange,
}: {
  layerLabel: string | null;
  loading: boolean;
  pointer: PointerStore;
  defaultOpen?: boolean;
  /** Set on narrow screens, where the separate legend has no room: the scale moves in here. */
  legendView?: LegendView | null;
  /** Called when the panel changes size, so marks on the map can move out from under it. */
  onLayoutChange?: () => void;
}) {
  const showCells = useWorkspaceStore((s) => s.showCells);
  const showCompetitors = useWorkspaceStore((s) => s.showCompetitors);
  const showAnchors = useWorkspaceStore((s) => s.showAnchors);
  const setLayer = useWorkspaceStore((s) => s.setLayer);
  const resetCamera = useWorkspaceStore((s) => s.resetCamera);
  const flyTo = useWorkspaceStore((s) => s.flyTo);
  const mode = useWorkspaceStore((s) => s.mode);
  const inspectAt = useWorkspaceStore((s) => s.inspectAt);
  const { t, bi } = useI18n();
  const [open, setOpen] = useState(defaultOpen);
  const hasLegend = Boolean(legendView);

  useEffect(() => {
    onLayoutChange?.();
  }, [hasLegend, onLayoutChange, open]);

  return (
    <div className="pointer-events-none absolute left-3 top-3 z-10 flex max-w-[calc(100%-1.5rem)] flex-col items-start gap-2">
      <div data-map-obstacle className="pointer-events-auto w-[272px] max-w-full shadow-float">
        <PlaceSearchBox
          compact
          clearOnSelect={false}
          placeholder={t("hud.searchPlaceholder")}
          ariaLabel={bi("Jump map to a neighborhood or landmark", "Pindah peta ke kelurahan atau landmark")}
          onSelect={(place) => {
            flyTo(place.position, 14.3, 15);
            if (mode === "inspect_point") {
              void inspectAt(place.position);
            }
          }}
        />
      </div>
      <div
        data-map-obstacle
        className="pointer-events-auto w-[272px] max-w-full border border-hairline bg-surface/95 shadow-float backdrop-blur-[2px]"
      >
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          className="flex w-full items-center gap-2 px-2.5 py-2 text-left"
        >
          <Layers aria-hidden size={14} strokeWidth={1.5} className="shrink-0 text-ink-3" />
          <span className="min-w-0 flex-1">
            <span className="mono-label block text-ink-3">{bi("Map view", "Lapisan peta")}</span>
            <span className="block truncate text-[12.5px] font-medium text-ink">
              {loading ? bi("Loading map…", "Memuat peta…") : (layerLabel ?? bi("Run a search to color the map", "Jalankan pencarian untuk mewarnai peta"))}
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
            <div className="flex flex-wrap gap-x-4">
              <LayerToggle
                label={bi("Room to open", "Ruang buka")}
                title={bi(
                  "The colored hexagons. Turn them off to read the street map underneath.",
                  "Heksagon berwarna. Matikan untuk membaca peta jalan di bawahnya.",
                )}
                checked={showCells}
                onChange={(value) => setLayer("showCells", value)}
                swatch={
                  <span
                    aria-hidden
                    className="size-2.5 bg-signal"
                    style={{ clipPath: "polygon(25% 6%, 75% 6%, 100% 50%, 75% 94%, 25% 94%, 0 50%)" }}
                  />
                }
              />
              <LayerToggle
                label={bi("Existing shops", "Usaha eksisting")}
                title={bi(
                  "Businesses of this type already operating (visible when zoomed in)",
                  "Usaha sejenis yang sudah tercatat beroperasi (tampil saat zoom dekat)",
                )}
                checked={showCompetitors}
                onChange={(value) => setLayer("showCompetitors", value)}
                swatch={<span aria-hidden className="size-2 rounded-full bg-ink ring-1 ring-surface" />}
              />
              <LayerToggle
                label={bi("Crowd pullers", "Penarik ramai")}
                title={bi(
                  "Nearby campuses, markets, malls, hospitals, offices, and transit hubs",
                  "Kampus, pasar, mal, rumah sakit, perkantoran, dan stasiun terdekat",
                )}
                checked={showAnchors}
                onChange={(value) => setLayer("showAnchors", value)}
                swatch={<span aria-hidden className="size-2.5 rounded-full border-2 border-blueprint bg-surface" />}
              />
            </div>
            <PointerReadout pointer={pointer} />
            {legendView && (
              <div className="mt-1.5 border-t border-hairline pt-1.5">
                <LegendScale view={legendView} />
              </div>
            )}
          </div>
        )}
      </div>
      <div data-map-obstacle className="pointer-events-auto flex flex-wrap items-center gap-1.5">
        {IS_FIXTURE && <FixtureBadge className="shadow-float" />}
        <BasemapSwitch />
        <button
          type="button"
          onClick={resetCamera}
          className="mono-label inline-flex h-7 items-center gap-1 rounded-bp border border-hairline bg-surface px-1.5 text-ink-2 shadow-float hover:border-strong hover:text-ink"
        >
          <Maximize aria-hidden size={11} strokeWidth={1.5} />
          {bi("Reset view", "Reset peta")}
        </button>
      </div>
    </div>
  );
}

export function MapLegend({ visible, view }: { visible: boolean; view: LegendView }) {
  return (
    <div className="pointer-events-none absolute bottom-3 left-3 z-10 max-w-[calc(100%-1.5rem)]">
      <div
        data-map-obstacle
        className="pointer-events-auto w-[272px] max-w-full border border-hairline bg-surface/95 px-2.5 py-2 shadow-float backdrop-blur-[2px]"
      >
        {visible && <LegendScale view={view} />}
        <p className={cx("font-mono text-[10px] leading-snug text-ink-3", visible && "mt-1.5 border-t border-hairline pt-1.5")}>
          Data: {IS_FIXTURE ? "Overture · Foursquare OS · OSM · WorldPop" : "Overture · OSM · Meta HRSL · BPS"}
        </p>
      </div>
    </div>
  );
}
