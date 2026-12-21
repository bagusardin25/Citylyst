import { create } from "zustand";
import type { Basemap } from "@/components/map/BlueprintMap";
import { ApiError, DATA_MODE, api } from "@/lib/api/client";
import { EMPTY_FIELD_FINDINGS, spotStorageKey } from "@/lib/calibration";
import { setFormatLocale } from "@/lib/format";
import { cityMeta, currentCity } from "@/lib/city";
import { loadSavedLocale, localizeBusinessName, mrAQueryForLocale, saveLocale } from "@/lib/i18n";
import { actionSpecificity, cellCenter } from "@/lib/mapFocus";
import { expandFieldFindings, type ShareSpotPayload } from "@/lib/shareSpot";
import { playSfx, setSfxEnabled } from "@/lib/sound/sfx";
import type {
  AgentDiscussRequest,
  AgentRunRequest,
  AgentRunResult,
  AgentStepEvent,
  AppMode,
  Asset,
  BreakEvenOverrides,
  CalibrationResult,
  CapitalAllocationOverrides,
  DiscussionMessage,
  FieldFindings,
  IntentResult,
  LngLat,
  Locale,
  MapAction,
  NearAnchorType,
  RecommendationItem,
  RiskTolerance,
  ShortlistEntry,
  SpotFieldContext,
  TimeAvailability,
  UserProfile,
} from "@/types/citylyst";

export interface CameraCommand {
  center: LngLat;
  zoom: number;
  /** Extra bearing applied on top of the current 2D/3D pose. */
  bearing?: number;
  /** Places to frame: the map works out centre and zoom from its own size (see fitView). */
  fit?: LngLat[];
  nonce: number;
}

export type RunStatus = "idle" | "running" | "done" | "error";
export type InspectorTab = "overview" | "finance" | "permits" | "verify";

export const MR_A_PRESET = {
  label: "Mr. A — IDR 50M",
  queryText: "I was just laid off and have Rp50M in severance. What business should I open in Surabaya?",
  budgetIdr: 50_000_000,
} as const;

/** The demo scenario's question, phrased for the city being viewed. */
export function mrAQueryText(): string {
  return MR_A_PRESET.queryText.replace("Surabaya", cityMeta().label);
}

interface WorkspaceState {
  locale: Locale;
  mode: AppMode;
  view3d: boolean;
  sfxEnabled: boolean;
  /** The coloured hexagon layer; turned off to read the street map underneath. */
  showCells: boolean;
  showCompetitors: boolean;
  showAnchors: boolean;
  showPeers: boolean;
  /** What is drawn under the data layers: the street atlas or aerial imagery. */
  basemap: Basemap;

  // Composer
  queryText: string;
  budgetIdr: number;
  home: LngLat | null;
  homeLabel: string | null;
  /** "dekat kampus": only spots near one of the city's main places of this kind; null for no such condition. */
  nearAnchorType: NearAnchorType | null;
  maxDistanceKm: number;
  pinMode: boolean;
  profile: UserProfile;
  findBusinessId: string | null;
  desertBusinessId: string | null;
  /** Recommend mode: types the prompt asked for ("kuliner") or ruled out ("bukan laundry"). */
  preferredBusinessIds: string[];
  excludedBusinessIds: string[];
  /** True ONLY when explicitly activated via the Mr. A preset; resets on any user input edit. */
  demoPreset: boolean;

  // Agent run
  runStatus: RunStatus;
  steps: AgentStepEvent[];
  runError: string | null;
  lastRequest: AgentRunRequest | null;
  result: AgentRunResult | null;
  /** The finished result is being fetched again in the newly chosen language. */
  relocalizing: boolean;
  /** Bumped when a run lands a result; a language rewrite of that result does not bump it. */
  resultNonce: number;
  notice: string | null;
  /** What the last sentence said, kept across the run so the results can state what was not understood. */
  lastIntent: IntentResult | null;
  /** Timeline row whose raw tool output is expanded. */
  openStepId: string | null;

  // Map + selection
  heatmapBusinessId: string | null;
  /** Bumped when a search brings a different hexagon layer to the map, so it sweeps in. */
  cellRevealNonce: number;
  selected: RecommendationItem | null;
  inspectorTab: InspectorTab;
  selecting: boolean;
  hoveredRecId: string | null;
  peerFlash: { origin: LngLat; cells: string[] } | null;
  inspectPoint: LngLat | null;
  camera: CameraCommand | null;
  compare: [RecommendationItem, RecommendationItem] | null;

  // Per-spot persistence: break-even sliders, capital allocation, field verification, shortlist
  breakEvenOverrides: Record<string, BreakEvenOverrides>;
  capitalAllocations: Record<string, CapitalAllocationOverrides>;
  fieldContexts: Record<string, SpotFieldContext>;
  fieldFindings: Record<string, FieldFindings>;
  calibrationResults: Record<string, CalibrationResult>;
  shortlist: ShortlistEntry[];
  shortlistOpen: boolean;
  cityBenchmarkOpen: boolean;

  // Grounded multi-turn discussion
  discussionOpen: boolean;
  /** Desktop: the docked chat column at its wide width. */
  chatWide: boolean;
  discussionStatus: "idle" | "streaming" | "error";
  discussionError: string | null;
  discussionMessages: DiscussionMessage[];
  discussionLiveSteps: AgentStepEvent[];
  discussionSuggestions: string[];

