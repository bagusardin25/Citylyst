"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Marker, type MapLayerMouseEvent, type MapRef } from "react-map-gl/maplibre";
import type { MapboxOverlay } from "@deck.gl/mapbox";
import { cellToLatLng, latLngToCell } from "h3-js";
import { Crosshair, Home } from "lucide-react";
import { cx } from "@/components/blueprint/primitives";
import { api } from "@/lib/api/client";
import { cityMeta } from "@/lib/city";
import { formatCoord, formatDecimal, formatSigned } from "@/lib/format";
import { usePrefersReducedMotion } from "@/lib/hooks";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { AnchorPoint, BusinessType, HexCell, LngLat, PoiPoint } from "@/types/citylyst";
import { BlueprintMap } from "./BlueprintMap";
import { HexCallout } from "./HexCallout";
import { MapHud, MapLegend } from "./MapHud";
import {
  BLUEPRINT,
  INK,
  SIGNAL,
  anchorLayer,
  competitorLayer,
  gapHexLayer,
  outlineHexLayer,
  peerArcLayer,
  ringLayer,
} from "./layers";

// Column heights were tuned at Surabaya's city view; every city scales from the same reference.
const REFERENCE_ZOOM = 11.15;
const FLY_MS = 1500;
const PITCH_3D = 50;
const BEARING_3D = -14;

interface HoverState {
  x: number;
  y: number;
  lat: number;
  lng: number;
  h3: string;
  /** Pointer is near the right edge, so the tooltip opens to the left. */
  flip: boolean;
  cell?: HexCell;
  anchor?: AnchorPoint;
}

function elevationScaleFor(zoom: number): number {
  // Columns must stay readable at city scale without burying the street view.
  // Feasibility 100 ≈ 2.8 km tall at city zoom, shrinking to a few hundred metres at street zoom.
  return Math.min(34, Math.max(2.5, 28 * Math.pow(2, -(zoom - REFERENCE_ZOOM) * 0.9)));
}

