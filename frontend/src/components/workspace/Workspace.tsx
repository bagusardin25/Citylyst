"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { AgentSynthesis, AgentTimeline } from "@/components/agent/AgentTimeline";
import { FollowUpBar } from "@/components/agent/FollowUpBar";
import { QueryComposer } from "@/components/agent/QueryComposer";
import { cx } from "@/components/blueprint/primitives";
import { TopNav } from "@/components/layout/TopNav";
import { CityBenchmarkModal } from "@/components/results/CityBenchmarkModal";
import { CompareModal } from "@/components/results/CompareModal";
import { InspectorDrawer } from "@/components/results/InspectorDrawer";
import { RecommendationList } from "@/components/results/RecommendationList";
import { ShortlistModal } from "@/components/results/ShortlistModal";
import { cityMeta } from "@/lib/city";
import { api } from "@/lib/api/client";
import { useIsDesktop, useMounted, usePrefersReducedMotion } from "@/lib/hooks";
import { decodeSharePayload } from "@/lib/shareSpot";
import { localizeReadinessReason } from "@/lib/i18nData";
import { useI18n } from "@/lib/useI18n";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { BusinessType, CityProfile } from "@/types/citylyst";

function CityMapLoading() {
  const { bi } = useI18n();
  return (
    <div className="bp-grid flex h-full w-full items-center justify-center bg-canvas">
      <p className="mono-label bp-pulse text-ink-3">{bi("Loading map canvas…", "Memuat kanvas peta…")}</p>
    </div>
  );
}

const CityMapCanvas = dynamic(() => import("@/components/map/CityMapCanvas"), {
  ssr: false,
  loading: () => <CityMapLoading />,
});

const EASE = [0.22, 1, 0.36, 1] as const;

type SheetTab = "search" | "results" | "inspector";
type SheetSnap = "peek" | "half" | "full";

const SNAP_HEIGHT: Record<SheetSnap, string> = {
  peek: "92px",
  half: "52dvh",
  full: "calc(100dvh - 148px)",
};

function LeftPanel({ city, businessTypes }: { city: CityProfile | null; businessTypes: BusinessType[] }) {
  return (
    <>
      <QueryComposer city={city} businessTypes={businessTypes} />
      <AgentTimeline />
      <AgentSynthesis />
      <RecommendationList />
    </>
  );
}