  setLocale: (locale: Locale) => void;
  setMode: (mode: AppMode) => void;
  toggle3d: () => void;
  toggleSfx: () => void;
  setLayer: (layer: "showCells" | "showCompetitors" | "showAnchors" | "showPeers", value: boolean) => void;
  setBasemap: (basemap: Basemap) => void;

  setQueryText: (text: string) => void;
  setBudget: (idr: number) => void;
  setHome: (home: LngLat | null, label?: string | null) => void;
  setMaxDistance: (km: number) => void;
  setPinMode: (on: boolean) => void;
  toggleSkill: (skill: string) => void;
  setTime: (time: TimeAvailability | null) => void;
  setRisk: (risk: RiskTolerance | null) => void;
  toggleAsset: (asset: Asset) => void;
  setPaybackMonths: (months: number | null) => void;
  setIncomeTarget: (idr: number | null) => void;
  applyMrAPreset: () => void;

  run: (overrides?: Partial<AgentRunRequest>) => Promise<void>;
  retry: () => Promise<void>;
  cancelRun: () => void;
  inspectAt: (point: LngLat) => Promise<void>;
  findLocationsFor: (businessId: string) => Promise<void>;
  setDesertBusinessId: (businessId: string | null) => void;
  /** Fill the composer from a parsed free-text prompt; returns false when it named no budget. */
  applyIntent: (intent: IntentResult, opts?: { switchMode?: boolean }) => boolean;
  setNearAnchorType: (kind: NearAnchorType | null) => void;
  clearBusinessPreference: () => void;
  runServiceDeserts: (businessId?: string | null) => Promise<void>;
  setCityBenchmarkOpen: (open: boolean) => void;

  selectRecommendation: (item: RecommendationItem | null, tab?: InspectorTab) => void;
  setInspectorTab: (tab: InspectorTab) => void;
  selectCell: (h3Index: string, businessOverride?: string) => Promise<void>;
  setHoveredRec: (id: string | null) => void;
  flyTo: (center: LngLat, zoom: number, bearing?: number) => void;
  /** Fly to where every one of these places is in view. */
  frameResults: (points: LngLat[]) => void;
  resetCamera: () => void;
  openCompare: (a: RecommendationItem, b: RecommendationItem) => void;
  closeCompare: () => void;
  setNotice: (notice: string | null) => void;
  toggleStep: (stepId: string) => void;
  /** Open a step's raw output and scroll it into view (used by synthesis citations). */
  focusStep: (stepId: string) => void;

  // Calibration, break-even overrides & shortlist actions
  hydrateLocalWorkspace: () => void;
  setBreakEvenOverride: (spotKey: string, patch: Partial<BreakEvenOverrides>) => void;
  resetBreakEvenOverrides: (spotKey: string) => void;
  setCapitalAllocation: (spotKey: string, patch: Partial<CapitalAllocationOverrides>) => void;
  resetCapitalAllocation: (spotKey: string) => void;
  openSharedSpot: (payload: ShareSpotPayload) => Promise<void>;
  setFieldContext: (spotKey: string, ctx: SpotFieldContext) => void;
  updateFieldFindings: (spotKey: string, patch: Partial<FieldFindings>) => void;
  resetFieldFindings: (spotKey: string) => void;
  setCalibrationResult: (spotKey: string, result: CalibrationResult | null) => void;
  toggleShortlist: (item: RecommendationItem) => void;
  removeShortlist: (spotKey: string) => void;
  setShortlistOpen: (open: boolean) => void;

  // Discussion actions
  setDiscussionOpen: (open: boolean) => void;
  setChatWide: (wide: boolean) => void;
  sendDiscussion: (message: string) => Promise<void>;
  clearDiscussion: () => void;
  applyStepMapAction: (action: MapAction | undefined) => void;
}

let controller: AbortController | null = null;
let discussController: AbortController | null = null;
let cameraNonce = 0;

const PERSIST_KEY = "citylyst.workspace.v1";

interface PersistedWorkspace {
  breakEvenOverrides: Record<string, BreakEvenOverrides>;
  capitalAllocations: Record<string, CapitalAllocationOverrides>;
  fieldFindings: Record<string, FieldFindings>;
  shortlist: ShortlistEntry[];
}

function loadPersisted(): PersistedWorkspace {
  if (typeof window === "undefined") {
    return { breakEvenOverrides: {}, capitalAllocations: {}, fieldFindings: {}, shortlist: [] };
  }
  try {
    const raw = window.localStorage.getItem(PERSIST_KEY);
    if (!raw) return { breakEvenOverrides: {}, capitalAllocations: {}, fieldFindings: {}, shortlist: [] };
    const parsed = JSON.parse(raw) as Partial<PersistedWorkspace>;
    return {
      breakEvenOverrides: parsed.breakEvenOverrides ?? {},
      capitalAllocations: parsed.capitalAllocations ?? {},
      fieldFindings: parsed.fieldFindings ?? {},
      shortlist: Array.isArray(parsed.shortlist) ? parsed.shortlist : [],
    };
  } catch {
    return { breakEvenOverrides: {}, capitalAllocations: {}, fieldFindings: {}, shortlist: [] };
  }
}

function savePersisted(data: PersistedWorkspace): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PERSIST_KEY, JSON.stringify(data));
  } catch {
    // Ignore quota/private-mode storage failures.
  }
}

