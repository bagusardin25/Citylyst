import type { RankingBasis, RecommendationItem } from "@/types/citylyst";

/** Short plain-language label for the gap that orders the list under each basis. */
export const GAP_LABEL: Record<RankingBasis, string> = {
  mean: "est. room",
  median: "typical room",
  conservative: "safer room",
};

/** Mirrors `engine.ranked_gap`: the gap the backend used to order this item. */
export function rankedGap(item: RecommendationItem, basis: RankingBasis | undefined): number {
  const spread = item.scores.peer_spread;
  if (!basis || basis === "mean" || !spread) return item.scores.gap;
  return basis === "conservative" ? spread.gap_q25 : spread.gap_median;
}

/** The basis actually applied to an item: falls back to mean when the item has no spread. */
export function effectiveBasis(item: RecommendationItem, basis: RankingBasis | undefined): RankingBasis {
  return basis && item.scores.peer_spread ? basis : "mean";
}
