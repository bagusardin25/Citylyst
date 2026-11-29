import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BlueprintFrame, HumanUnderline, MonoLabel, buttonClass, cx } from "@/components/blueprint/primitives";
import { HeroEntry, HeroMapFrame, ModeLink, TransparencyStrip } from "@/components/landing/HeroEntry";
import { AttributionBar } from "@/components/layout/AttributionBar";
import { TopNav } from "@/components/layout/TopNav";

const STORY: { step: string; title: string; body: string; log: string }[] = [
  {
    step: "01",
    title: "He asks one question",
    body: "Mr. A is 35, was laid off last month, and has about Rp50 million in severance. He wants to open something in the city he lives in, and has no idea what still has room.",
    log: "“Rp50M in Surabaya — what should I open?”",
  },
  {
    step: "02",
    title: "The agent calls tools, in the open",
    body: "It profiles the city, scores every hexagon for every business type he can afford, finds the areas most like each candidate, and checks licensing. Each call appears live and its raw output can be opened.",
    log: "score_locations → get_similar_areas → check_permit",
  },
  {
    step: "03",
    title: "He gets a dossier, not a guess",
    body: "A ranked shortlist with two separate scores, the comparison behind them, the risks, the permit path, and how many customers a day he would need to break even — with every assumption editable.",
    log: "Feasibility · Gap · Fit · Confidence",
  },
];

const DIFFERENCES: { title: string; body: string }[] = [
  {
    title: "Two scores, never one",
    body: "Feasibility asks whether a business belongs in an area. Gap asks whether supply is still short there. An empty street is not an opportunity unless both agree.",
  },
  {
    title: "Empty is compared, not assumed",
    body: "Each area is measured against the dozen areas most like it. “Similar areas support five laundries; this one has one” is a claim you can check.",
  },
  {
    title: "It tells you what to avoid",
    body: "The same maths that finds gaps finds saturation. Crowded categories are listed separately so nobody opens the fortieth café on the same street.",
  },
  {
    title: "It admits what it cannot see",
    body: "Open data under-counts small businesses, zoning plans are missing in places, and population grids are estimates. Each result carries a confidence level and its sources.",
  },
];

