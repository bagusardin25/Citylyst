"use client";

import { useEffect, useId, useState } from "react";
import { ChevronDown, Compass, MapPin, Pencil, Play, Square, X } from "lucide-react";
import { Button, Chip, MonoLabel, cx } from "@/components/blueprint/primitives";
import { cityMeta, useCurrentCity } from "@/lib/city";
import { formatCoord, formatIdr, formatUsdApprox } from "@/lib/format";
import { parseArea, parseBudgetIdr, parseDistanceKm } from "@/lib/query";
import { useI18n } from "@/lib/useI18n";
import { MR_A_PRESET, useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { BusinessType, CityProfile } from "@/types/citylyst";
import { PlaceSearchBox } from "./PlaceSearchBox";
import { ProfileIntake, profileSummary } from "./ProfileIntake";

const BUDGET_MIN = 5;
const BUDGET_MAX = 250;
const BUDGET_PRESETS = [25, 50, 100];

function rangeFill(value: number, min: number, max: number): React.CSSProperties {
  return { ["--fill" as string]: `${((value - min) / (max - min)) * 100}%` };
}

function BudgetField() {
  const budgetIdr = useWorkspaceStore((s) => s.budgetIdr);
  const setBudget = useWorkspaceStore((s) => s.setBudget);
  const { t, bi } = useI18n();
  const id = useId();
  const millions = budgetIdr / 1e6;
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="mono-label text-ink-3">
          {t("composer.budget")}
        </label>
        <span className="font-mono text-[11px] text-ink-3">{formatUsdApprox(budgetIdr)}</span>
      </div>
      <div className="mt-1 flex items-center gap-2">
        <div className="flex h-9 w-[124px] shrink-0 items-center rounded-bp border border-hairline bg-surface focus-within:border-strong focus-within:outline-2 focus-within:outline-offset-1 focus-within:outline-blueprint">
          <span className="pl-2 font-mono text-[11px] text-ink-3">IDR</span>
          <input
            id={id}
            type="number"
            inputMode="decimal"
            min={1}
            max={5000}
            step={5}
            value={Number.isFinite(millions) ? millions : ""}
            onChange={(event) => {
              const next = Number(event.target.value);
              if (Number.isFinite(next) && next >= 0) setBudget(next * 1e6);
            }}
            className="tnum w-full min-w-0 bg-transparent px-1.5 text-right font-mono text-[13px] text-ink outline-none"
          />
          <span className="pr-2 font-mono text-[11px] text-ink-3">{bi("M", "jt")}</span>
        </div>
        <input
          type="range"
          aria-label={bi("Starting budget in million rupiah", "Modal awal dalam juta rupiah")}
          min={BUDGET_MIN}
          max={BUDGET_MAX}
          step={5}
          value={Math.min(BUDGET_MAX, Math.max(BUDGET_MIN, millions))}
          onChange={(event) => setBudget(Number(event.target.value) * 1e6)}
          className="bp-range"
          style={rangeFill(Math.min(BUDGET_MAX, Math.max(BUDGET_MIN, millions)), BUDGET_MIN, BUDGET_MAX)}
        />
      </div>
      <div className="mt-1.5 flex items-center gap-1.5">
        {BUDGET_PRESETS.map((preset) => {
          const active = Math.round(millions) === preset;
          return (
            <button
              key={preset}
              type="button"
              onClick={() => setBudget(preset * 1e6)}
              className={cx(
                "rounded-bp border px-2 py-0.5 font-mono text-[11px] transition-colors duration-200 ease-bp",
                active
                  ? "border-strong bg-ink text-surface"
                  : "border-hairline bg-surface text-ink-2 hover:border-strong hover:text-ink",
              )}
            >
              Rp{preset}{bi("M", "jt")}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function HomeField() {
  const home = useWorkspaceStore((s) => s.home);
  const homeLabel = useWorkspaceStore((s) => s.homeLabel);
  const pinMode = useWorkspaceStore((s) => s.pinMode);
  const maxDistanceKm = useWorkspaceStore((s) => s.maxDistanceKm);
  const setPinMode = useWorkspaceStore((s) => s.setPinMode);
  const setHome = useWorkspaceStore((s) => s.setHome);
  const setMaxDistance = useWorkspaceStore((s) => s.setMaxDistance);
  const flyTo = useWorkspaceStore((s) => s.flyTo);
  const { t, bi } = useI18n();
  const id = useId();

  return (
    <div>
      <MonoLabel as="p">{t("composer.homeHeader")}</MonoLabel>
      <PlaceSearchBox
        compact
        clearOnSelect
        placeholder={t("composer.searchPlace")}
        ariaLabel={bi("Search a place to set as your home pin", "Cari tempat untuk dijadikan pin rumah")}
        className="mt-1"
        onSelect={(place) => {
          setHome(place.position, bi(`near ${place.name}`, `dekat ${place.name}`));
          flyTo(place.position, 13.8);
        }}
      />
      <div className="mt-1.5 flex items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          aria-pressed={pinMode}
          onClick={() => setPinMode(!pinMode)}
          className={cx(pinMode && "border-blueprint text-blueprint")}
        >
          <MapPin aria-hidden size={13} strokeWidth={1.5} />
          {pinMode ? t("composer.tapMap") : home ? t("composer.moveHomePin") : t("composer.pinOnMap")}
        </Button>
        {home && (
          <>
            <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-2">
              {homeLabel ?? formatCoord(home[1], home[0], 3)}
            </span>
            <button
              type="button"
              onClick={() => setHome(null)}
              aria-label={bi("Remove home pin", "Hapus pin rumah")}
              className="flex size-8 shrink-0 items-center justify-center rounded-bp text-ink-3 hover:bg-subtle hover:text-ink"
            >
              <X aria-hidden size={14} strokeWidth={1.5} />
            </button>
          </>
        )}
      </div>
      <div className={cx("mt-2", !home && "opacity-60")}>
        <div className="flex items-baseline justify-between">
          <label htmlFor={id} className="text-[12px] text-ink-2">
            {t("composer.maxDistance")}
          </label>
          <span className="font-mono text-[12px] text-ink">{maxDistanceKm} km</span>
        </div>
        <input
          id={id}
          type="range"
          min={1}
          max={10}
          step={0.5}
          disabled={!home}
          value={maxDistanceKm}
          onChange={(event) => setMaxDistance(Number(event.target.value))}
          className="bp-range"
          style={rangeFill(maxDistanceKm, 1, 10)}
        />
        {!home && <p className="text-[11.5px] text-ink-3">{t("composer.homeHint")}</p>}
      </div>
    </div>
  );
}

function ProfileDisclosure() {
  const profile = useWorkspaceStore((s) => s.profile);
  const { locale, t } = useI18n();
  const [open, setOpen] = useState(false);
  const summary = profileSummary(profile, locale);
  return (
    <div className="border-t border-hairline pt-2.5">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex min-h-8 w-full items-center gap-2 text-left"
      >
        <span className="mono-label text-ink">{t("composer.personalize")}</span>
        <span className="min-w-0 flex-1 truncate text-[12px] text-ink-3">
          {summary || t("composer.personalizeHint")}
        </span>
        <ChevronDown
          aria-hidden
          size={14}
          strokeWidth={1.5}
          className={cx("shrink-0 text-ink-3 transition-transform duration-200 ease-bp", open && "rotate-180")}
        />
      </button>
      {open && (
        <div className="pb-1 pt-2">
          <ProfileIntake />
        </div>
      )}
    </div>
  );
}

function RunButton({ label, disabled }: { label: string; disabled?: boolean }) {
  const runStatus = useWorkspaceStore((s) => s.runStatus);
  const run = useWorkspaceStore((s) => s.run);
  const cancelRun = useWorkspaceStore((s) => s.cancelRun);
  const { t } = useI18n();
  if (runStatus === "running") {
    return (
      <Button variant="secondary" className="w-full" onClick={cancelRun}>
        <Square aria-hidden size={12} strokeWidth={1.75} />
        {t("composer.stopSearch")}
      </Button>
    );
  }
  return (
    <Button variant="primary" className="w-full" disabled={disabled} onClick={() => void run()}>
      <Play aria-hidden size={13} strokeWidth={1.75} />
      {label}
    </Button>
  );
}

/* ---------------------------------------------------------------- M1 form */

function RecommendForm({ city }: { city: CityProfile | null }) {
  const cityId = useCurrentCity();
  const queryText = useWorkspaceStore((s) => s.queryText);
  const budgetIdr = useWorkspaceStore((s) => s.budgetIdr);
  const setQueryText = useWorkspaceStore((s) => s.setQueryText);
  const setBudget = useWorkspaceStore((s) => s.setBudget);
  const setHome = useWorkspaceStore((s) => s.setHome);
  const setMaxDistance = useWorkspaceStore((s) => s.setMaxDistance);
  const applyMrAPreset = useWorkspaceStore((s) => s.applyMrAPreset);
  const run = useWorkspaceStore((s) => s.run);
  const { t, bi } = useI18n();
  const [understood, setUnderstood] = useState<string[]>([]);
  const textId = useId();

  function handleText(text: string) {
    setQueryText(text);
    const notes: string[] = [];
    const budget = parseBudgetIdr(text);
    if (budget) {
      setBudget(budget);
      notes.push(formatIdr(budget));
    }
    const area = city ? parseArea(text, city.area_names) : null;
    if (area) {
      setHome(area.position, bi(`near ${area.name}`, `dekat ${area.name}`));
      notes.push(bi(`near ${area.name}`, `dekat ${area.name}`));
    }
    const km = parseDistanceKm(text);
    if (km) {
      setMaxDistance(Math.min(10, Math.max(1, km)));
      notes.push(bi(`max ${km} km`, `maks ${km} km`));
    }
    setUnderstood(notes);
  }

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={textId} className="mono-label text-ink-3">
          {t("composer.recommendLabel")}
        </label>
        <textarea
          id={textId}
          rows={3}
          value={queryText}
          onChange={(event) => handleText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) void run();
          }}
          placeholder={bi(
            `e.g. Rp50M in ${cityMeta(cityId).label}, max 3 km`,
            `mis. Rp50 juta di ${cityMeta(cityId).label}, maks 3 km`,
          )}
          className="mt-1 block w-full resize-none rounded-bp border border-hairline bg-surface px-2.5 py-2 text-[13.5px] leading-snug text-ink placeholder:text-ink-3 focus:border-strong"
        />
        {understood.length > 0 && (
          <p className="mt-1 flex flex-wrap items-center gap-1 text-[11.5px] text-ink-3">
            {bi("Understood:", "Terbaca:")}
            {understood.map((note) => (
              <span key={note} className="rounded-bp border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[10.5px] text-ink-2">
                {note}
              </span>
            ))}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between gap-2 rounded-bp border border-hairline bg-subtle px-2.5 py-1.5">
        <span className="mono-label text-ink-3">{bi("City", "Kota")}</span>
        <span className="font-mono text-[12px] text-ink">
          {cityMeta(cityId).label}
          {cityId === "surabaya" ? bi(" · pilot city", " · kota pilot") : ""}
        </span>
      </div>

      <BudgetField />
      <HomeField />
      <ProfileDisclosure />

      <div className="space-y-2 pt-0.5">
        <RunButton label={t("composer.recommendBtn")} disabled={budgetIdr <= 0} />
        <Chip
          pressed={false}
          className="w-full justify-center"
          onClick={() => {
            applyMrAPreset();
            setUnderstood([]);
            void useWorkspaceStore.getState().run();
          }}
        >
          {bi(`Try ${MR_A_PRESET.label} example`, "Coba studi kasus Pak A — Rp50 jt")}
        </Chip>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- M3 form */

function InspectForm() {
  const flyTo = useWorkspaceStore((s) => s.flyTo);
  const inspectPoint = useWorkspaceStore((s) => s.inspectPoint);
  const inspectAt = useWorkspaceStore((s) => s.inspectAt);
  const { bi } = useI18n();

  return (
    <div className="space-y-3">
      <p className="text-[13px] leading-snug text-ink-2">
        {bi("Have a shop-house, garage, or empty lot? ", "Punya ruko, garasi, atau lahan kosong? ")}
        <span className="font-medium text-ink">
          {bi("Search a landmark or click any spot on the map", "Cari landmark atau klik titik mana saja di peta")}
        </span>{" "}
        {bi("to see which businesses fit it best.", "untuk melihat jenis usaha yang paling cocok di situ.")}
      </p>
      <div>
        <MonoLabel as="p">{bi("Search neighborhood or landmark", "Cari kelurahan atau landmark")}</MonoLabel>
        <PlaceSearchBox
          placeholder={bi("e.g. ITS, Rungkut, Stasiun Gubeng, Suhat…", "mis. ITS, Rungkut, Stasiun Gubeng, Suhat…")}
          ariaLabel={bi("Search neighborhood or landmark to inspect", "Cari kelurahan atau landmark untuk dicek")}
          className="mt-1"
          onSelect={(place) => {
            flyTo(place.position, 14.3, 15);
            void inspectAt(place.position);
          }}
        />
      </div>
      <BudgetField />
      <ProfileDisclosure />
      {inspectPoint && (
        <Button variant="secondary" className="w-full" onClick={() => void inspectAt(inspectPoint)}>
          <Play aria-hidden size={13} strokeWidth={1.75} />
          {bi("Check this spot again", "Cek ulang lokasi ini")}
        </Button>
      )}
    </div>
  );
}

/* ---------------------------------------------------------------- M4 form */

function DesertForm({ businessTypes }: { businessTypes: BusinessType[] }) {
  const desertBusinessId = useWorkspaceStore((s) => s.desertBusinessId);
  const runServiceDeserts = useWorkspaceStore((s) => s.runServiceDeserts);
  const runStatus = useWorkspaceStore((s) => s.runStatus);
  const { t, bi, bizShort } = useI18n();
  const essentials = businessTypes.filter((b) => b.competition_pattern === "dispersed");

  return (
    <div className="space-y-3">
      <div className="border-l-2 border-blueprint bg-canvas px-2.5 py-2 text-[12.5px] leading-snug text-ink-2">
        <p className="flex items-center gap-1.5 font-medium text-ink">
          <Compass aria-hidden size={13} strokeWidth={1.75} className="text-blueprint" />
          {bi("Anti-bias underserved finder", "Pencari zona layanan kosong")}
        </p>
        <p className="mt-0.5">
          {bi("Finds populated residential neighborhoods with ", "Menemukan permukiman padat dengan ")}
          <strong className="text-ink">{bi("0 mapped essential providers", "0 penyedia layanan tercatat")}</strong>{" "}
          {bi(
            "in their catchment — surfacing underserved areas beyond commercial hubs.",
            "di radius jangkauannya — mengungkap peluang di luar pusat komersial utama.",
          )}
        </p>
      </div>

      <div>
        <MonoLabel as="p">{bi("Essential service scope", "Cakupan layanan esensial")}</MonoLabel>
        <div role="group" aria-label={bi("Service desert category", "Kategori zona kosong")} className="mt-1.5 grid grid-cols-2 gap-1.5">
          <button
            type="button"
            aria-pressed={desertBusinessId === null}
            disabled={runStatus === "running"}
            onClick={() => void runServiceDeserts(null)}
            className={cx(
              "col-span-2 rounded-bp border px-2.5 py-1.5 text-left transition-colors duration-200 ease-bp",
              desertBusinessId === null
                ? "border-strong bg-ink text-surface"
                : "border-hairline bg-surface hover:border-strong",
            )}
          >
            <span className="block text-[12.5px] font-medium">{t("composer.allEssential")}</span>
            <span className={cx("block font-mono text-[10px]", desertBusinessId === null ? "text-surface/75" : "text-ink-3")}>
              {t("composer.allEssentialHint")}
            </span>
          </button>
          {essentials.map((b) => {
            const active = b.id === desertBusinessId;
            return (
              <button
                key={b.id}
                type="button"
                aria-pressed={active}
                disabled={runStatus === "running"}
                onClick={() => void runServiceDeserts(b.id)}
                className={cx(
                  "rounded-bp border px-2 py-1.5 text-left transition-colors duration-200 ease-bp",
                  active ? "border-strong bg-ink text-surface" : "border-hairline bg-surface hover:border-strong",
                )}
              >
                <span className="block text-[12.5px] font-medium leading-tight">{bizShort(b.id, b.short_name)}</span>
                <span className={cx("block font-mono text-[10px]", active ? "text-surface/70" : "text-ink-3")}>
                  {bi(`0 within ${b.catchment_radius_m} m`, `0 dalam ${b.catchment_radius_m} m`)}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <BudgetField />
      <HomeField />
      <ProfileDisclosure />
      <RunButton label={t("composer.desertBtn")} />
    </div>
  );
}

/* ---------------------------------------------------------------- M2 form */

function FindForm({ businessTypes }: { businessTypes: BusinessType[] }) {
  const findBusinessId = useWorkspaceStore((s) => s.findBusinessId);
  const findLocationsFor = useWorkspaceStore((s) => s.findLocationsFor);
  const runStatus = useWorkspaceStore((s) => s.runStatus);
  const { bi, bizShort } = useI18n();
  return (
    <div className="space-y-3">
      <p className="text-[13px] leading-snug text-ink-2">
        {bi(
          `Already know what you want to open? Pick from ${businessTypes.length} validated categories to see where demand is strong and room is still open.`,
          `Sudah tahu ingin buka apa? Pilih dari ${businessTypes.length} kategori tervalidasi untuk melihat area dengan permintaan kuat dan ruang buka lebar.`,
        )}
      </p>
      <div role="group" aria-label={bi("Business type", "Jenis usaha")} className="grid grid-cols-2 gap-1.5">
        {businessTypes.map((b) => {
          const active = b.id === findBusinessId;
          const styleHint =
            b.competition_pattern === "clustered"
              ? bi("thrives in hubs", "cocok di pusat ramai")
              : bi("less rivalry better", "sepi pesaing baik");
          return (
            <button
              key={b.id}
              type="button"
              aria-pressed={active}
              disabled={runStatus === "running"}
              onClick={() => void findLocationsFor(b.id)}
              className={cx(
                "rounded-bp border px-2 py-1.5 text-left transition-colors duration-200 ease-bp",
                active ? "border-strong bg-ink text-surface" : "border-hairline bg-surface hover:border-strong",
              )}
            >
              <span className="block text-[12.5px] font-medium leading-tight">{bizShort(b.id, b.short_name)}</span>
              <span className={cx("block font-mono text-[10px]", active ? "text-surface/70" : "text-ink-3")}>
                {bi("from", "mulai")} {formatIdr(b.capital_min_idr).replace("IDR ", "")} · {styleHint}
              </span>
            </button>
          );
        })}
      </div>
      <BudgetField />
      <ProfileDisclosure />
    </div>
  );
}

/* --------------------------------------------------------------- composer */

export function QueryComposer({
  city,
  businessTypes,
}: {
  city: CityProfile | null;
  businessTypes: BusinessType[];
}) {
  const mode = useWorkspaceStore((s) => s.mode);
  const runStatus = useWorkspaceStore((s) => s.runStatus);
  const lastRequest = useWorkspaceStore((s) => s.lastRequest);
  const homeLabel = useWorkspaceStore((s) => s.homeLabel);
  const { locale, bi } = useI18n();
  const [collapsed, setCollapsed] = useState(false);

  // After a recommend or service_desert run starts, fold the form away so results get the room.
  useEffect(() => {
    if ((mode === "recommend" || mode === "service_desert") && runStatus === "running") setCollapsed(true);
    if (runStatus === "idle" || runStatus === "error") setCollapsed(false);
  }, [mode, runStatus]);

  const title =
    mode === "recommend"
      ? bi("What should I open?", "Usaha apa yang cocok?")
      : mode === "inspect_point"
        ? bi("I have a spot here", "Cek titik lokasi saya")
        : mode === "service_desert"
          ? bi("Underserved service deserts", "Zona layanan kosong")
          : bi("Where should I open?", "Di mana lokasi terbaik?");

  if ((mode === "recommend" || mode === "service_desert") && collapsed && lastRequest) {
    const profile = profileSummary(lastRequest.profile, locale);
    return (
      <section aria-label={bi("Your search", "Pencarianmu")} className="border-b border-hairline px-3.5 py-3">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <MonoLabel as="p">{bi("Your search", "Pencarianmu")}</MonoLabel>
            <p className="mt-0.5 font-mono text-[12.5px] leading-snug text-ink">
              {formatIdr(lastRequest.budget_idr)}{" "}
              <span className="text-ink-3">({formatUsdApprox(lastRequest.budget_idr)})</span> ·{" "}
              {cityMeta(lastRequest.city).label}
              {lastRequest.home
                ? bi(
                    ` · ${homeLabel ?? "near home"}, within ${lastRequest.max_distance_km} km`,
                    ` · ${homeLabel ?? "dekat rumah"}, maks ${lastRequest.max_distance_km} km`,
                  )
                : ""}
            </p>
            {profile && <p className="mt-0.5 truncate text-[12px] text-ink-3">{profile}</p>}
          </div>
          <Button size="sm" variant="secondary" onClick={() => setCollapsed(false)}>
            <Pencil aria-hidden size={12} strokeWidth={1.5} />
            {bi("Edit", "Ubah")}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section aria-label={bi("Your search", "Pencarianmu")} className="border-b border-hairline px-3.5 py-3.5">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold tracking-tight">{title}</h2>
      </div>
      {mode === "recommend" && <RecommendForm city={city} />}
      {mode === "inspect_point" && <InspectForm />}
      {mode === "find_location" && <FindForm businessTypes={businessTypes} />}
      {mode === "service_desert" && <DesertForm businessTypes={businessTypes} />}
    </section>
  );
}
