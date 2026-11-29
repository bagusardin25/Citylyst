"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Play } from "lucide-react";
import { BlueprintFrame, Button, FixtureBadge, buttonClass, cx } from "@/components/blueprint/primitives";
import { api } from "@/lib/api/client";
import { formatIdr, formatUsdApprox } from "@/lib/format";
import { parseArea, parseBudgetIdr, parseDistanceKm } from "@/lib/query";
import { MR_A_PRESET, useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { HoldoutReport } from "@/types/citylyst";

const HeroPreviewMap = dynamic(() => import("./HeroPreviewMap"), {
  ssr: false,
  loading: () => (
    <div className="bp-grid flex h-full w-full items-center justify-center bg-canvas">
      <p className="mono-label bp-pulse text-ink-3">Loading live preview…</p>
    </div>
  ),
});

export function HeroMapFrame() {
  return (
    <BlueprintFrame marks strong tone="none" className="h-[380px] sm:h-[460px] lg:h-full lg:min-h-[520px]">
      <HeroPreviewMap />
    </BlueprintFrame>
  );
}

/** Direct prompt box plus the one-click Mr. A scenario. Both land in /explore already running. */
export function HeroEntry() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const value = text.trim();
    if (!value) {
      setError("Type a budget and a city — or use the one-click scenario below.");
      return;
    }
    const budget = parseBudgetIdr(value);
    if (!budget) {
      setError("Add a budget so the agent can filter business types, e.g. “Rp50M in Surabaya”.");
      return;
    }
    const store = useWorkspaceStore.getState();
    store.setMode("recommend");
    store.setQueryText(value);
    store.setBudget(budget);
    try {
      const city = await api.cityProfile();
      const area = parseArea(value, city.area_names);
      if (area) store.setHome(area.position, `near ${area.name}`);
      const km = parseDistanceKm(value);
      if (km) store.setMaxDistance(Math.min(10, Math.max(1, km)));
    } catch {
      // The workspace will surface data problems; the query itself still carries over.
    }
    router.push("/explore?run=1");
  }

  return (
    <div>
      <form onSubmit={handleSubmit} noValidate>
        <label htmlFor="hero-query" className="mono-label text-ink-3">
          Tell the agent your budget and city
        </label>
        <div className="mt-1.5 flex items-stretch border border-strong bg-surface focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-blueprint">
          <input
            id="hero-query"
            type="text"
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              if (error) setError(null);
            }}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? "hero-query-error" : undefined}
            placeholder="Rp50M in Surabaya, near Gubeng"
            className="h-12 min-w-0 flex-1 bg-transparent px-3 text-[15px] text-ink outline-none placeholder:text-ink-3"
          />
          <button
            type="submit"
            className="flex shrink-0 items-center gap-1.5 border-l border-strong bg-ink px-4 text-[14px] font-medium text-surface transition-colors duration-200 ease-bp hover:bg-ink-2"
          >
            Ask
            <ArrowRight aria-hidden size={15} strokeWidth={1.75} />
          </button>
        </div>
        {error && (
          <p id="hero-query-error" role="alert" className="mt-1.5 text-[13px] text-avoid">
            {error}
          </p>
        )}
      </form>

      <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button variant="primary" size="lg" onClick={() => router.push("/explore?preset=mr-a")}>
          <Play aria-hidden size={15} strokeWidth={1.75} />
          Run Mr. A&apos;s scenario
          <span className="font-mono text-[12.5px] font-normal">
            {formatIdr(MR_A_PRESET.budgetIdr)} / {formatUsdApprox(MR_A_PRESET.budgetIdr)}
          </span>
        </Button>
        <span className="text-[13px] text-ink-3">One click. No sign-up, nothing to type.</span>
      </div>
    </div>
  );
}

/* ----------------------------------------------------- transparency strip */

function StripCell({
  kicker,
  value,
  body,
  href,
  linkLabel,
  badge,
}: {
  kicker: string;
  value: string;
  body: string;
  href?: string;
  linkLabel?: string;
  badge?: boolean;
}) {
  return (
    <div className="flex flex-col border-b border-hairline p-4 last:border-b-0 md:border-b-0 md:border-r md:last:border-r-0 lg:p-5">
      <p className="mono-label flex items-center gap-2 text-ink-3">
        {kicker}
        {badge && <FixtureBadge label="Fixture" />}
      </p>
      <p className="mt-2 font-mono text-[26px] font-semibold leading-none tracking-tight text-ink">{value}</p>
      <p className="mt-2 max-w-[38ch] text-[13.5px] leading-relaxed text-ink-2">{body}</p>
      {href && linkLabel && (
        <Link
          href={href}
          className="mt-3 inline-flex min-h-7 items-center gap-1 self-start text-[13px] font-medium text-blueprint underline underline-offset-4"
        >
          {linkLabel}
          <ArrowUpRight aria-hidden size={13} strokeWidth={1.5} />
        </Link>
      )}
    </div>
  );
}

export function TransparencyStrip() {
  const [holdout, setHoldout] = useState<HoldoutReport | null>(null);

  useEffect(() => {
    let alive = true;
    api
      .methodology()
      .then((report) => alive && setHoldout(report.holdout))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const measured = holdout?.status === "measured";

  return (
    <BlueprintFrame marks className="grid md:grid-cols-3">
      <StripCell
        kicker="Zero invented numbers"
        value="0"
        body="Every score is a deterministic function of open data. The language model plans and explains — it never produces a figure."
      />
      <StripCell
        kicker={measured ? "Holdout validated" : "Holdout validation"}
        value={measured && holdout ? `${holdout.headline.lift_vs_population.toFixed(1)}×` : "Pending"}
        body={
          measured && holdout
            ? `Recall at the top ${holdout.headline.k}% of areas versus a population-density baseline, on ${holdout.holdout_share_pct}% of businesses hidden from the model.`
            : "Feasibility is tested by hiding 20% of existing businesses and checking the model still ranks their locations highly. The measured lift appears here once the run is done."
        }
        href="/methodology#holdout"
        linkLabel="How the test works"
      />
      <StripCell
        kicker="Open licences only"
        value="4 sources"
        body="Overture Maps · Foursquare OS Places · OpenStreetMap · WorldPop. All attributed, none scraped."
        href="/methodology#data"
        linkLabel="Sources and licences"
      />
    </BlueprintFrame>
  );
}

export function ModeLink({
  code,
  title,
  body,
  cta,
  href,
  className,
}: {
  code: string;
  title: string;
  body: string;
  cta: string;
  href: string;
  className?: string;
}) {
  return (
    <div className={cx("flex flex-col border border-hairline bg-surface p-4", className)}>
      <p className="font-mono text-[11px] tracking-widest text-signal-text">{code}</p>
      <h3 className="mt-1.5 text-[17px] font-semibold tracking-tight">{title}</h3>
      <p className="mt-1.5 flex-1 text-[13.5px] leading-relaxed text-ink-2">{body}</p>
      <Link href={href} className={cx(buttonClass("secondary", "sm"), "mt-3 self-start")}>
        {cta}
        <ArrowRight aria-hidden size={13} strokeWidth={1.5} />
      </Link>
    </div>
  );
}
