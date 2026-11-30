import { useSyncExternalStore } from "react";
import type { LngLat } from "@/types/citylyst";

/**
 * The city the app is looking at.
 *
 * Read once per page load from `?city=` (shareable links), then from localStorage (survives
 * navigation between pages), then the default. Switching city reloads the page, so the map,
 * the API caches and the workspace store all start clean for the new city.
 *
 * Fixture mode only has Surabaya data, so it always stays on the default.
 */
export interface CityMeta {
  id: string;
  label: string;
  center: LngLat;
  zoom: number;
  /** Pan limit for the map: [west, south, east, north]. Covers the core plus its buffer. */
  bounds: [number, number, number, number];
}

export const DEFAULT_CITY = "surabaya";

/** Opening camera per city (matches the backend city profile; Surabaya keeps its tuned framing). */
export const CITIES: Record<string, CityMeta> = {
  surabaya: {
    id: "surabaya",
    label: "Surabaya",
    center: [112.722, -7.274],
    zoom: 11.15,
    bounds: [112.3, -7.55, 113.1, -6.98],
  },
  malang: {
    id: "malang",
    label: "Malang",
    center: [112.6304, -7.9666],
    zoom: 12,
    bounds: [112.38, -8.2, 112.88, -7.73],
  },
  lumajang: {
    id: "lumajang",
    label: "Lumajang",
    center: [113.2244, -8.1335],
    zoom: 10.5,
    bounds: [112.75, -8.55, 113.6, -7.75],
  },
};

const STORAGE_KEY = "citylyst.city";
const LIVE = process.env.NEXT_PUBLIC_DATA_MODE === "live";

function readStorage(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStorage(id: string): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Private mode or storage disabled: the ?city= parameter still works for this page.
  }
}

let current: string | null = null;

export function currentCity(): string {
  if (typeof window === "undefined" || !LIVE) return DEFAULT_CITY;
  if (current === null) {
    const fromUrl = new URLSearchParams(window.location.search).get("city");
    const candidate = fromUrl ?? readStorage() ?? DEFAULT_CITY;
    current = CITIES[candidate] ? candidate : DEFAULT_CITY;
    if (fromUrl && current === fromUrl) writeStorage(current);
  }
  return current;
}

export function cityMeta(id: string = currentCity()): CityMeta {
  return CITIES[id] ?? { ...CITIES[DEFAULT_CITY], id, label: id.charAt(0).toUpperCase() + id.slice(1) };
}

/** Switch city with a full reload so every cache and store starts clean. */
export function switchCity(id: string): void {
  if (id === currentCity()) return;
  writeStorage(id);
  const url = new URL(window.location.href);
  url.searchParams.set("city", id);
  window.location.assign(url.toString());
}

const noopSubscribe = () => () => {};

/** Current city id; the default during server render and hydration, the real one after. */
export function useCurrentCity(): string {
  return useSyncExternalStore(noopSubscribe, currentCity, () => DEFAULT_CITY);
}

export const CITY_SWITCHING = LIVE;
