import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BlueprintFrame, MonoLabel, buttonClass } from "@/components/blueprint/primitives";
import { AttributionBar } from "@/components/layout/AttributionBar";
import { TopNav } from "@/components/layout/TopNav";
import { ExplodedDiagram } from "@/components/methodology/ExplodedDiagram";
import { CoverageTable, HoldoutPanel, SourcesTable, SpatialCvPanel } from "@/components/methodology/ValidationPanels";

export const metadata: Metadata = {
  title: "Methodology, validation & responsible AI",
  description:
    "How Citylyst computes Feasibility and Opportunity Gap, how the holdout test works, which open data it uses, and what it cannot see.",
};

const SECTIONS = [
  { id: "scores", label: "Scores" },
  { id: "holdout", label: "Holdout validation" },
  { id: "data", label: "Data & licences" },
  { id: "responsible-ai", label: "Responsible AI" },
];

const HOLDOUT_STEPS: { title: string; body: string }[] = [
  {
    title: "Hide 20% of real businesses",
    body: "For each business type, a random fifth of the existing locations is removed from the data before scoring.",
  },
  {
    title: "Re-score the whole city",
    body: "Feasibility is recomputed for every hexagon without knowing where the hidden businesses are.",
  },
  {
    title: "Count how many are recovered",
    body: "If the score is meaningful, the hidden businesses should sit in the highest-ranked areas far more often than chance.",
  },
];

const COMMITMENTS: { title: string; body: string }[] = [
  {
    title: "No invented numbers",
    body: "Figures in the agent's answer must come from tool output. The answer is checked automatically; a number that is not in the data is flagged or rejected.",
  },
  {
    title: "Source and date on every figure",
    body: "Each number in a recommendation carries its source and vintage, or an explicit ASSUMPTION tag where the user can edit it.",
  },
  {
    title: "Uncertainty is shown",
    body: "Every result has a confidence level driven by data completeness. The break-even calculator exposes all of its assumptions.",
  },
  {
    title: "Claims stop where proof stops",
    body: "Only Feasibility is validated, by a random holdout and by spatial block cross-validation. Gap is shown as open arithmetic — expected minus existing — with no claim that it has been proven.",
  },
  {
    title: "Aggregate and open data only",
    body: "No personal data is used. Every source is openly licensed and attributed on the map and on each card.",
  },
  {
    title: "External text is treated as data",
    body: "Place names and other third-party text are never interpreted as instructions by the language model.",
  },
];

const LIMITATIONS: { title: string; body: string }[] = [
  {
    title: "Small businesses are under-mapped",
    body: "Open sources miss many informal and home-based businesses, so an apparent gap can be a mapping gap. Low-coverage areas are marked low confidence.",
  },
  {
    title: "Zoning data is patchy",
    body: "Detailed spatial plans (RDTR) are not published for every district. Where missing, Citylyst says so and links to GISTARU rather than guessing.",
  },
  {
    title: "Population is an estimate",
    body: "Gridded population is modelled, not counted, and purchasing power relies on a coarse proxy that may be dropped entirely.",
  },
  {
    title: "City-wide shortages are invisible",
    body: "“Expected” is learned from the same city. If a business type is scarce everywhere, the comparison cannot reveal it.",
  },
  {
    title: "The herd effect is real",
    body: "If many people follow the same recommendation the gap closes, and nearby small businesses are affected. Cards always show who is already there.",
  },
  {
    title: "Bias toward well-off areas",
    body: "Data is denser where money is. Showing the reason behind every score, and a planned service-desert view, are the counterweights.",
  },
];

function SectionTitle({ id, kicker, title, lede }: { id: string; kicker: string; title: string; lede?: string }) {
  return (
    <div id={id} className="scroll-mt-20">
      <MonoLabel tone="signal">{kicker}</MonoLabel>
      <h2 className="mt-2.5 max-w-[26ch] text-[clamp(1.6rem,2.6vw,2.2rem)] font-bold leading-[1.08] tracking-[-0.025em]">
        {title}
      </h2>
      {lede && <p className="mt-3 max-w-[68ch] text-[15.5px] leading-relaxed text-ink-2">{lede}</p>}
    </div>
  );
}

