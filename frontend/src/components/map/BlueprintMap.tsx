"use client";

import { forwardRef, useEffect, useState, type ReactNode } from "react";
import MapGL, {
  AttributionControl,
  NavigationControl,
  useControl,
  type MapProps,
  type MapRef,
} from "react-map-gl/maplibre";
import { MapboxOverlay } from "@deck.gl/mapbox";
import type { LayersList } from "@deck.gl/core";
import type { Map as MapLibreMap } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { cityMeta } from "@/lib/city";

/**
 * Keyless, open basemap (OpenFreeMap "positron", OpenMapTiles schema, OSM data).
 * Override with NEXT_PUBLIC_MAP_STYLE_URL to point at another MapLibre style.
 */
export const MAP_STYLE_URL =
  process.env.NEXT_PUBLIC_MAP_STYLE_URL ?? "https://tiles.openfreemap.org/styles/positron";

/** Re-ink the basemap as a monochrome printed atlas so the data layers own the colour. */
function tintBasemap(map: MapLibreMap): void {
  const layers = map.getStyle()?.layers ?? [];
  for (const layer of layers) {
    const id = layer.id.toLowerCase();
    try {
      if (layer.type === "background") {
        map.setPaintProperty(layer.id, "background-color", "#F3F1EC");
      } else if (layer.type === "fill") {
        if (/water|ocean|sea|lake|river/.test(id)) map.setPaintProperty(layer.id, "fill-color", "#DCE6F0");
        else if (/building/.test(id)) map.setPaintProperty(layer.id, "fill-color", "#EAE6DC");
        else map.setPaintProperty(layer.id, "fill-color", "#EEEBE2");
      } else if (layer.type === "line") {
        if (/water|river|stream|canal/.test(id)) map.setPaintProperty(layer.id, "line-color", "#C9D8E8");
        else if (/rail/.test(id)) map.setPaintProperty(layer.id, "line-color", "#D3CEC2");
        else if (/boundary|admin/.test(id)) map.setPaintProperty(layer.id, "line-color", "#C9C3B6");
        else if (/casing|outline/.test(id)) map.setPaintProperty(layer.id, "line-color", "#DAD5CA");
        else map.setPaintProperty(layer.id, "line-color", "#E5E1D8");
      } else if (layer.type === "symbol") {
        map.setPaintProperty(layer.id, "text-color", "#8A847A");
        map.setPaintProperty(layer.id, "text-halo-color", "#F6F4EF");
      }
    } catch {
      // A layer that rejects a paint property keeps its default; the map still works.
    }
  }
}

function DeckOverlay({
  layers,
  onOverlay,
}: {
  layers: LayersList;
  onOverlay?: (overlay: MapboxOverlay | null) => void;
}) {
  const overlay = useControl<MapboxOverlay>(() => new MapboxOverlay({ interleaved: false, layers }));
  overlay.setProps({ layers });
  useEffect(() => {
    onOverlay?.(overlay);
    return () => onOverlay?.(null);
  }, [overlay, onOverlay]);
  return null;
}

export interface BlueprintMapProps extends Omit<MapProps, "mapStyle" | "children"> {
  layers: LayersList;
  onOverlay?: (overlay: MapboxOverlay | null) => void;
  children?: ReactNode;
  showAttribution?: boolean;
  /** Zoom and compass buttons, so the map is operable without a mouse wheel or touch. */
  showNavigation?: boolean;
}

export const BlueprintMap = forwardRef<MapRef, BlueprintMapProps>(function BlueprintMap(
  { layers, onOverlay, children, onLoad, onError, showAttribution = true, showNavigation = false, ...mapProps },
  ref,
) {
  const [failed, setFailed] = useState<string | null>(null);

  if (failed) {
    return (
      <div className="bp-grid flex h-full w-full items-center justify-center bg-canvas p-6">
        <div className="max-w-sm border border-hairline bg-surface p-4">
          <p className="mono-label text-avoid">Map unavailable</p>
          <p className="mt-2 text-sm text-ink-2">
            {failed} The ranked results and every number in the dossier still work without the map.
          </p>
        </div>
      </div>
    );
  }

  return (
    <MapGL
      ref={ref}
      mapStyle={MAP_STYLE_URL}
      attributionControl={false}
      maxPitch={62}
      minZoom={9.5}
      maxZoom={17}
      maxBounds={cityMeta().bounds}
      {...mapProps}
      onLoad={(event) => {
        tintBasemap(event.target);
        onLoad?.(event);
      }}
      onError={(event) => {
        const message = event.error?.message ?? "";
        if (/webgl/i.test(message)) setFailed("This browser could not start WebGL.");
        onError?.(event);
      }}
    >
      <DeckOverlay layers={layers} onOverlay={onOverlay} />
      {showAttribution && <AttributionControl compact position="bottom-right" />}
      {showNavigation && <NavigationControl position="top-right" visualizePitch />}
      {children}
    </MapGL>
  );
});
