"use client";

import { useEffect, useState } from "react";
import { Globe2 } from "lucide-react";
import { cx } from "@/components/blueprint/primitives";
import { api } from "@/lib/api/client";
import { CITY_SWITCHING, cityMeta, switchCity, useCurrentCity } from "@/lib/city";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { CitySummary } from "@/types/citylyst";

/**
 * City picker in the top bar. Lists the cities the backend has built; a city whose data the
 * pipeline judged too thin is labelled "limited data" so nobody mistakes it for the pilot.
 * Switching reloads the page (see `switchCity`).
 */
export function CitySwitcher({ className }: { className?: string }) {
  const city = useCurrentCity();
  const setCityBenchmarkOpen = useWorkspaceStore((s) => s.setCityBenchmarkOpen);
  const [cities, setCities] = useState<CitySummary[] | null>(null);

  useEffect(() => {
    if (!CITY_SWITCHING) return;
    let alive = true;
    api
      .cities()
      .then((rows) => alive && setCities(rows))
      .catch(() => alive && setCities([]));
    return () => {
      alive = false;
    };
  }, []);

  const label = (row: CitySummary) =>
    `${cityMeta(row.id).label}${row.id === "surabaya" ? " (pilot)" : ""}${row.readiness === "limited_data" ? " · limited data" : ""}`;

  if (!CITY_SWITCHING || !cities || cities.length < 2) {
    return (
      <span className={cx("mono-label text-ink-3", className)}>
        {cityMeta(city).label}
        {city === "surabaya" ? " (pilot)" : ""}
      </span>
    );
  }

  return (
    <div className={cx("flex items-center gap-1.5", className)}>
      <label className="mono-label flex items-center gap-1.5 text-ink-3">
        <span className="sr-only">City</span>
        <select
          value={city}
          onChange={(event) => switchCity(event.target.value)}
          className="mono-label h-7 cursor-pointer rounded-bp border border-hairline bg-surface px-1.5 text-ink transition-colors duration-200 ease-bp hover:border-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal"
        >
          {cities.map((row) => (
            <option key={row.id} value={row.id}>
              {label(row)}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        onClick={() => setCityBenchmarkOpen(true)}
        title="Compare opportunities across Surabaya, Malang, and Lumajang"
        className="mono-label inline-flex h-7 items-center gap-1 rounded-bp border border-hairline bg-surface px-1.5 text-ink-2 transition-colors hover:border-strong hover:text-ink"
      >
        <Globe2 aria-hidden size={11} strokeWidth={1.75} />
        <span className="hidden xl:inline">Compare</span>
      </button>
    </div>
  );
}