export default function MethodologyPage() {
  return (
    <div className="min-h-dvh">
      <TopNav active="methodology" />

      <main>
        <header className="bp-grid border-b border-hairline">
          <div className="mx-auto max-w-[1180px] px-4 py-10 sm:px-6 lg:py-14">
            <MonoLabel>Methodology · validation · responsible AI</MonoLabel>
            <h1 className="mt-4 max-w-[18ch] text-[clamp(2.2rem,4.6vw,3.6rem)] font-bold leading-[1.0] tracking-[-0.035em]">
              How the scores are made, and how we know they mean something.
            </h1>
            <p className="mt-5 max-w-[64ch] text-[16.5px] leading-relaxed text-ink-2">
              Citylyst separates two jobs. Deterministic code turns open spatial data into scores. A language model
              plans the steps, calls those tools and explains the result. This page documents the first part and
              the limits of both.
            </p>
            <nav aria-label="On this page" className="mt-6 flex flex-wrap gap-1.5">
              {SECTIONS.map((section, i) => (
                <a key={section.id} href={`#${section.id}`} className={buttonClass("secondary", "sm")}>
                  <span className="font-mono text-[10.5px] text-ink-3">{String(i + 1).padStart(2, "0")}</span>
                  {section.label}
                </a>
              ))}
            </nav>
          </div>
        </header>

        {/* ------------------------------------------------------ scores */}
        <section className="mx-auto max-w-[1180px] px-4 py-10 sm:px-6 lg:py-14">
          <SectionTitle
            id="scores"
            kicker="01 · Scores"
            title="Two numbers per hexagon, never blended."
            lede="The city is split into H3 hexagons about 175 metres across. For every hexagon h and business type b, Citylyst estimates how many such businesses an area like this would normally support, then compares that with how many are actually there."
          />

          {/* The scroller lives inside the frame: overflow on the frame itself would clip its corner marks. */}
          <BlueprintFrame marks className="mt-6 p-3 lg:p-5">
            <div className="overflow-x-auto">
              <ExplodedDiagram />
            </div>
          </BlueprintFrame>

          <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
            <pre
              tabIndex={0}
              className="overflow-x-auto border border-strong bg-surface p-4 font-mono text-[12.5px] leading-[1.75] text-ink"
            >
              {`Expected(h, b)    = businesses of type b that areas
                    similar to h normally have
Existing(h, b)    = businesses of type b actually
                    inside h's catchment

Feasibility(h, b) = Expected(h, b), scaled 0–100 per city
Gap(h, b)         = Expected(h, b) − Existing(h, b)`}
            </pre>
            <dl className="grid content-start gap-4">
              <div className="border-l-2 border-ink pl-3">
                <dt className="text-[15px] font-semibold">Feasibility</dt>
                <dd className="mt-1 text-[14px] leading-relaxed text-ink-2">
                  Does this area have the traits of places where this business usually survives? Driven by residents
                  in reach, the customer segment that matters for the business, and nearby demand anchors.
                </dd>
              </div>
              <div className="border-l-2 border-signal pl-3">
                <dt className="text-[15px] font-semibold">Opportunity gap</dt>
                <dd className="mt-1 text-[14px] leading-relaxed text-ink-2">
                  Is supply still short compared with similar areas? Positive means fewer businesses than expected;
                  negative means the area is saturated.
                </dd>
              </div>
            </dl>
          </div>

          <div className="mt-8 grid gap-px border border-hairline bg-hairline md:grid-cols-3">
            {[
              {
                kicker: "Similarity",
                title: "Weights are learned, then shown",
                body: "Two areas are similar when demand, anchors and (where available) purchasing power are similar. How much each factor counts is fitted on the city's own data and displayed on every card.",
              },
              {
                kicker: "Competition pattern",
                title: "Laundries repel, cafés cluster",
                body: "Dispersed types (laundry, pharmacy, grocery) lose customers to neighbours, so the gap is used as-is. Clustered types (cafés, eateries) are only ranked where a scene already exists.",
              },
              {
                kicker: "Ranking",
                title: "Filter first, then sort by gap",
                body: "Budget, distance from home and zoning remove candidates. Only the top quarter of the city by Feasibility is considered, and those are ordered by Gap. Low-fit options sink but are not hidden.",
              },
            ].map((card) => (
              <div key={card.title} className="bg-surface p-4 lg:p-5">
                <MonoLabel>{card.kicker}</MonoLabel>
                <h3 className="mt-2 text-[16px] font-semibold tracking-tight">{card.title}</h3>
                <p className="mt-2 text-[13.5px] leading-relaxed text-ink-2">{card.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* ----------------------------------------------------- holdout */}
        <section className="border-y border-hairline bg-surface">
          <div className="mx-auto max-w-[1180px] px-4 py-10 sm:px-6 lg:py-14">
            <SectionTitle
              id="holdout"
              kicker="02 · Holdout validation"
              title="Hide real businesses. See if the score finds them."
              lede="A location score is easy to make and hard to trust. The test below asks a simple question: if we remove businesses that genuinely exist, does Feasibility still rank their locations highly?"
            />

            <ol className="mt-6 grid gap-px border border-hairline bg-hairline md:grid-cols-3">
              {HOLDOUT_STEPS.map((step, i) => (
                <li key={step.title} className="bg-canvas p-4">
                  <span className="font-mono text-[22px] font-semibold leading-none">{String(i + 1).padStart(2, "0")}</span>
                  <h3 className="mt-2.5 text-[15px] font-semibold tracking-tight">{step.title}</h3>
                  <p className="mt-1.5 text-[13.5px] leading-relaxed text-ink-2">{step.body}</p>
                </li>
              ))}
            </ol>

            <div className="mt-6">
              <HoldoutPanel />
            </div>

            <div className="mt-10 max-w-[78ch]">
              <h3 className="text-[17px] font-semibold tracking-tight">A stricter test: hide whole neighbourhoods</h3>
              <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">
                A hidden business usually has visible neighbours, which flatters the test above. Here whole blocks of
                the city (H3 resolution 6, about 36 km²) are hidden at once, nothing within a catchment of them is used
                for training, and the model is chosen on other blocks before it sees the test block. Moran&apos;s I on
                the residuals then asks whether any spatial pattern is left unexplained.
              </p>
            </div>
            <div className="mt-4">
              <SpatialCvPanel />
            </div>

            <div className="mt-6 max-w-[78ch] border-l-2 border-signal pl-4">
              <h3 className="text-[15.5px] font-semibold">Why only Feasibility is validated this way</h3>
              <p className="mt-1.5 text-[14px] leading-relaxed text-ink-2">
                Hidden businesses sit in areas that are already busy, and Gap is low precisely in busy areas. Scoring
                Gap against them would punish it for doing its job. So Gap is published as transparent arithmetic,
                and Citylyst does not claim it is proven.
              </p>
            </div>
          </div>
        </section>

        {/* -------------------------------------------------------- data */}
        <section className="mx-auto max-w-[1180px] px-4 py-10 sm:px-6 lg:py-14">
          <SectionTitle
            id="data"
            kicker="03 · Data & licences"
            title="Open sources only, attributed in full."
            lede="Existing businesses come from three open datasets that are merged and de-duplicated. Google Places is deliberately not used: its terms restrict storing results and combining them with non-Google maps."
          />
          <div className="mt-6 space-y-8">
            <CoverageTable />
            <div>
              <MonoLabel tone="ink" className="mb-2 block">
                Sources and licences
              </MonoLabel>
              <SourcesTable />
            </div>
          </div>
        </section>

        {/* --------------------------------------------- responsible AI */}
        <section className="border-t border-hairline bg-surface">
          <div className="mx-auto max-w-[1180px] px-4 py-10 sm:px-6 lg:py-14">
            <SectionTitle
              id="responsible-ai"
              kicker="04 · Responsible AI"
              title="What we commit to, and what we cannot see."
            />
            <div className="mt-6 grid gap-8 lg:grid-cols-2">
              <div>
                <h3 className="mono-label text-ink">Commitments</h3>
                <ul className="mt-3 divide-y divide-hairline border-y border-hairline">
                  {COMMITMENTS.map((item) => (
                    <li key={item.title} className="py-3">
                      <p className="text-[14.5px] font-semibold">{item.title}</p>
                      <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{item.body}</p>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="mono-label text-ink">Known limitations</h3>
                <ul className="mt-3 divide-y divide-hairline border-y border-hairline">
                  {LIMITATIONS.map((item) => (
                    <li key={item.title} className="py-3">
                      <p className="text-[14.5px] font-semibold">{item.title}</p>
                      <p className="mt-1 text-[13.5px] leading-relaxed text-ink-2">{item.body}</p>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <BlueprintFrame marks strong tone="canvas" className="mt-8 flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-[60ch] text-[14.5px] leading-relaxed text-ink-2">
                Citylyst is a research aid for people deciding what to open and where. It is not financial,
                investment or legal advice, and it does not forecast revenue.
              </p>
              <Link href="/explore?preset=mr-a" className={buttonClass("primary", "md")}>
                See it on the map
                <ArrowRight aria-hidden size={15} strokeWidth={1.75} />
              </Link>
            </BlueprintFrame>
          </div>
        </section>
      </main>

      <AttributionBar />
    </div>
  );
}