const emptyProfile: UserProfile = {
  skills: [],
  time: null,
  risk: null,
  assets: [],
  payback_months: null,
  income_target_idr: null,
};

export const useWorkspaceStore = create<WorkspaceState>()((set, get) => {
  /**
   * Move the map for one tool step. In a discussion a city-wide fly-to (the city profile step) would pull
   * the camera away from the spot being discussed, so only actions that point somewhere specific move it.
   */
  function applyMapAction(action: MapAction | undefined, context: "run" | "discuss" | "user" = "run"): void {
    if (!action) return;
    if (context === "discuss" && actionSpecificity(action, cityMeta().zoom) <= 0) return;
    if (action.type === "fly_to" && action.target) {
      if (action.business_id && action.business_id !== get().heatmapBusinessId) {
        set((state) => ({
          heatmapBusinessId: action.business_id,
          cellRevealNonce: state.cellRevealNonce + 1,
        }));
      }
      get().flyTo(action.target, action.zoom ?? cityMeta().zoom);
    } else if (action.type === "highlight_cells") {
      // Re-running a search for the layer already on the map leaves it alone: nothing new arrives.
      if (action.business_id && action.business_id !== get().heatmapBusinessId) {
        set((state) => ({
          heatmapBusinessId: action.business_id,
          cellRevealNonce: state.cellRevealNonce + 1,
        }));
      }
      // Frame the highlighted cells themselves (their H3 centres), not the city centre.
      const cells = action.h3_cells ?? [];
      if (context !== "run" && cells.length > 0) {
        const points = cells.slice(0, 12).map(cellCenter);
        if (points.length === 1) get().flyTo(points[0], 14.4);
        else get().frameResults(points);
      }
    } else if (action.type === "show_peers" && action.target && action.h3_cells) {
      set({ peerFlash: { origin: action.target, cells: action.h3_cells } });
    }
  }

  function persistCurrent(): void {
    const s = get();
    savePersisted({
      breakEvenOverrides: s.breakEvenOverrides,
      capitalAllocations: s.capitalAllocations,
      fieldFindings: s.fieldFindings,
      shortlist: s.shortlist,
    });
  }

  async function execute(request: AgentRunRequest): Promise<void> {
    controller?.abort();
    discussController?.abort();
    const local = new AbortController();
    controller = local;
    set({
      runStatus: "running",
      steps: [],
      runError: null,
      lastRequest: request,
      result: null,
      relocalizing: false,
      selected: null,
      inspectorTab: "overview",
      peerFlash: null,
      notice: null,
      compare: null,
      pinMode: false,
      openStepId: null,
      discussionOpen: false,
      discussionStatus: "idle",
      discussionError: null,
      discussionMessages: [],
      discussionLiveSteps: [],
      discussionSuggestions: [],
    });

    try {
      await api.streamAgentRun(
        request,
        (event) => {
          if (local.signal.aborted) return;
          if (event.type === "step") {
            const step = event.data;
            set((state) => {
              const existing = state.steps.findIndex((s) => s.step_id === step.step_id);
              const steps = [...state.steps];
              if (existing === -1) steps.push(step);
              else steps[existing] = step;
              return { steps };
            });
            if (step.status === "done") {
              playSfx("step");
              applyMapAction(step.map_action);
            }
          } else if (event.type === "result") {
            const result = event.data;
            set((state) => ({
              result,
              runStatus: "done",
              resultNonce: state.resultNonce + 1,
              peerFlash: null,
              heatmapBusinessId: result.heatmap_business_id ?? state.heatmapBusinessId,
            }));
            // Frame the leads so their markers can be told apart: left at the opening zoom, leads in
            // one town of a large regency (Lumajang) pile up. A checked spot already has the camera on it.
            if (request.mode !== "inspect_point") get().frameResults(result.recommendations.map((r) => r.centroid));
            playSfx("ready");
          } else {
            set({ runStatus: "error", runError: event.data.message });
          }
        },
        local.signal,
      );
      // A stream that ends without a result or an error is still a failure.
      if (!local.signal.aborted && get().runStatus === "running") {
        set({
          runStatus: "error",
          runError:
            get().locale === "id"
              ? "Agen berhenti sebelum mengembalikan hasil."
              : "The agent stopped before returning a result.",
        });
      }
    } catch (error) {
      if (local.signal.aborted || (error instanceof DOMException && error.name === "AbortError")) return;
      set({
        runStatus: "error",
        runError:
          error instanceof ApiError
            ? error.message
            : get().locale === "id"
              ? "Terjadi kendala saat menjalankan analisis. Peta dan pengaturanmu tidak berubah."
              : "Something went wrong while running the analysis. Your map and inputs are untouched.",
      });
    }
  }

  /**
   * After a language switch, fetch the finished run again in the new language and swap in the texts the
   * backend writes in it (the summary and the step notes) without clearing the screen: the cards, the open
   * spot and the chat stay as they are. The Mr A preset question is swapped for its translation, because
   * the backend writes the summary in the language of the question.
   */
  async function relocalize(locale: Locale): Promise<void> {
    const state = get();
    const last = state.lastRequest;
    if (!last || state.runStatus !== "done" || !state.result || last.locale === locale) return;
    const city = cityMeta().label;
    const otherLocale: Locale = locale === "id" ? "en" : "id";
    const presetQuestion = last.query_text === mrAQueryForLocale(city, otherLocale);
    const request: AgentRunRequest = {
      ...last,
      locale,
      ...(presetQuestion ? { query_text: mrAQueryForLocale(city, locale) } : {}),
    };
    if (presetQuestion && state.queryText.trim() === last.query_text) set({ queryText: request.query_text ?? "" });

    controller?.abort();
    const local = new AbortController();
    controller = local;
    set({ relocalizing: true, lastRequest: request });
    const steps: AgentStepEvent[] = [];
    try {
      await api.streamAgentRun(
        request,
        (event) => {
          if (local.signal.aborted) return;
          if (event.type === "step") {
            const i = steps.findIndex((s) => s.step_id === event.data.step_id);
            if (i === -1) steps.push(event.data);
            else steps[i] = event.data;
          } else if (event.type === "result") {
            // Cards, scores and the open spot carry no language of their own (the app localizes them), so
            // only the texts written in the run's language are swapped.
            const current = get().result;
            if (!current) return;
            set({
              result: { ...current, synthesis: event.data.synthesis, empty: event.data.empty ?? current.empty },
              steps: steps.length ? steps : get().steps,
            });
          }
        },
        local.signal,
      );
    } catch {
      // The texts stay in the old language; the result itself is unchanged.
    } finally {
      if (controller === local) set({ relocalizing: false });
    }
  }

  return {
    locale: "en",
    mode: "recommend",
    view3d: false,
    sfxEnabled: false,
    showCells: true,
    showCompetitors: true,
    showAnchors: true,
    showPeers: false,
    basemap: "map",

    queryText: "",
    budgetIdr: 50_000_000,
    home: null,
    homeLabel: null,
    nearAnchorType: null,
    maxDistanceKm: 3,
    pinMode: false,
    profile: emptyProfile,
    findBusinessId: null,
    preferredBusinessIds: [],
    excludedBusinessIds: [],
    desertBusinessId: null,
    demoPreset: false,

    runStatus: "idle",
    steps: [],
    runError: null,
    lastRequest: null,
    result: null,
    relocalizing: false,
    resultNonce: 0,
    notice: null,
    lastIntent: null,
    openStepId: null,

    heatmapBusinessId: null,
    cellRevealNonce: 0,
    selected: null,
    inspectorTab: "overview",
    selecting: false,
    hoveredRecId: null,
    peerFlash: null,
    inspectPoint: null,
    camera: null,
    compare: null,

    breakEvenOverrides: {},
    capitalAllocations: {},
    fieldContexts: {},
    fieldFindings: {},
    calibrationResults: {},
    shortlist: [],
    shortlistOpen: false,
    cityBenchmarkOpen: false,

    discussionOpen: false,
    chatWide: false,
    discussionStatus: "idle",
    discussionError: null,
    discussionMessages: [],
    discussionLiveSteps: [],
    discussionSuggestions: [],

    setLocale: (locale) => {
      if (locale === get().locale) return;
      saveLocale(locale);
      playSfx("tick");
      set({ locale });
      void relocalize(locale);
    },
    setMode: (mode) => {
      if (mode === get().mode) return;
      controller?.abort();
      discussController?.abort();
      playSfx("tick");
      set({
        mode,
        demoPreset: false,
        pinMode: false,
        runStatus: "idle",
        steps: [],
        runError: null,
        result: null,
        selected: null,
        inspectorTab: "overview",
        peerFlash: null,
        notice: null,
        lastIntent: null,
        compare: null,
        inspectPoint: null,
        showPeers: false,
        discussionOpen: false,
        discussionStatus: "idle",
        discussionError: null,
        discussionMessages: [],
        discussionLiveSteps: [],
        discussionSuggestions: [],
        // The map shows what the new form is about: the business already picked for Find a spot,
        // otherwise nothing until a run brings its own layer. A layer left from the last mode
        // ("Barbershop · room to open" over an empty Recommend form) reads as part of the new one.
        heatmapBusinessId:
          mode === "find_location"
            ? get().findBusinessId
            : mode === "service_desert"
              ? get().desertBusinessId
              : null,
      });
    },
    toggle3d: () => {
      playSfx("tick");
      set((state) => ({ view3d: !state.view3d }));
    },
    toggleSfx: () => {
      const next = !get().sfxEnabled;
      setSfxEnabled(next);
      set({ sfxEnabled: next });
      playSfx("tick");
    },
    setLayer: (layer, value) => set({ [layer]: value } as Pick<WorkspaceState, typeof layer>),
    setBasemap: (basemap) => {
      if (basemap === get().basemap) return;
      playSfx("tick");
      set({ basemap });
    },

    setQueryText: (queryText) => set({ queryText, demoPreset: false }),
    setBudget: (budgetIdr) =>
      set((state) => ({
        budgetIdr,
        demoPreset: false,
        // A budget set by hand answers "no budget was mentioned".
        lastIntent: state.lastIntent && { ...state.lastIntent, budget_idr: budgetIdr },
      })),
    setHome: (home, label = null) => set({ home, homeLabel: home ? label : null, pinMode: false, demoPreset: false }),
    setMaxDistance: (maxDistanceKm) => set({ maxDistanceKm, demoPreset: false }),
    setPinMode: (pinMode) => set({ pinMode }),
    toggleSkill: (skill) =>
      set((state) => {
        const has = state.profile.skills.includes(skill);
        return {
          demoPreset: false,
          profile: {
            ...state.profile,
            skills: has ? state.profile.skills.filter((s) => s !== skill) : [...state.profile.skills, skill],
          },
        };
      }),
    setTime: (time) => set((state) => ({ demoPreset: false, profile: { ...state.profile, time } })),
    setRisk: (risk) => set((state) => ({ demoPreset: false, profile: { ...state.profile, risk } })),
    toggleAsset: (asset) =>
      set((state) => {
        const assets = state.profile.assets ?? [];
        return {
          demoPreset: false,
          profile: {
            ...state.profile,
            assets: assets.includes(asset) ? assets.filter((a) => a !== asset) : [...assets, asset],
          },
        };
      }),
    setPaybackMonths: (payback_months) =>
      set((state) => ({ demoPreset: false, profile: { ...state.profile, payback_months } })),
    setIncomeTarget: (income_target_idr) =>
      set((state) => ({ demoPreset: false, profile: { ...state.profile, income_target_idr } })),
    applyMrAPreset: () =>
      set({
        mode: "recommend",
        lastIntent: null,
        queryText: mrAQueryForLocale(cityMeta().label, get().locale),
        budgetIdr: MR_A_PRESET.budgetIdr,
        home: null,
        homeLabel: null,
        nearAnchorType: null,
        profile: emptyProfile,
        demoPreset: true,
      }),

    run: async (overrides) => {
      const state = get();
      const overridesChangeQuery = Boolean(
        overrides &&
          (overrides.budget_idr !== undefined ||
            overrides.query_text !== undefined ||
            overrides.business_id !== undefined ||
            overrides.point !== undefined ||
            overrides.home !== undefined ||
            (overrides.mode !== undefined && overrides.mode !== "recommend")),
      );
      const isDemoPreset =
        overrides?.demo_preset !== undefined ? overrides.demo_preset : overridesChangeQuery ? false : state.demoPreset;
      if (overridesChangeQuery && overrides?.demo_preset === undefined && state.demoPreset) {
        set({ demoPreset: false });
      }
      const request: AgentRunRequest = {
        mode: state.mode,
        city: currentCity(),
        query_text: state.queryText.trim() || undefined,
        budget_idr: state.budgetIdr,
        // Inspect mode carries the pin too: with own premises, the home cell assumes no rent.
        home: state.mode !== "find_location" && state.home ? state.home : undefined,
        max_distance_km:
          (state.mode === "recommend" || state.mode === "service_desert") && state.home
            ? state.maxDistanceKm
            : undefined,
        // Always sent (null for none), so a condition removed here is not read back from the sentence.
        near_anchor_type:
          state.mode === "recommend" || state.mode === "find_location" ? state.nearAnchorType : null,
        business_id:
          state.mode === "find_location"
            ? (state.findBusinessId ?? undefined)
            : state.mode === "service_desert"
              ? (state.desertBusinessId ?? undefined)
              : undefined,
        preferred_business_ids:
          state.mode === "recommend" && state.preferredBusinessIds.length ? state.preferredBusinessIds : undefined,
        excluded_business_ids:
          state.mode === "recommend" && state.excludedBusinessIds.length ? state.excludedBusinessIds : undefined,
        point: state.mode === "inspect_point" ? (state.inspectPoint ?? undefined) : undefined,
        profile: state.profile,
        locale: state.locale,
        data_mode: DATA_MODE,
        demo_preset: isDemoPreset,
        ...overrides,
      };
      await execute(request);
    },
    retry: async () => {
      const last = get().lastRequest;
      if (last) await execute(last);
    },
    cancelRun: () => {
      controller?.abort();
      if (get().runStatus === "running") set({ runStatus: "idle", steps: [] });
    },
    inspectAt: async (point) => {
      playSfx("tick");
      set({ inspectPoint: point, demoPreset: false });
      await get().run({ mode: "inspect_point", point, demo_preset: false });
    },
    findLocationsFor: async (businessId) => {
      playSfx("tick");
      set({ findBusinessId: businessId, heatmapBusinessId: businessId, demoPreset: false });
      await get().run({ mode: "find_location", business_id: businessId, demo_preset: false });
    },
    setDesertBusinessId: (desertBusinessId) => set({ desertBusinessId, demoPreset: false }),
    applyIntent: (intent, opts) => {
      const state = get();
      const label = intent.area
        ? state.locale === "id"
          ? `dekat ${intent.area.name}`
          : `near ${intent.area.name}`
        : null;
      const hints = intent.profile ?? {};
      const profile: UserProfile = {
        ...state.profile,
        skills: [...new Set([...state.profile.skills, ...(hints.skills ?? [])])],
        time: hints.time ?? state.profile.time,
        risk: hints.risk ?? state.profile.risk,
        assets: [...new Set([...(state.profile.assets ?? []), ...(hints.assets ?? [])])],
        payback_months: hints.payback_months ?? state.profile.payback_months,
        income_target_idr: hints.income_target_idr ?? state.profile.income_target_idr,
      };
      // "Where is the best spot for a laundry?" opens find-a-spot, except while typing in the composer.
      const findOne =
        (opts?.switchMode ?? true) && intent.mode_hint === "find_location" && intent.business_ids.length === 1;
      set({
        demoPreset: false,
        // The form shows its own budget field, so a note typed there never lacks one.
        lastIntent:
          opts?.switchMode === false ? { ...intent, budget_idr: intent.budget_idr ?? state.budgetIdr } : intent,
        budgetIdr: intent.budget_idr ?? state.budgetIdr,
        ...(intent.area ? { home: intent.area.position, homeLabel: label, pinMode: false } : {}),
        ...(intent.max_distance_km ? { maxDistanceKm: Math.min(10, Math.max(1, intent.max_distance_km)) } : {}),
        nearAnchorType: intent.near_anchor_type ?? null,
        profile,
        preferredBusinessIds: findOne ? [] : intent.business_ids,
        excludedBusinessIds: intent.excluded_business_ids,
        ...(findOne ? { mode: "find_location" as AppMode, findBusinessId: intent.business_ids[0] } : {}),
      });
      return Boolean(intent.budget_idr);
    },
    clearBusinessPreference: () => set({ preferredBusinessIds: [], excludedBusinessIds: [], lastIntent: null }),
    setNearAnchorType: (nearAnchorType) => set({ nearAnchorType, demoPreset: false }),
    runServiceDeserts: async (businessId) => {
      playSfx("tick");
      const nextBiz = businessId === undefined ? get().desertBusinessId : businessId;
      set({ desertBusinessId: nextBiz, heatmapBusinessId: nextBiz, demoPreset: false });
      await get().run({ mode: "service_desert", business_id: nextBiz ?? undefined, demo_preset: false });
    },
    setCityBenchmarkOpen: (cityBenchmarkOpen) => set({ cityBenchmarkOpen }),

    selectRecommendation: (item, tab = "overview") => {
      if (!item) {
        set({ selected: null, inspectorTab: "overview", showPeers: false });
        return;
      }
      playSfx("tick");
      set({
        selected: item,
        inspectorTab: tab,
        heatmapBusinessId: item.business_id,
        showPeers: false,
        peerFlash: null,
        // Picking a spot shows its details; the chat stays one tab away in the same column.
        discussionOpen: false,
      });
      get().flyTo(item.centroid, 14.4, 15);
    },
    setInspectorTab: (inspectorTab) => set({ inspectorTab }),
    selectCell: async (h3Index, businessOverride) => {
      const state = get();
      const businessId = businessOverride ?? state.heatmapBusinessId;
      if (!businessId) return;
      if (businessOverride) set({ heatmapBusinessId: businessOverride });
      const ranked = state.result?.recommendations.find(
        (r) => r.h3_index === h3Index && r.business_id === businessId,
      );
      if (ranked) {
        state.selectRecommendation(ranked);
        return;
      }
      set({ selecting: true });
      try {
        const item = await api.dossier({
          h3_index: h3Index,
          business_id: businessId,
          budget_idr: state.budgetIdr,
          profile: state.profile,
          home: state.home ?? undefined,
        });
        if (item) {
          playSfx("tick");
          set({ selected: item, inspectorTab: "overview", showPeers: false, peerFlash: null });
          // Jumping to a cell from a list (not from a map click) needs the camera to follow.
          if (businessOverride) get().flyTo(item.centroid, 14.4, 15);
        }
      } catch {
        set({
          notice:
            get().locale === "id"
              ? "Gagal memuat rincian lingkungan tersebut. Coba lagi."
              : "Could not load that neighborhood. Try again.",
        });
      } finally {
        set({ selecting: false });
      }
    },
    setHoveredRec: (hoveredRecId) => set({ hoveredRecId }),
    flyTo: (center, zoom, bearing) => set({ camera: { center, zoom, bearing, nonce: ++cameraNonce } }),
    frameResults: (points) => {
      if (points.length > 0) set({ camera: { center: points[0], zoom: cityMeta().zoom, fit: points, nonce: ++cameraNonce } });
    },
    resetCamera: () => get().flyTo(cityMeta().center, cityMeta().zoom),
    openCompare: (a, b) => set({ compare: [a, b] }),
    closeCompare: () => set({ compare: null }),
    setNotice: (notice) => set({ notice }),
    toggleStep: (stepId) => set((state) => ({ openStepId: state.openStepId === stepId ? null : stepId })),
    focusStep: (stepId) => {
      set({ openStepId: stepId });
      if (typeof document !== "undefined") {
        requestAnimationFrame(() =>
          document.getElementById(`step-${stepId}`)?.scrollIntoView({ block: "nearest", behavior: "smooth" }),
        );
      }
    },

    hydrateLocalWorkspace: () => {
      const persisted = loadPersisted();
      const savedLocale = loadSavedLocale();
      if (typeof document !== "undefined") document.documentElement.lang = savedLocale;
      set({
        locale: savedLocale,
        breakEvenOverrides: persisted.breakEvenOverrides,
        capitalAllocations: persisted.capitalAllocations,
        fieldFindings: persisted.fieldFindings,
        shortlist: persisted.shortlist,
      });
    },

    setBreakEvenOverride: (spotKey, patch) => {
      set((state) => {
        const next = { ...(state.breakEvenOverrides[spotKey] ?? {}), ...patch };
        return {
          breakEvenOverrides: { ...state.breakEvenOverrides, [spotKey]: next },
        };
      });
      persistCurrent();
    },

    resetBreakEvenOverrides: (spotKey) => {
      set((state) => {
        const next = { ...state.breakEvenOverrides };
        delete next[spotKey];
        return { breakEvenOverrides: next };
      });
      persistCurrent();
    },

    setCapitalAllocation: (spotKey, patch) => {
      set((state) => ({
        capitalAllocations: {
          ...state.capitalAllocations,
          [spotKey]: { ...(state.capitalAllocations[spotKey] ?? {}), ...patch },
        },
      }));
      persistCurrent();
    },

    resetCapitalAllocation: (spotKey) => {
      set((state) => {
        const next = { ...state.capitalAllocations };
        delete next[spotKey];
        return { capitalAllocations: next };
      });
      persistCurrent();
    },

    openSharedSpot: async (payload) => {
      const city = currentCity();
      set({ budgetIdr: payload.cap, heatmapBusinessId: payload.b, selecting: true });
      try {
        const item = await api.dossier({
          h3_index: payload.h,
          business_id: payload.b,
          budget_idr: payload.cap,
          profile: get().profile,
        });
        if (!item) {
          set({
            notice:
              get().locale === "id"
                ? "Lokasi yang dibagikan tidak ditemukan di kota ini."
                : "That shared spot could not be found in this city.",
          });
          return;
        }
        const spotKey = spotStorageKey(city, item.id);
        const expandedField = expandFieldFindings(payload.ff);
        const loc = get().locale;
        const bizLabel = localizeBusinessName(item.business_id, item.business_name, loc);
        set((state) => ({
          selected: item,
          inspectorTab: expandedField ? "verify" : "overview",
          heatmapBusinessId: item.business_id,
          breakEvenOverrides: payload.ov
            ? { ...state.breakEvenOverrides, [spotKey]: payload.ov }
            : state.breakEvenOverrides,
          capitalAllocations: payload.alloc
            ? { ...state.capitalAllocations, [spotKey]: payload.alloc }
            : state.capitalAllocations,
          fieldFindings: expandedField
            ? { ...state.fieldFindings, [spotKey]: expandedField }
            : state.fieldFindings,
          notice:
            loc === "id"
              ? `Membuka analisis bersama untuk ${bizLabel} di ${item.area_name}${expandedField ? " (termasuk catatan survei pengirim)" : ""}.`
              : `Opened shared analysis for ${bizLabel} in ${item.area_name}${expandedField ? " (includes sender's field verification)" : ""}.`,
        }));
        persistCurrent();
        get().flyTo(item.centroid, 14.4, 15);
      } catch {
        set({
          notice:
            get().locale === "id"
              ? "Gagal memuat tautan lokasi bersama. Coba lagi."
              : "Could not load the shared spot link. Try again.",
        });
      } finally {
        set({ selecting: false });
      }
    },

    setFieldContext: (spotKey, ctx) =>
      set((state) => ({ fieldContexts: { ...state.fieldContexts, [spotKey]: ctx } })),

    updateFieldFindings: (spotKey, patch) => {
      set((state) => {
        const current = state.fieldFindings[spotKey] ?? EMPTY_FIELD_FINDINGS;
        const updated: FieldFindings = { ...current, ...patch };
        const nextOverrides = { ...state.breakEvenOverrides };
        if (patch.actual_monthly_rent_idr !== undefined) {
          const ov = { ...(nextOverrides[spotKey] ?? {}) };
          if (patch.actual_monthly_rent_idr === null) delete ov.monthly_rent_idr;
          else ov.monthly_rent_idr = patch.actual_monthly_rent_idr;
          nextOverrides[spotKey] = ov;
        }
        const nextCals = { ...state.calibrationResults };
        delete nextCals[spotKey];
        return {
          fieldFindings: { ...state.fieldFindings, [spotKey]: updated },
          breakEvenOverrides: nextOverrides,
          calibrationResults: nextCals,
        };
      });
      persistCurrent();
    },

    resetFieldFindings: (spotKey) => {
      set((state) => {
        const next = { ...state.fieldFindings };
        delete next[spotKey];
        const nextCals = { ...state.calibrationResults };
        delete nextCals[spotKey];
        return { fieldFindings: next, calibrationResults: nextCals };
      });
      persistCurrent();
    },

    setCalibrationResult: (spotKey, result) =>
      set((state) => {
        const next = { ...state.calibrationResults };
        if (result) next[spotKey] = result;
        else delete next[spotKey];
        return { calibrationResults: next };
      }),

    toggleShortlist: (item) => {
      const city = currentCity();
      const key = spotStorageKey(city, item.id);
      const exists = get().shortlist.some((e) => e.spotKey === key);
      const loc = get().locale;
      const bizLabel = localizeBusinessName(item.business_id, item.business_name, loc);
      playSfx("tick");
      if (exists) {
        set((state) => ({
          shortlist: state.shortlist.filter((e) => e.spotKey !== key),
          notice:
            loc === "id"
              ? `${bizLabel} · ${item.area_name} dihapus dari daftar tersimpan.`
              : `Removed ${bizLabel} · ${item.area_name} from shortlist.`,
        }));
      } else {
        const entry: ShortlistEntry = {
          spotKey: key,
          city,
          cityLabel: cityMeta(city).label,
          savedAt: new Date().toISOString(),
          item,
          rankingBasis: get().result?.ranking?.basis,
        };
        set((state) => ({
          shortlist: [entry, ...state.shortlist].slice(0, 6),
          notice:
            loc === "id"
              ? `${bizLabel} · ${item.area_name} disimpan ke daftar tersimpan.`
              : `Saved ${bizLabel} · ${item.area_name} to shortlist.`,
        }));
      }
      persistCurrent();
    },

    removeShortlist: (spotKey) => {
      set((state) => ({ shortlist: state.shortlist.filter((e) => e.spotKey !== spotKey) }));
      persistCurrent();
    },

    setShortlistOpen: (shortlistOpen) => set({ shortlistOpen }),

    setDiscussionOpen: (discussionOpen) => set({ discussionOpen }),
    setChatWide: (chatWide) => set({ chatWide }),

    clearDiscussion: () => {
      discussController?.abort();
      set({
        discussionStatus: "idle",
        discussionError: null,
        discussionMessages: [],
        discussionLiveSteps: [],
        discussionSuggestions: [],
      });
    },

    applyStepMapAction: (action) => applyMapAction(action, "user"),

    sendDiscussion: async (rawMessage) => {
      const text = rawMessage.trim();
      if (!text) return;
      discussController?.abort();
      const local = new AbortController();
      discussController = local;

      const state = get();
      const city = currentCity();
      const selectedKey = state.selected ? spotStorageKey(city, state.selected.id) : undefined;
      const userMsg: DiscussionMessage = {
        id: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: "user",
        text,
        spotKey: selectedKey,
        createdAt: new Date().toISOString(),
      };

      const history = state.discussionMessages.slice(-10).map((m) => ({ role: m.role, content: m.text }));
      const req: AgentDiscussRequest = {
        city,
        message: text,
        mode: state.mode,
        budget_idr: state.budgetIdr,
        home: state.mode !== "find_location" && state.home ? state.home : undefined,
        max_distance_km: state.mode === "recommend" && state.home ? state.maxDistanceKm : undefined,
        business_id: state.mode === "find_location" ? (state.findBusinessId ?? undefined) : undefined,
        profile: state.profile,
        history,
        recommendations: (state.result?.recommendations ?? []).map((r) => ({
          rank: r.rank,
          id: r.id,
          business_id: r.business_id,
          business_name: r.business_name,
          area_name: r.area_name,
          h3_index: r.h3_index,
        })),
        selected: state.selected
          ? {
              business_id: state.selected.business_id,
              h3_index: state.selected.h3_index,
              area_name: state.selected.area_name,
              break_even_overrides: selectedKey ? state.breakEvenOverrides[selectedKey] : undefined,
              field_findings: selectedKey ? state.fieldFindings[selectedKey] : undefined,
            }
          : undefined,
        locale: state.locale,
        data_mode: DATA_MODE,
        demo_preset: state.demoPreset,
      };

      set((s) => ({
        discussionOpen: true,
        discussionStatus: "streaming",
        discussionError: null,
        discussionLiveSteps: [],
        discussionMessages: [...s.discussionMessages, userMsg],
      }));

      const turnSteps: AgentStepEvent[] = [];
      let receivedMessage = false;

      try {
        await api.streamDiscuss(
          req,
          (event) => {
            if (local.signal.aborted) return;
            if (event.type === "step") {
              const step = event.data;
              const idx = turnSteps.findIndex((x) => x.step_id === step.step_id);
              if (idx === -1) turnSteps.push(step);
              else turnSteps[idx] = step;
              set({ discussionLiveSteps: [...turnSteps] });
              if (step.status === "done") {
                playSfx("step");
                applyMapAction(step.map_action, "discuss");
              }
            } else if (event.type === "message") {
              receivedMessage = true;
              const payload = event.data;
              const assistantMsg: DiscussionMessage = {
                id: payload.turn_id,
                role: "assistant",
                text: payload.text,
                steps: [...turnSteps],
                citations: payload.citations,
                flagged_numbers: payload.flagged_numbers,
                origin: payload.origin,
                provider: payload.provider ?? null,
                model: payload.model ?? null,
                latency_ms: payload.latency_ms ?? null,
                spotKey: selectedKey,
                createdAt: new Date().toISOString(),
              };
              set((s) => ({
                discussionStatus: "idle",
                discussionLiveSteps: [],
                discussionSuggestions: payload.suggested_prompts,
                discussionMessages: [...s.discussionMessages, assistantMsg],
              }));
              playSfx("ready");
            } else {
              set({ discussionStatus: "error", discussionError: event.data.message, discussionLiveSteps: [] });
            }
          },
          local.signal,
        );
        if (!local.signal.aborted && !receivedMessage && get().discussionStatus === "streaming") {
          set({
            discussionStatus: "error",
            discussionError:
              get().locale === "id"
                ? "Penasihat AI berhenti sebelum menjawab. Silakan tanyakan lagi."
                : "The advisor stopped before answering. Try asking again.",
            discussionLiveSteps: [],
          });
        }
      } catch (error) {
        if (local.signal.aborted || (error instanceof DOMException && error.name === "AbortError")) return;
        set({
          discussionStatus: "error",
          discussionError:
            error instanceof ApiError
              ? error.message
              : get().locale === "id"
                ? "Tidak dapat menghubungi penasihat AI saat ini. Coba lagi."
                : "Could not reach the advisor right now. Try again.",
          discussionLiveSteps: [],
        });
      }
    },
  };
});

// Formatted numbers follow the interface language (lib/format.ts): IDR 50M / 47,295 in English,
// Rp50 juta / 47.295 in Indonesian. Registered before any component subscribes, so it runs first.
setFormatLocale(useWorkspaceStore.getState().locale);
useWorkspaceStore.subscribe((state, prev) => {
  if (state.locale !== prev.locale) setFormatLocale(state.locale);
});
