"use client";

import { useEffect, useState } from "react";
import { BlueprintFrame, FixtureBadge, MonoLabel } from "@/components/blueprint/primitives";
import { HoldoutLiftChart } from "@/components/charts/HoldoutLiftChart";
import { api } from "@/lib/api/client";
import { formatInt } from "@/lib/format";
import type { MethodologyReport } from "@/types/citylyst";

function useReport() {
  const [report, setReport] = useState<MethodologyReport | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    api
      .methodology()
      .then((data) => alive && setReport(data))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, []);
  return { report, failed };
}

function LoadState({ failed, label }: { failed: boolean; label: string }) {
  return failed ? (
    <p role="alert" className="border border-avoid/40 bg-surface p-3 text-[13.5px] text-avoid">
      Could not load {label}. Reload the page to try again.
    </p>
  ) : (
    <div className="bp-pulse h-48 border border-hairline bg-subtle" aria-label={`Loading ${label}`} />
  );
}

export function HoldoutPanel() {
  const { report, failed } = useReport();
  if (!report) return <LoadState failed={failed} label="the holdout report" />;
  const { holdout } = report;
  const isFixture = holdout.status === "fixture";
  const headline = [
    { label: "Citylyst Feasibility", value: holdout.headline.model_recall_pct, lead: true },
    { label: "Population density only", value: holdout.headline.population_recall_pct },
    { label: "Random", value: holdout.headline.random_recall_pct },
  ];

  return (
    <BlueprintFrame marks className="p-4 lg:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <MonoLabel tone="ink">Recall@top-K% · {holdout.business_scope}</MonoLabel>
        {isFixture && <FixtureBadge label="Placeholder curve · not yet measured" />}
      </div>

      {isFixture && (
        <p className="mt-3 max-w-[78ch] border-l-2 border-warn bg-canvas py-2 pl-3 pr-2 text-[13.5px] leading-relaxed text-ink-2">
          <span className="font-medium text-ink">These numbers are not a result.</span> {holdout.note} The chart is
          here so the layout, the baselines and the reading of the metric can be reviewed before the pipeline lands.
        </p>
      )}

      <dl className="mt-4 grid gap-px border border-hairline bg-hairline sm:grid-cols-3">
        {headline.map((item) => (
          <div key={item.label} className={item.lead ? "bg-signal-soft p-3" : "bg-surface p-3"}>
            <dt className="mono-label text-ink-3">{item.label}</dt>
            <dd className="mt-1.5 font-mono text-[28px] font-semibold leading-none text-ink">
              {item.value}
              <span className="text-[14px] font-normal text-ink-3">%</span>
            </dd>
            <dd className="mt-1 text-[12px] text-ink-2">of hidden businesses found in the top {holdout.headline.k}% of areas</dd>
          </div>
        ))}
      </dl>

      <div className="mt-5">
        <HoldoutLiftChart report={holdout} />
      </div>
    </BlueprintFrame>
  );
}

export function CoverageTable() {
  const { report, failed } = useReport();
  if (!report) return <LoadState failed={failed} label="the data coverage table" />;
  const { coverage } = report;
  const max = Math.max(...coverage.rows.map((row) => row.merged), 1);

  return (
    <div>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <MonoLabel tone="ink">Businesses found per category · Surabaya</MonoLabel>
        {coverage.status === "fixture" && <FixtureBadge label="Fixture counts" />}
      </div>
      <div className="overflow-x-auto border border-hairline bg-surface">
        <table className="w-full min-w-[620px] border-collapse text-left">
          <caption className="sr-only">Number of businesses per category from each open source</caption>
          <thead>
            <tr className="border-b border-strong bg-subtle">
              {["Category", "Overture", "Foursquare OS", "OSM", "Merged, de-duplicated"].map((head, i) => (
                <th
                  key={head}
                  scope="col"
                  className={`mono-label px-3 py-2 text-ink-3 ${i === 0 ? "text-left" : "text-right"} ${i === 4 ? "w-[34%]" : ""}`}
                >
                  {head}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {coverage.rows.map((row) => (
              <tr key={row.category} className="border-b border-hairline last:border-b-0">
                <th scope="row" className="px-3 py-2 text-[13.5px] font-medium text-ink">
                  {row.category}
                </th>
                {[row.overture, row.foursquare, row.osm].map((value, i) => (
                  <td key={i} className="px-3 py-2 text-right font-mono text-[13px] text-ink-2">
                    {formatInt(value)}
                  </td>
                ))}
                <td className="px-3 py-2">
                  <span className="flex items-center justify-end gap-2">
                    <span className="h-1.5 flex-1 bg-subtle">
                      <span className="block h-full rounded-r-[2px] bg-ink" style={{ width: `${(row.merged / max) * 100}%` }} />
                    </span>
                    <span className="w-12 text-right font-mono text-[13px] font-medium text-ink">
                      {formatInt(row.merged)}
                    </span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 max-w-[80ch] text-[12.5px] leading-relaxed text-ink-3">
        Sources overlap, so the merged column is smaller than the sum. Where a category is thinly covered, results
        in that area drop to low confidence rather than being hidden.
      </p>
    </div>
  );
}

export function SourcesTable() {
  const { report, failed } = useReport();
  if (!report) return <LoadState failed={failed} label="the source list" />;
  return (
    <div className="overflow-x-auto border border-hairline bg-surface">
      <table className="w-full min-w-[620px] border-collapse text-left">
        <caption className="sr-only">Data sources, what they provide and their licences</caption>
        <thead>
          <tr className="border-b border-strong bg-subtle">
            {["Source", "Used for", "Licence", "As of"].map((head) => (
              <th key={head} scope="col" className="mono-label px-3 py-2 text-ink-3">
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {report.sources.map((source) => (
            <tr key={source.name} className="border-b border-hairline align-top last:border-b-0">
              <th scope="row" className="px-3 py-2 text-[13.5px] font-medium">
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-ink underline decoration-hairline underline-offset-4 hover:decoration-ink"
                >
                  {source.name}
                </a>
              </th>
              <td className="px-3 py-2 text-[13.5px] leading-snug text-ink-2">{source.provides}</td>
              <td className="px-3 py-2 font-mono text-[12px] text-ink-2">{source.license}</td>
              <td className="px-3 py-2 font-mono text-[12px] text-ink-2">{source.as_of}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
