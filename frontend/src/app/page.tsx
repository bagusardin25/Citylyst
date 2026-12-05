import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { BlueprintFrame, HumanUnderline, MonoLabel, buttonClass, cx } from "@/components/blueprint/primitives";
import { HeroEntry, HeroMapFrame, ModeLink, TransparencyStrip } from "@/components/landing/HeroEntry";
import { AttributionBar } from "@/components/layout/AttributionBar";
import { TopNav } from "@/components/layout/TopNav";

const STORY: { step: string; title: string; body: string; log: string }[] = [
  {
    step: "01",
    title: "He asks a simple question",
    body: "Mr. A is 35, was laid off last month, and has Rp50 million in severance. He wants to open a small business in his city, but has no idea what people actually still need.",
    log: "“Rp50M in Surabaya — what should I open?”",
  },
  {
    step: "02",
    title: "The advisor checks real local data",
    body: "It checks nearby residents, existing competitors, similar neighborhoods across the city, and Indonesian permit rules. Every step appears live so you can inspect the numbers yourself.",
    log: "Local demand → Similar neighborhoods → Permits & costs",
  },
  {
    step: "03",
    title: "He gets a clear plan, not a guess",
    body: "A ranked shortlist showing local demand, room to open, realistic risks, permit steps, and how many daily customers he needs to break even — with every assumption editable.",
    log: "Demand · Room to open · Fit · Daily goal",
  },
];

const DIFFERENCES: { title: string; body: string }[] = [
  {
    title: "Two separate scores, never blended",
    body: "Local demand asks whether a business can survive in an area. Room to open asks whether supply is still short there. An empty street is not an opportunity unless both agree.",
  },
  {
    title: "Compared against real neighborhoods",
    body: "Every area is benchmarked against a dozen similar neighborhoods. “Similar areas support five laundries; this one has one” is a claim you can check on the map.",
  },
  {
    title: "Shows what is already crowded",
    body: "The same data that finds openings also flags oversaturated areas, listed separately so nobody opens the fortieth café on the same street.",
  },
  {
    title: "Honest about what it cannot see",
    body: "Public maps miss some home-based shops, zoning maps are incomplete in places, and population figures are estimates. Every result shows its data confidence and sources.",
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
              <MonoLabel tone="signal">AI business advisor · Open local data · SLAY HACKS 2026</MonoLabel>
              <h1 className="mt-4 max-w-[13ch] text-[clamp(2.5rem,5.6vw,4.5rem)] font-bold leading-[0.98] tracking-[-0.035em] text-ink">
                Find the business your city is <HumanUnderline>missing.</HumanUnderline>
              </h1>
              <p className="mt-5 max-w-[52ch] text-[16.5px] leading-relaxed text-ink-2">
                Citylyst checks every neighborhood block to show where a small business can thrive — and where there is
                still room for another one. Built on open city data, never guesswork.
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
          <MonoLabel>Three ways to start</MonoLabel>
          <h2 className="mt-3 max-w-[22ch] text-[clamp(1.75rem,3vw,2.5rem)] font-bold leading-[1.05] tracking-[-0.025em]">
            Start from what you already know.
          </h2>
          <div className="mt-6 grid gap-3 md:grid-cols-3">
            <ModeLink
              code="01 · RECOMMEND"
              title="What should I open?"
              body="Enter your budget, optionally pin your home, and set how far you want to commute. Get the top five business ideas and neighborhoods — plus crowded options to avoid."
              cta="Recommend for me"
              href="/explore"
            />
            <ModeLink
              code="02 · FIND A SPOT"
              title="Where should I open it?"
              body="Already have a pharmacy, laundry, or bakery in mind? Pick the business and see which neighborhoods have strong demand with room to spare."
              cta="Find a location"
              href="/explore?mode=find"
            />
            <ModeLink
              code="03 · CHECK YOUR SPOT"
              title="I already have a spot here."
              body="Own a shop-house, garage, or empty lot? Click it on the map to see which business types fit that exact neighborhood best."
              cta="Check my spot"
              href="/explore?mode=inspect"
            />
          </div>
        </section>

        {/* -------------------------------------------------- differences */}
        <section className="border-t border-hairline bg-surface">
          <div className="mx-auto max-w-[1360px] px-4 py-10 sm:px-6 lg:py-14">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <MonoLabel>Built for real decisions</MonoLabel>
                <h2 className="mt-3 max-w-[24ch] text-[clamp(1.75rem,3vw,2.5rem)] font-bold leading-[1.05] tracking-[-0.025em]">
                  The numbers come from data. The words come from AI.
                </h2>
              </div>
              <Link href="/methodology" className={cx(buttonClass("secondary", "md"))}>
                See how it works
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
                <h2 className="text-[22px] font-bold tracking-tight">See it in action.</h2>
                <p className="mt-1 text-[14.5px] text-ink-2">
                  Open the workspace with Mr. A&apos;s Rp50M scenario ready to explore on the map.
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
