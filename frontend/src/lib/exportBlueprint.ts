import { IS_FIXTURE, api } from "@/lib/api/client";
import {
  EMPTY_FIELD_FINDINGS,
  computeCalibration,
  hasFieldChanges,
  saveBlueprintSnapshot,
  spotStorageKey,
} from "@/lib/calibration";
import { cityMeta, currentCity } from "@/lib/city";
import { useWorkspaceStore } from "@/stores/useWorkspaceStore";
import type { BlueprintSnapshot, RankingBasis, RecommendationItem, SpotFieldContext } from "@/types/citylyst";

/**
 * Packages everything known about a spot (scores, customized break-even sliders,
 * field-survey checklist & calibration, and verified advisor takeaways) into a
 * self-contained snapshot and returns the `/blueprint?id=...` URL.
 */
export async function prepareBlueprintUrl(
  item: RecommendationItem,
  opts?: { city?: string; rankingBasis?: RankingBasis },
): Promise<string> {
  const store = useWorkspaceStore.getState();
  const city = opts?.city ?? currentCity();
  const spotKey = spotStorageKey(city, item.id);
  const overrides = store.breakEvenOverrides[spotKey];
  const capitalAllocation = store.capitalAllocations[spotKey];
  const findings = store.fieldFindings[spotKey];
  const basis = opts?.rankingBasis ?? store.result?.ranking?.basis;

  let fieldContext: SpotFieldContext | null = store.fieldContexts[spotKey] ?? null;
  if (!fieldContext && city === currentCity()) {
    try {
      fieldContext = await api.fieldContext({
        h3_index: item.h3_index,
        business_id: item.business_id,
        budget_idr: store.budgetIdr,
        profile: store.profile,
        home: store.home ?? undefined,
      });
      if (fieldContext) store.setFieldContext(spotKey, fieldContext);
    } catch {
      fieldContext = null;
    }
  }

  const calibration =
    store.calibrationResults[spotKey] ??
    (hasFieldChanges(findings)
      ? computeCalibration(item, findings ?? EMPTY_FIELD_FINDINGS, overrides, basis, store.locale)
      : null);

  // Pair user questions with verified assistant replies from the active discussion thread.
  const takeaways: BlueprintSnapshot["discussionTakeaways"] = [];
  const msgs = store.discussionMessages;
  for (let i = 0; i < msgs.length; i++) {
    const m = msgs[i];
    if (m.role === "assistant" && (!m.spotKey || m.spotKey === spotKey)) {
      const prev =
        i > 0 && msgs[i - 1].role === "user"
          ? msgs[i - 1].text
          : store.locale === "id"
            ? "Catatan penasihat"
            : "Advisor note";
      takeaways.push({ question: prev, answer: m.text, origin: m.origin });
    }
  }

  const id = `${city}-${item.business_id}-${Date.now().toString(36)}`;
  const snapshot: BlueprintSnapshot = {
    id,
    createdAt: new Date().toISOString(),
    city,
    cityLabel: cityMeta(city).label,
    isFixture: IS_FIXTURE,
    item,
    rankingBasis: basis,
    breakEvenOverrides: overrides,
    capitalAllocation,
    fieldContext,
    fieldFindings: findings ?? null,
    calibration,
    discussionTakeaways: takeaways.slice(-4),
  };

  saveBlueprintSnapshot(snapshot);
  return `/blueprint?id=${encodeURIComponent(id)}`;
}