export default function HomePage() {
  return (
    <div className="min-h-dvh">
      <TopNav active="home" />

      <main>
        {/* ---------------------------------------------------------- hero */}
        <section className="bp-grid border-b border-hairline">
          <div className="mx-auto grid max-w-[1360px] gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-10 lg:py-12">
            <div className="flex flex-col justify-center">
              <MonoLabel tone="signal">Spatial AI agent · Surabaya pilot · SLAY HACKS 2026</MonoLabel>
              <h1 className="mt-4 max-w-[13ch] text-[clamp(2.5rem,5.6vw,4.5rem)] font-bold leading-[0.98] tracking-[-0.035em] text-ink">
                Find the business your city is <HumanUnderline>missing.</HumanUnderline>
              </h1>
              <p className="mt-5 max-w-[52ch] text-[16.5px] leading-relaxed text-ink-2">
                Citylyst scores every 175-metre hexagon of a city for two things: whether a business belongs there,
                and whether supply is still short. It runs on open spatial data and scoring you can audit, line by
                line.
              </p>
              <div className="mt-7 max-w-[560px]">
                <HeroEntry />
              </div>
            </div>
            <HeroMapFrame />
          </div>
        </section>

        {/* ------------------------------------------------- transparency */}
        <section aria-label="Why you can trust the numbers" className="mx-auto max-w-[1360px] px-4 py-8 sm:px-6 lg:py-10">
          <TransparencyStrip />
        </section>

        {/* -------------------------------------------------------- story */}
        <section className="border-y border-hairline bg-surface">
          <div className="mx-auto max-w-[1360px] px-4 py-10 sm:px-6 lg:py-14">
            <div className="grid gap-8 lg:grid-cols-[minmax(0,0.42fr)_minmax(0,1fr)] lg:gap-12">
              <div>
                <MonoLabel>Opening story</MonoLabel>
                <h2 className="mt-3 text-[clamp(1.75rem,3vw,2.5rem)] font-bold leading-[1.05] tracking-[-0.025em]">
                  Meet Mr. A.
                </h2>
                <p className="mt-3 max-w-[40ch] text-[15px] leading-relaxed text-ink-2">
                  Most people in his position pick a business by feeling, or copy whatever is trending. That is how
                  one street fills with cafés while the next district has no laundry.
                </p>
                <p className="mt-4 border-l-2 border-signal pl-3 text-[13px] leading-relaxed text-ink-3">
                  Mr. A is a fictional persona and any shop he opens carries a made-up name. Real brands only ever
                  appear as existing-business dots on the map.
                </p>
              </div>
              <ol className="grid gap-px border border-hairline bg-hairline md:grid-cols-3">
                {STORY.map((item) => (
                  <li key={item.step} className="flex flex-col bg-surface p-4 lg:p-5">
                    <span className="font-mono text-[28px] font-semibold leading-none text-ink">{item.step}</span>
                    <h3 className="mt-3 text-[16px] font-semibold tracking-tight">{item.title}</h3>
                    <p className="mt-2 flex-1 text-[13.5px] leading-relaxed text-ink-2">{item.body}</p>
                    <p className="mt-4 border-t border-hairline pt-2.5 font-mono text-[11px] leading-snug text-ink-3">
                      {item.log}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        {/* -------------------------------------------------------- modes */}
        <section className="mx-auto max-w-[1360px] px-4 py-10 sm:px-6 lg:py-14">
          <MonoLabel>Three questions · one scoring engine</MonoLabel>
          <h2 className="mt-3 max-w-[22ch] text-[clamp(1.75rem,3vw,2.5rem)] font-bold leading-[1.05] tracking-[-0.025em]">
            Start from what you already know.
          </h2>
          <div className="mt-6 grid gap-3 md:grid-cols-3">
            <ModeLink
              code="M1 · RECOMMEND"
              title="What should I open?"
              body="Give a city and a budget. Optionally pin your home and say how far you would travel. Get the top five business × area pairs, and a list of what to avoid."
              cta="Recommend for me"
              href="/explore"
            />
            <ModeLink
              code="M3 · INSPECT POINT"
              title="I have a spot here."
              body="Own a shop-house, a garage or an empty lot? Click it on the map and see which business types that exact point supports best."
              cta="Inspect a point"
              href="/explore?mode=inspect"
            />
            <ModeLink
              code="M2 · FIND SPOT"
              title="Where should I open it?"
              body="Already set on a pharmacy or a bakery? Pick the type and the map switches to that business's own gap layer and best cells."
              cta="Find a location"
              href="/explore?mode=find"
            />
          </div>
        </section>

        {/* -------------------------------------------------- differences */}
        <section className="border-t border-hairline bg-surface">
          <div className="mx-auto max-w-[1360px] px-4 py-10 sm:px-6 lg:py-14">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <MonoLabel>Not a chatbot glued to a map</MonoLabel>
                <h2 className="mt-3 max-w-[24ch] text-[clamp(1.75rem,3vw,2.5rem)] font-bold leading-[1.05] tracking-[-0.025em]">
                  The numbers come from data. The words come from AI.
                </h2>
              </div>
              <Link href="/methodology" className={cx(buttonClass("secondary", "md"))}>
                Read the methodology
                <ArrowRight aria-hidden size={14} strokeWidth={1.5} />
              </Link>
            </div>
            <dl className="mt-7 grid gap-x-10 gap-y-6 md:grid-cols-2">
              {DIFFERENCES.map((item, i) => (
                <div key={item.title} className="grid grid-cols-[auto_1fr] gap-x-3 border-t border-hairline pt-4">
                  <span className="font-mono text-[11px] text-ink-3">{String.fromCharCode(65 + i)}</span>
                  <div>
                    <dt className="text-[16px] font-semibold tracking-tight">{item.title}</dt>
                    <dd className="mt-1.5 max-w-[56ch] text-[14px] leading-relaxed text-ink-2">{item.body}</dd>
                  </div>
                </div>
              ))}
            </dl>
          </div>
        </section>

        {/* ---------------------------------------------------------- CTA */}
        <section className="bp-grid border-t border-hairline">
          <div className="mx-auto max-w-[1360px] px-4 py-10 sm:px-6 lg:py-12">
            <BlueprintFrame marks strong className="flex flex-col items-start gap-4 p-5 sm:flex-row sm:items-center sm:justify-between lg:p-7">
              <div>
                <h2 className="text-[22px] font-bold tracking-tight">See it run on Surabaya.</h2>
                <p className="mt-1 text-[14.5px] text-ink-2">
                  The workspace opens with Mr. A&apos;s question already answered, map and all.
                </p>
              </div>
              <Link href="/explore?preset=mr-a" className={buttonClass("primary", "lg")}>
                Open the workspace
                <ArrowRight aria-hidden size={16} strokeWidth={1.75} />
              </Link>
            </BlueprintFrame>
          </div>
        </section>
      </main>

      <AttributionBar />
    </div>
  );
}