export default function CityMapCanvas({
  businessTypes,
  compact = false,
}: {
  businessTypes: BusinessType[];
  /** Narrow screens: a bottom sheet covers the lower half, so chrome shrinks and the camera aims higher. */
  compact?: boolean;
}) {
  const mapRef = useRef<MapRef>(null);
  const overlayRef = useRef<MapboxOverlay | null>(null);
  const frame = useRef(0);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingMove = useRef<{ x: number; y: number; lng: number; lat: number } | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  const mode = useWorkspaceStore((s) => s.mode);
  const view3d = useWorkspaceStore((s) => s.view3d);
  const heatmapBusinessId = useWorkspaceStore((s) => s.heatmapBusinessId);
  const selected = useWorkspaceStore((s) => s.selected);
  const hoveredRecId = useWorkspaceStore((s) => s.hoveredRecId);
  const result = useWorkspaceStore((s) => s.result);
  const camera = useWorkspaceStore((s) => s.camera);
  const home = useWorkspaceStore((s) => s.home);
  const maxDistanceKm = useWorkspaceStore((s) => s.maxDistanceKm);
  const pinMode = useWorkspaceStore((s) => s.pinMode);
  const inspectPoint = useWorkspaceStore((s) => s.inspectPoint);
  const peerFlash = useWorkspaceStore((s) => s.peerFlash);
  const showPeers = useWorkspaceStore((s) => s.showPeers);
  const showCompetitors = useWorkspaceStore((s) => s.showCompetitors);
  const showAnchors = useWorkspaceStore((s) => s.showAnchors);
  const setHome = useWorkspaceStore((s) => s.setHome);
  const inspectAt = useWorkspaceStore((s) => s.inspectAt);
  const selectCell = useWorkspaceStore((s) => s.selectCell);
  const selectRecommendation = useWorkspaceStore((s) => s.selectRecommendation);
  const setHoveredRec = useWorkspaceStore((s) => s.setHoveredRec);

  const [layerData, setLayerData] = useState<{ businessId: string; cells: HexCell[]; competitors: PoiPoint[] } | null>(
    null,
  );
  const [layerError, setLayerError] = useState(false);
  const [anchors, setAnchors] = useState<AnchorPoint[]>([]);
  const [zoom, setZoom] = useState(() => cityMeta().zoom);
  const [hover, setHover] = useState<HoverState | null>(null);
  const [mapReady, setMapReady] = useState(false);
  const [extruded, setExtruded] = useState(false);
  const [lift, setLift] = useState(0);
  // Bumped when the camera settles, so screen-space decisions (callout side) re-evaluate.
  const [, setSettled] = useState(0);

  /* ------------------------------------------------------------- data */
  useEffect(() => {
    let alive = true;
    api
      .anchors()
      .then((data) => alive && setAnchors(data))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (!heatmapBusinessId) return;
    let alive = true;
    setLayerError(false);
    Promise.all([api.cellLayer(heatmapBusinessId), api.competitors(heatmapBusinessId)])
      .then(([layer, competitors]) => {
        if (alive) setLayerData({ businessId: heatmapBusinessId, cells: layer.cells, competitors });
      })
      .catch(() => alive && setLayerError(true));
    return () => {
      alive = false;
    };
  }, [heatmapBusinessId]);

  const layerLoading = Boolean(heatmapBusinessId) && layerData?.businessId !== heatmapBusinessId && !layerError;
  const activeLayer = heatmapBusinessId ? layerData : null;
  const activeBusiness = businessTypes.find((b) => b.id === (activeLayer?.businessId ?? heatmapBusinessId));

  /* ----------------------------------------------------------- camera */
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !camera) return;
    const pose = {
      center: camera.center,
      zoom: compact ? camera.zoom - 0.6 : camera.zoom,
      pitch: view3d ? PITCH_3D : 0,
      bearing: (view3d ? BEARING_3D : 0) + (view3d ? (camera.bearing ?? 0) : 0),
      // The sheet rests at 52dvh, so that much of the map's lower edge is covered.
      padding: { top: 0, left: 0, right: 0, bottom: compact ? Math.round(window.innerHeight * 0.52) : 0 },
    };
    if (settleTimer.current) clearTimeout(settleTimer.current);
    if (reducedMotion) {
      map.jumpTo(pose);
    } else {
      map.flyTo({ ...pose, duration: FLY_MS, essential: true });
      // Flights are frame-driven: in a background or occluded tab they get no frames and
      // never land. If the camera is not at its target once the flight should be over
      // (and the user has not taken the wheel), apply the pose directly.
      settleTimer.current = setTimeout(() => {
        const center = map.getCenter();
        const arrived =
          Math.abs(center.lng - pose.center[0]) + Math.abs(center.lat - pose.center[1]) < 0.002 &&
          Math.abs(map.getZoom() - pose.zoom) < 0.1;
        if (!arrived) map.jumpTo(pose);
      }, FLY_MS + 600);
    }
    // The 2D/3D pose is handled by its own effect; this one only reacts to new commands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, mapReady]);

  useEffect(
    () => () => {
      if (settleTimer.current) clearTimeout(settleTimer.current);
    },
    [],
  );

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady) return;
    const pose = { pitch: view3d ? PITCH_3D : 0, bearing: view3d ? BEARING_3D : 0 };
    // Skip when already in pose: easeTo would otherwise cancel a camera flight in progress.
    const inPose = Math.abs(map.getPitch() - pose.pitch) < 0.5 && Math.abs(map.getBearing() - pose.bearing) < 0.5;
    if (!inPose) {
      if (reducedMotion) map.jumpTo(pose);
      else map.easeTo({ ...pose, duration: 900 });
    }

    // Raise columns after the layer is extruded, lower them before it flattens.
    let timer: ReturnType<typeof setTimeout> | undefined;
    let raf = 0;
    if (view3d) {
      setExtruded(true);
      raf = requestAnimationFrame(() => setLift(1));
    } else {
      setLift(0);
      timer = setTimeout(() => setExtruded(false), reducedMotion ? 0 : 680);
    }
    return () => {
      if (timer) clearTimeout(timer);
      cancelAnimationFrame(raf);
    };
  }, [view3d, mapReady, reducedMotion]);

  /* ------------------------------------------------------- deck layers */
  const recommendations = result?.recommendations;
  const hoveredRec = recommendations?.find((r) => r.id === hoveredRecId);
  const inspectCell = useMemo(
    () => (inspectPoint ? latLngToCell(inspectPoint[1], inspectPoint[0], 9) : null),
    [inspectPoint],
  );

  const layers = useMemo(() => {
    const list = [];
    if (activeLayer) {
      list.push(
        gapHexLayer({
          cells: activeLayer.cells,
          businessId: activeLayer.businessId,
          extruded,
          elevationScale: lift * elevationScaleFor(zoom),
          // Flat cells go translucent at street zoom so roads and labels show through.
          opacity: extruded ? 1 : Math.min(1, Math.max(0.5, 1 - (zoom - 12.5) * 0.28)),
        }),
      );
    }
    if (home && mode === "recommend") {
      list.push(
        ringLayer({ id: "home-ring", center: home, radiusM: maxDistanceKm * 1000, color: BLUEPRINT, fillAlpha: 8 }),
      );
    }
    if (selected) {
      list.push(
        ringLayer({
          id: "catchment",
          center: selected.centroid,
          radiusM: selected.catchment_radius_m,
          color: INK,
          fillAlpha: 10,
        }),
      );
    }
    const peers = selected && showPeers ? selected.comparable_areas.peer_cells : null;
    if (peers && selected) {
      list.push(outlineHexLayer({ id: "peer-cells", cells: peers.map((p) => p.h3_index), color: BLUEPRINT, width: 2 }));
      list.push(
        peerArcLayer(
          selected.centroid,
          peers.map((p) => p.centroid),
        ),
      );
    } else if (peerFlash) {
      list.push(outlineHexLayer({ id: "peer-cells", cells: peerFlash.cells, color: BLUEPRINT, width: 2 }));
      list.push(
        peerArcLayer(
          peerFlash.origin,
          peerFlash.cells.map((h) => {
            const [lat, lng] = cellToLatLng(h);
            return [lng, lat] as LngLat;
          }),
        ),
      );
    }
    if (activeLayer && showCompetitors && zoom >= 12.4) list.push(competitorLayer(activeLayer.competitors));
    if (showAnchors) list.push(anchorLayer(anchors));
    if (hoveredRec && hoveredRec.id !== selected?.id) {
      list.push(outlineHexLayer({ id: "hover-cell", cells: [hoveredRec.h3_index], color: SIGNAL, width: 2.5 }));
    }
    if (inspectCell && mode === "inspect_point") {
      list.push(outlineHexLayer({ id: "inspect-cell", cells: [inspectCell], color: INK, width: 2.5 }));
    }
    if (selected) {
      list.push(outlineHexLayer({ id: "selected-cell", cells: [selected.h3_index], color: INK, width: 3 }));
    }
    return list;
  }, [
    activeLayer,
    anchors,
    extruded,
    home,
    hoveredRec,
    inspectCell,
    lift,
    maxDistanceKm,
    mode,
    peerFlash,
    selected,
    showAnchors,
    showCompetitors,
    showPeers,
    zoom,
  ]);

  /* ------------------------------------------------------ interactions */
  // The user grabbed the map: their gesture wins over any pending camera correction.
  const cancelSettle = useCallback(() => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = null;
  }, []);

  const handleOverlay = useCallback((overlay: MapboxOverlay | null) => {
    overlayRef.current = overlay;
  }, []);

  const handleMouseMove = useCallback((event: MapLayerMouseEvent) => {
    pendingMove.current = { x: event.point.x, y: event.point.y, lng: event.lngLat.lng, lat: event.lngLat.lat };
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      const p = pendingMove.current;
      if (!p) return;
      let picked: { layer?: { id: string } | null; object?: unknown } | null = null;
      try {
        picked = overlayRef.current?.pickObject({ x: p.x, y: p.y, radius: 2 }) ?? null;
      } catch {
        picked = null;
      }
      const cell = picked?.layer?.id === "gap-hex" ? (picked.object as HexCell) : undefined;
      const anchor = picked?.layer?.id === "anchors" ? (picked.object as AnchorPoint) : undefined;
      setHover({
        x: p.x,
        y: p.y,
        lat: p.lat,
        lng: p.lng,
        h3: cell?.h3_index ?? latLngToCell(p.lat, p.lng, 9),
        flip: p.x > (mapRef.current?.getContainer().clientWidth ?? Infinity) - 250,
        cell,
        anchor,
      });
    });
  }, []);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const handleClick = useCallback(
    (event: MapLayerMouseEvent) => {
      // Markers handle their own clicks; the map also hears them because they bubble natively.
      const target = event.originalEvent?.target;
      if (target instanceof Element && target.closest(".maplibregl-marker")) return;

      const point: LngLat = [event.lngLat.lng, event.lngLat.lat];
      if (pinMode) {
        setHome(point, null);
        return;
      }
      let cell: HexCell | undefined;
      try {
        const picked = overlayRef.current?.pickObject({
          x: event.point.x,
          y: event.point.y,
          radius: 2,
          layerIds: ["gap-hex"],
        });
        cell = picked?.object as HexCell | undefined;
      } catch {
        cell = undefined;
      }
      if (mode === "inspect_point") {
        if (cell) {
          const [lat, lng] = cellToLatLng(cell.h3_index);
          void inspectAt([lng, lat]);
        } else {
          void inspectAt(point);
        }
        return;
      }
      if (cell) void selectCell(cell.h3_index);
    },
    [inspectAt, mode, pinMode, selectCell, setHome],
  );

  const crosshair = pinMode || mode === "inspect_point";
  const cursor = crosshair ? "crosshair" : hover?.cell || hover?.anchor ? "pointer" : "grab";

  /* ----------------------------------------------------------- overlays */
  const showRankMarkers = mode !== "inspect_point" && recommendations && recommendations.length > 0;
  const calloutItem = selected ?? (mode !== "inspect_point" ? recommendations?.[0] : undefined);
  let calloutSide: "left" | "right" = "right";
  if (calloutItem && mapRef.current && mapReady) {
    const px = mapRef.current.project(calloutItem.centroid);
    if (px.x > mapRef.current.getContainer().clientWidth - 270) calloutSide = "left";
  }
  const layerLabel = activeBusiness ? `Opportunity gap · ${activeBusiness.short_name}` : null;

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#f3f1ec]">
      <BlueprintMap
        ref={mapRef}
        layers={layers}
        onOverlay={handleOverlay}
        initialViewState={{ longitude: cityMeta().center[0], latitude: cityMeta().center[1], zoom: cityMeta().zoom }}
        showNavigation={!compact}
        cursor={cursor}
        onLoad={() => setMapReady(true)}
        onMove={(event) => {
          const next = Math.round(event.viewState.zoom * 4) / 4;
          setZoom((current) => (current === next ? current : next));
        }}
        onMoveEnd={() => setSettled((n) => n + 1)}
        onDragStart={cancelSettle}
        onWheel={cancelSettle}
        onTouchStart={cancelSettle}
        onMouseMove={handleMouseMove}
        onMouseOut={() => setHover(null)}
        onClick={handleClick}
      >
        {home && mode === "recommend" && (
          <Marker longitude={home[0]} latitude={home[1]} anchor="center" style={{ zIndex: 2 }}>
            <span
              className="flex size-6 items-center justify-center border border-blueprint bg-surface text-blueprint shadow-float"
              title="Home pin"
            >
              <Home aria-hidden size={13} strokeWidth={1.75} />
            </span>
          </Marker>
        )}

        {inspectPoint && mode === "inspect_point" && (
          <Marker longitude={inspectPoint[0]} latitude={inspectPoint[1]} anchor="center" style={{ zIndex: 2 }}>
            <span className="flex size-7 items-center justify-center rounded-full border border-strong bg-signal text-ink shadow-float">
              <Crosshair aria-hidden size={15} strokeWidth={1.75} />
            </span>
          </Marker>
        )}

        {showRankMarkers &&
          recommendations.map((item) => {
            const active = selected?.id === item.id;
            const hot = hoveredRecId === item.id;
            return (
              <Marker
                key={item.id}
                longitude={item.centroid[0]}
                latitude={item.centroid[1]}
                anchor="center"
                style={{ zIndex: active ? 4 : 2 }}
              >
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    selectRecommendation(item);
                  }}
                  onMouseEnter={() => setHoveredRec(item.id)}
                  onMouseLeave={() => setHoveredRec(null)}
                  aria-label={`Open recommendation ${item.rank}: ${item.business_name} in ${item.area_name}`}
                  className={cx(
                    "flex size-6 items-center justify-center border font-mono text-[11px] font-semibold shadow-float",
                    "transition-transform duration-200 ease-bp hover:scale-110",
                    active || hot ? "border-strong bg-signal text-ink" : "border-surface bg-ink text-surface",
                    active && "scale-110",
                  )}
                >
                  {item.rank}
                </button>
              </Marker>
            );
          })}

        {calloutItem && (
          <HexCallout
            key={calloutItem.id}
            position={calloutItem.centroid}
            title={`${calloutItem.rank > 0 ? `#${calloutItem.rank} · ` : ""}${calloutItem.business_name}`}
            expected={calloutItem.scores.expected_count}
            existing={calloutItem.scores.existing_count}
            gap={calloutItem.scores.gap}
            note={calloutItem.area_name}
            side={calloutSide}
          />
        )}
      </BlueprintMap>

      <MapHud layerLabel={layerLabel} loading={layerLoading} hover={hover} defaultOpen={!compact} />
      {!compact && <MapLegend visible={Boolean(activeLayer)} />}

      {layerError && (
        <div className="absolute left-1/2 top-3 z-10 -translate-x-1/2 border border-avoid/50 bg-surface px-3 py-1.5 text-[12.5px] text-avoid shadow-float">
          Could not load the map layer. The ranked list is unaffected.
        </div>
      )}

      {pinMode && (
        <div className="absolute left-1/2 top-3 z-10 -translate-x-1/2 border border-blueprint bg-surface px-3 py-1.5 font-mono text-[11.5px] text-blueprint shadow-float">
          Click the map to drop your home pin
        </div>
      )}

      {mode === "inspect_point" && !inspectPoint && !pinMode && (
        <div className="absolute left-1/2 top-3 z-10 -translate-x-1/2 border border-strong bg-surface px-3 py-1.5 font-mono text-[11.5px] text-ink shadow-float">
          Click any point to inspect it
        </div>
      )}

      {hover && (crosshair || hover.cell || hover.anchor) && (
        <div
          className="pointer-events-none absolute z-20 border border-strong bg-surface px-2 py-1.5 font-mono text-[11px] leading-tight shadow-float"
          style={
            hover.flip
              ? { right: `calc(100% - ${hover.x - 14}px)`, top: hover.y + 14 }
              : { left: hover.x + 14, top: hover.y + 14 }
          }
        >
          {hover.anchor ? (
            <>
              <p className="text-blueprint">ANCHOR · {hover.anchor.type.toUpperCase()}</p>
              <p className="max-w-[220px] font-sans text-[12px] text-ink">{hover.anchor.name}</p>
            </>
          ) : crosshair ? (
            <>
              <p className="text-ink-3">LAT / LNG</p>
              <p className="text-ink">{formatCoord(hover.lat, hover.lng, 5)}</p>
              <p className="mt-1 text-ink-3">H3</p>
              <p className="text-ink">{hover.h3}</p>
            </>
          ) : hover.cell ? (
            <>
              <p className="font-sans text-[12px] font-medium text-ink">{hover.cell.area_name}</p>
              <p className="mt-0.5 text-ink">
                FEAS {hover.cell.feasibility} · GAP {formatSigned(hover.cell.gap)}
              </p>
              <p className="text-ink-2">
                EXP {formatDecimal(hover.cell.expected_count)} / EXIST {hover.cell.existing_count}
              </p>
              {!hover.cell.eligible && <p className="mt-0.5 text-ink-3">below feasibility threshold</p>}
            </>
          ) : null}
        </div>
      )}
    </div>
  );
}
