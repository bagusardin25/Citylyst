import { H3HexagonLayer } from "@deck.gl/geo-layers";
import { ArcLayer, PolygonLayer, ScatterplotLayer } from "@deck.gl/layers";
import type { Color, Layer } from "@deck.gl/core";
import type { AnchorPoint, HexCell, LngLat, PoiPoint } from "@/types/citylyst";

type RGB = [number, number, number];

function hex(value: string): RGB {
  const n = parseInt(value.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const INK: RGB = hex("#161513");
export const PAPER: RGB = hex("#FDFCFA");
export const SIGNAL: RGB = hex("#E85A2A");
export const BLUEPRINT: RGB = hex("#2457C5");

/**
 * Opportunity Gap ramp (docs/frontend-plan.md §2.1). Slate for saturated,
 * paper-neutral at balance, apricot → vermilion for unmet supply. Lightness
 * rises monotonically toward the gap end, so it survives colour-blindness and
 * greyscale. Stops are absolute counts of "missing" businesses.
 */
export const GAP_STOPS: { gap: number; color: RGB; label: string }[] = [
  { gap: -3, color: hex("#94A3B8"), label: "−3" },
  { gap: 0, color: hex("#E7E2D8"), label: "0" },
  { gap: 1, color: hex("#F5B971"), label: "+1" },
  { gap: 2, color: hex("#F08A4B"), label: "+2" },
  { gap: 3, color: hex("#E85A2A"), label: "+3" },
  { gap: 4.5, color: hex("#B8370E"), label: "+4.5" },
];

export function gapColor(gap: number): RGB {
  const stops = GAP_STOPS;
  if (gap <= stops[0].gap) return stops[0].color;
  for (let i = 1; i < stops.length; i++) {
    if (gap <= stops[i].gap) {
      const a = stops[i - 1];
      const b = stops[i];
      const t = (gap - a.gap) / (b.gap - a.gap);
      return [
        Math.round(a.color[0] + (b.color[0] - a.color[0]) * t),
        Math.round(a.color[1] + (b.color[1] - a.color[1]) * t),
        Math.round(a.color[2] + (b.color[2] - a.color[2]) * t),
      ];
    }
  }
  return stops[stops.length - 1].color;
}

export function gapCss(gap: number): string {
  const [r, g, b] = gapColor(gap);
  return `rgb(${r} ${g} ${b})`;
}

/** Cells below the feasibility threshold are shown at 15% so they never read as leads. */
function cellFill(cell: HexCell): Color {
  const [r, g, b] = gapColor(cell.gap);
  if (!cell.eligible) return [r, g, b, 38];
  const neutral = Math.abs(cell.gap) < 0.5;
  return [r, g, b, neutral ? 120 : 215];
}

const EASE_OUT = (t: number) => 1 - Math.pow(1 - t, 3);

export function gapHexLayer(opts: {
  cells: HexCell[];
  businessId: string;
  extruded: boolean;
  elevationScale: number;
  /** Lowered at street zoom so the basemap stays readable under the cells. */
  opacity?: number;
}): Layer {
  return new H3HexagonLayer<HexCell>({
    id: "gap-hex",
    data: opts.cells,
    opacity: opts.opacity ?? 1,
    getHexagon: (d) => d.h3_index,
    getFillColor: cellFill,
    getElevation: (d) => (d.eligible ? d.feasibility : d.feasibility * 0.35),
    elevationScale: opts.elevationScale,
    extruded: opts.extruded,
    filled: true,
    stroked: false,
    coverage: 0.93,
    pickable: true,
    highPrecision: false,
    material: { ambient: 0.82, diffuse: 0.45, shininess: 6, specularColor: [40, 38, 34] },
    transitions: {
      elevationScale: { duration: 650, easing: EASE_OUT },
      opacity: { duration: 400 },
      getFillColor: { duration: 320 },
    },
    updateTriggers: { getFillColor: opts.businessId, getElevation: opts.businessId },
  });
}

export function outlineHexLayer(opts: {
  id: string;
  cells: string[];
  color: RGB;
  width: number;
}): Layer {
  return new H3HexagonLayer<string>({
    id: opts.id,
    data: opts.cells,
    getHexagon: (d) => d,
    filled: false,
    stroked: true,
    extruded: false,
    highPrecision: false,
    getLineColor: [...opts.color, 255],
    lineWidthUnits: "pixels",
    getLineWidth: opts.width,
    parameters: { depthCompare: "always" },
  });
}

/** Ring polygon in metres around a point — catchments and the home radius. */
export function circlePolygon(center: LngLat, radiusM: number, steps = 72): LngLat[] {
  const [lng, lat] = center;
  const dLat = radiusM / 110_570;
  const dLng = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180));
  const ring: LngLat[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    ring.push([lng + Math.cos(a) * dLng, lat + Math.sin(a) * dLat]);
  }
  return ring;
}

export function ringLayer(opts: {
  id: string;
  center: LngLat;
  radiusM: number;
  color: RGB;
  fillAlpha?: number;
  width?: number;
}): Layer {
  return new PolygonLayer<{ polygon: LngLat[] }>({
    id: opts.id,
    data: [{ polygon: circlePolygon(opts.center, opts.radiusM) }],
    getPolygon: (d) => d.polygon,
    filled: true,
    stroked: true,
    getFillColor: [...opts.color, opts.fillAlpha ?? 14],
    getLineColor: [...opts.color, 255],
    lineWidthUnits: "pixels",
    getLineWidth: opts.width ?? 1.5,
    parameters: { depthCompare: "always" },
  });
}

export function competitorLayer(points: PoiPoint[]): Layer {
  return new ScatterplotLayer<PoiPoint>({
    id: "competitors",
    data: points,
    getPosition: (d) => d.position,
    radiusUnits: "pixels",
    getRadius: 3,
    radiusMinPixels: 2,
    filled: true,
    stroked: true,
    getFillColor: [...INK, 235],
    getLineColor: [...PAPER, 255],
    lineWidthUnits: "pixels",
    getLineWidth: 1,
    pickable: false,
    parameters: { depthCompare: "always" },
  });
}

export function anchorLayer(anchors: AnchorPoint[]): Layer {
  return new ScatterplotLayer<AnchorPoint>({
    id: "anchors",
    data: anchors,
    getPosition: (d) => d.position,
    radiusUnits: "pixels",
    getRadius: 5.5,
    filled: true,
    stroked: true,
    getFillColor: [...PAPER, 235],
    getLineColor: [...BLUEPRINT, 255],
    lineWidthUnits: "pixels",
    getLineWidth: 2,
    pickable: true,
    parameters: { depthCompare: "always" },
  });
}

export function peerArcLayer(origin: LngLat, peers: LngLat[]): Layer {
  return new ArcLayer<LngLat>({
    id: "peer-arcs",
    data: peers,
    getSourcePosition: () => origin,
    getTargetPosition: (d) => d,
    getSourceColor: [...SIGNAL, 230],
    getTargetColor: [...BLUEPRINT, 230],
    getWidth: 1.5,
    getHeight: 0.35,
    greatCircle: false,
    parameters: { depthCompare: "always" },
  });
}
