/**
 * Where a call-out opens, seen from the hexagon it points at. Kept free of React and
 * map imports: it is plain geometry, shared by the component that draws the call-out
 * and the map code that decides its corner.
 */

/* The call-out's box, measured from its hexagon. The card sits in the far corner of the
   box; the leader line crosses the rest. */
export const CALLOUT_W = 250;
export const CALLOUT_H = 92;
export const LEADER_W = 74;
export const LEADER_H = 62;
/** Height the card is given when choosing a corner; its real height follows its text. */
const CARD_H = 52;

export interface CalloutPlacement {
  side: "left" | "right";
  rise: "up" | "down";
}

export const DEFAULT_CALLOUT_PLACEMENT: CalloutPlacement = { side: "right", rise: "up" };

/** In order of preference: the default first, a move below the hexagon last. */
const PLACEMENTS: CalloutPlacement[] = [
  { side: "right", rise: "up" },
  { side: "left", rise: "up" },
  { side: "right", rise: "down" },
  { side: "left", rise: "down" },
];

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The card's rectangle for a placement, in the same frame as `anchor`. */
export function cardBox(anchor: { x: number; y: number }, placement: CalloutPlacement): Box {
  const left = placement.side === "right" ? anchor.x + LEADER_W : anchor.x - CALLOUT_W;
  const top = placement.rise === "up" ? anchor.y - CALLOUT_H : anchor.y + CALLOUT_H - CARD_H;
  return { left, top, right: left + CALLOUT_W - LEADER_W, bottom: top + CARD_H };
}

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) *
  Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/**
 * Picks the corner where the card is easiest to read: inside `bounds` first, then clear
 * of `obstacles` (panels floating over the map). All boxes share one coordinate frame.
 * A card cut off by the map's edge loses text for good, while a panel covering it can be
 * closed, so being cut off is weighed as the worse of the two.
 */
export function chooseCalloutPlacement(
  anchor: { x: number; y: number },
  bounds: Box,
  obstacles: Box[],
): CalloutPlacement {
  let best = DEFAULT_CALLOUT_PLACEMENT;
  let bestCost = Infinity;
  for (const placement of PLACEMENTS) {
    const card = cardBox(anchor, placement);
    const area = (card.right - card.left) * (card.bottom - card.top);
    const cutOff = area - overlap(card, bounds);
    const covered = obstacles.reduce((sum, obstacle) => sum + overlap(card, obstacle), 0);
    const cost = cutOff * 4 + covered;
    // Strictly better only: on a tie the earlier, more familiar corner stays.
    if (cost < bestCost) {
      best = placement;
      bestCost = cost;
    }
  }
  return best;
}