function MobileSheet({ city, businessTypes }: { city: CityProfile | null; businessTypes: BusinessType[] }) {
  const selected = useWorkspaceStore((s) => s.selected);
  const runStatus = useWorkspaceStore((s) => s.runStatus);
  const result = useWorkspaceStore((s) => s.result);
  const pinMode = useWorkspaceStore((s) => s.pinMode);
  const openStepId = useWorkspaceStore((s) => s.openStepId);
  const { bi } = useI18n();
  const [tab, setTab] = useState<SheetTab>("search");
  const [snap, setSnap] = useState<SheetSnap>("half");
  const dragStart = useRef<number | null>(null);

  // Follow the flow: results when a run lands, details when something is picked, steps when a citation is clicked.
  useEffect(() => {
    if (selected) {
      setTab("inspector");
      setSnap("half");
    }
  }, [selected]);
  useEffect(() => {
    if (runStatus === "running") {
      setTab("search");
      setSnap("half");
    } else if (runStatus === "done" && result) {
      setTab("results");
      setSnap("half");
    }
  }, [runStatus, result]);
  // Out of the way while the person aims at the map, then back where it was: once the pin is down they go on with
  // the form (distance, then run), which a sheet left at peek hid behind its tab row.
  const snapBeforePin = useRef<SheetSnap | null>(null);
  useEffect(() => {
    if (pinMode) {
      setSnap((current) => {
        snapBeforePin.current = current;
        return "peek";
      });
    } else if (snapBeforePin.current) {
      const previous = snapBeforePin.current;
      snapBeforePin.current = null;
      setSnap(previous === "peek" ? "half" : previous);
    }
  }, [pinMode]);
  useEffect(() => {
    if (openStepId) {
      setTab("search");
      setSnap("full");
    }
  }, [openStepId]);

  const order: SheetSnap[] = ["peek", "half", "full"];
  const step = (direction: 1 | -1) =>
    setSnap((current) => order[Math.min(2, Math.max(0, order.indexOf(current) + direction))]);

  const tabs: { id: SheetTab; label: string; disabled?: boolean }[] = [
    { id: "search", label: bi("Search", "Cari") },
    { id: "results", label: bi("Results", "Hasil"), disabled: !result && runStatus !== "running" },
    { id: "inspector", label: bi("Details", "Rincian"), disabled: !selected },
  ];

  return (
    <section
      aria-label={bi("Workspace panels", "Panel workspace")}
      className="absolute inset-x-0 bottom-0 z-20 flex flex-col border-t border-strong bg-surface shadow-float transition-[height] duration-300 ease-bp"
      style={{ height: SNAP_HEIGHT[snap] }}
    >
      <button
        type="button"
        aria-label={snap === "full" ? bi("Collapse panel", "Kecilkan panel") : bi("Expand panel", "Perbesar panel")}
        onClick={() => setSnap((current) => (current === "peek" ? "half" : current === "half" ? "full" : "peek"))}
        onPointerDown={(event) => {
          dragStart.current = event.clientY;
        }}
        onPointerUp={(event) => {
          if (dragStart.current === null) return;
          const delta = event.clientY - dragStart.current;
          dragStart.current = null;
          if (Math.abs(delta) > 24) {
            event.preventDefault();
            step(delta < 0 ? 1 : -1);
          }
        }}
        className="flex h-6 w-full shrink-0 touch-none items-center justify-center"
      >
        <span aria-hidden className="h-1 w-10 rounded-full bg-hairline" />
      </button>
      <div role="tablist" aria-label={bi("Panels", "Panel")} className="flex shrink-0 border-b border-hairline px-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            disabled={t.disabled}
            onClick={() => {
              setTab(t.id);
              if (snap === "peek") setSnap("half");
            }}
            className={cx(
              "mono-label -mb-px h-10 flex-1 border-b-2 px-1 transition-colors duration-200 ease-bp disabled:opacity-40",
              tab === t.id ? "border-signal text-ink" : "border-transparent text-ink-3",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" className="scroll-thin min-h-0 flex-1 overflow-y-auto">
        {tab === "search" && (
          <>
            <QueryComposer city={city} businessTypes={businessTypes} />
            <AgentTimeline />
          </>
        )}
        {tab === "results" && (
          <>
            <AgentSynthesis />
            <RecommendationList />
          </>
        )}
        {tab === "inspector" && selected && <InspectorDrawer key={selected.id} item={selected} />}
      </div>
      {(tab === "results" || tab === "inspector") && result && <FollowUpBar />}
    </section>
  );
}

export function Workspace() {
  const isDesktop = useIsDesktop();
  const mounted = useMounted();
  const reducedMotion = usePrefersReducedMotion();
  const router = useRouter();
  const searchParams = useSearchParams();
  const selected = useWorkspaceStore((s) => s.selected);
  const result = useWorkspaceStore((s) => s.result);
  const runStatus = useWorkspaceStore((s) => s.runStatus);
  const { locale, bi } = useI18n();
  const [city, setCity] = useState<CityProfile | null>(null);
  const [businessTypes, setBusinessTypes] = useState<BusinessType[]>([]);
  const [bootError, setBootError] = useState(false);
  const presetHandled = useRef(false);

  useEffect(() => {
    useWorkspaceStore.getState().hydrateLocalWorkspace();
    let alive = true;
    Promise.all([api.cityProfile(), api.businessTypes()])
      .then(([profile, types]) => {
        if (!alive) return;
        setCity(profile);
        setBusinessTypes(types);
      })
      .catch(() => alive && setBootError(true));
    return () => {
      alive = false;
    };
  }, []);

  // One-click entry from landing page or shared snapshot links (?share=..., ?preset=mr-a, ?mode=...).
  useEffect(() => {
    if (presetHandled.current) return;
    presetHandled.current = true;
    const store = useWorkspaceStore.getState();
    const shareToken = searchParams.get("share");
    if (shareToken) {
      const payload = decodeSharePayload(shareToken);
      const cityParam = searchParams.get("city");
      router.replace(cityParam ? `/explore?city=${encodeURIComponent(cityParam)}` : "/explore", { scroll: false });
      if (payload) {
        void store.openSharedSpot(payload);
      } else {
        store.setNotice(
          store.locale === "id"
            ? "Tautan yang dibagikan tampak tidak lengkap atau kedaluwarsa."
            : "That shared link looks incomplete or expired.",
        );
      }
      return;
    }
    const mode = searchParams.get("mode");
    if (mode === "inspect" || mode === "find" || mode === "desert") {
      store.setMode(mode === "inspect" ? "inspect_point" : mode === "desert" ? "service_desert" : "find_location");
      router.replace("/explore", { scroll: false });
    } else if (searchParams.get("preset") === "mr-a") {
      store.applyMrAPreset();
      router.replace("/explore", { scroll: false });
      void useWorkspaceStore.getState().run();
    } else if (searchParams.get("run") === "1" && store.runStatus === "idle") {
      router.replace("/explore", { scroll: false });
      void store.run();
    }
  }, [router, searchParams]);

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-canvas">
      <TopNav variant="workspace" />
      {bootError && (
        <p role="alert" className="border-b border-avoid/40 bg-surface px-4 py-1.5 text-[12.5px] text-avoid">
          {bi("Could not load the city profile. Reload the page to try again.", "Gagal memuat data kota. Muat ulang halaman untuk mencoba lagi.")}
        </p>
      )}
      {city?.readiness?.status === "limited_data" && (
        <p role="status" className="border-b border-warn/50 bg-surface px-4 py-1.5 text-[12.5px] leading-snug text-ink-2">
          <span className="font-medium text-ink">
            {bi(`Limited data for ${cityMeta().label}.`, `Data terbatas untuk ${cityMeta().label}.`)}
          </span>{" "}
          {bi(
            "Read results as leads to check on the ground, not final recommendations.",
            "Jadikan hasil sebagai petunjuk awal untuk dicek langsung di lapangan.",
          )}{" "}
          {city.readiness.reasons.map((r) => localizeReadinessReason(r, locale)).join(" ")}
        </p>
      )}

      {!mounted ? (
        // Layout depends on the viewport, which the server cannot know: hold a neutral
        // canvas until hydration instead of flashing the wrong layout.
        <div className="bp-grid flex min-h-0 flex-1 items-center justify-center">
          <p className="mono-label bp-pulse text-ink-3">{bi("Preparing workspace…", "Menyiapkan aplikasi…")}</p>
        </div>
      ) : isDesktop ? (
        <>
          <div className="flex min-h-0 flex-1">
            <aside
              aria-label={bi("Search and results", "Pencarian dan hasil")}
              className="scroll-thin w-[360px] shrink-0 overflow-y-auto border-r border-hairline bg-surface"
            >
              <LeftPanel city={city} businessTypes={businessTypes} />
            </aside>
            <main className="relative min-w-0 flex-1">
              <CityMapCanvas businessTypes={businessTypes} />
            </main>
            <AnimatePresence initial={false}>
              {selected && (
                <motion.aside
                  key="inspector"
                  aria-label={bi("Location details", "Rincian lokasi")}
                  initial={reducedMotion ? false : { width: 0, opacity: 0 }}
                  animate={{ width: 416, opacity: 1 }}
                  exit={reducedMotion ? { opacity: 0 } : { width: 0, opacity: 0 }}
                  transition={{ duration: 0.26, ease: EASE }}
                  className="shrink-0 overflow-hidden border-l border-hairline bg-surface"
                >
                  <div className="h-full w-[416px]">
                    <InspectorDrawer key={selected.id} item={selected} />
                  </div>
                </motion.aside>
              )}
            </AnimatePresence>
          </div>
          {(result || runStatus === "running") && <FollowUpBar />}
        </>
      ) : (
        <div className="relative min-h-0 flex-1">
          <div className="absolute inset-0">
            <CityMapCanvas businessTypes={businessTypes} compact />
          </div>
          <MobileSheet city={city} businessTypes={businessTypes} />
        </div>
      )}

      <CompareModal />
      <ShortlistModal />
      <CityBenchmarkModal businessTypes={businessTypes} />
    </div>
  );
}
