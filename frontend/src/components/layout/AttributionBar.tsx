import Link from "next/link";
import { USD_RATE_NOTE } from "@/lib/format";

const IS_FIXTURE = process.env.NEXT_PUBLIC_DATA_MODE !== "live";

const FIXTURE_SOURCES: { name: string; license: string; url: string }[] = [
  { name: "Overture Maps", license: "CDLA Permissive 2.0", url: "https://overturemaps.org" },
  { name: "Foursquare OS Places", license: "Apache 2.0", url: "https://opensource.foursquare.com/os-places/" },
  { name: "OpenStreetMap", license: "ODbL", url: "https://www.openstreetmap.org/copyright" },
  { name: "WorldPop", license: "CC BY 4.0", url: "https://www.worldpop.org" },
];

const LIVE_SOURCES: { name: string; license: string; url: string }[] = [
  { name: "Overture Maps", license: "CDLA Permissive 2.0", url: "https://overturemaps.org" },
  { name: "OpenStreetMap", license: "ODbL", url: "https://www.openstreetmap.org/copyright" },
  { name: "Meta HRSL", license: "CC BY 4.0", url: "https://dataforgood.facebook.com" },
  { name: "BPS Indonesia", license: "Public statistics", url: "https://www.bps.go.id" },
];

/** Site footer: permanent open-data attribution plus the standing disclaimer. */
export function AttributionBar() {
  const sources = IS_FIXTURE ? FIXTURE_SOURCES : LIVE_SOURCES;
  return (
    <footer className="border-t border-hairline bg-surface">
      <div className="mx-auto flex max-w-[1360px] flex-col gap-4 px-4 py-6 sm:px-6 lg:flex-row lg:items-start lg:justify-between">
        <div className="max-w-xl">
          <p className="mono-label text-ink">Open public data</p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-ink-2">
            {sources.map((source) => (
              <li key={source.name}>
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="underline decoration-hairline underline-offset-4 hover:text-ink hover:decoration-ink"
                >
                  {source.name}
                </a>{" "}
                <span className="font-mono text-[11px] text-ink-3">{source.license}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-[12.5px] leading-relaxed text-ink-3">
            Citylyst estimates how many daily customers a business would need — it does not forecast revenue. Not
            financial, investment, or legal advice. {USD_RATE_NOTE}.
          </p>
        </div>
        <nav aria-label="Footer" className="flex gap-5 text-[13px] text-ink-2">
          <Link href="/explore" className="hover:text-ink">
            Workspace
          </Link>
          <Link href="/methodology" className="hover:text-ink">
            How it works
          </Link>
          <span className="font-mono text-[11px] text-ink-3">SLAY HACKS 2026</span>
        </nav>
      </div>
    </footer>
  );
}
