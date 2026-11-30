"use client";

import { useEffect, useState } from "react";
import { cx } from "@/components/blueprint/primitives";
import { api } from "@/lib/api/client";
import { CITY_SWITCHING, cityMeta, switchCity, useCurrentCity } from "@/lib/city";
import type { CitySummary } from "@/types/citylyst";

/**
 * City picker in the top bar. Lists the cities the backend has built; a city whose data the
 * pipeline judged too thin is labelled "limited data" so nobody mistakes it for the pilot.
 * Switching reloads the page (see `switchCity`).
 */
export function CitySwitcher({ className }: { className?: string }) {
  const city = useCurrentCity();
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
    <label className={cx("mono-label flex items-center gap-1.5 text-ink-3", className)}>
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
  );
}
