// Built-in reference bots — all deterministic, all shipped with the app.
import { defineBot, bidWithMargin } from './bot-interface.js';
import { makeSeededRandom } from './duel-engine.js';

// Sprint: bids just above cost to win volume, passes only when full.
export const sprintBot = defineBot('sprint', 'Sprint', 'Bids low to win volume: cost + 1 on almost every order.', (s) =>
  bidWithMargin(s, 1));

// Marge: bids for margin — a fat slice of the headroom, skips thin orders.
export const margeBot = defineBot('marge', 'Marge', 'Bids for margin: takes ~70% of the headroom, skips orders under 4 points of profit.', (s) => {
  const headroom = s.order.ceiling - s.cost;
  if (headroom < 4) return null;
  return bidWithMargin(s, Math.max(3, Math.round(headroom * 0.7)));
});

// Taktik v1: adapts margin to remaining capacity vs orders left.
export const taktikV1Bot = defineBot('taktik-v1', 'Taktik v1', 'Adapts to capacity and orders left: cheap when capacity is plentiful, dear when scarce.', (s) => {
  const pressure = s.myCapacityLeft / Math.max(1, s.ordersLeft); // units per order left
  const headroom = s.order.ceiling - s.cost;
  if (headroom < 1) return null;
  const share = pressure > 1.2 ? 0.15 : pressure > 0.7 ? 0.35 : 0.6;
  return bidWithMargin(s, Math.max(1, Math.round(headroom * share)));
});

// Taktik v2: v1 plus profit-per-unit discipline and endgame — the version pair.
// Capacity is the scarce resource, so v2 prices headroom per unit, skips
// thin orders early, and spends leftover capacity in the last 6 orders.
export const taktikV2Bot = defineBot('taktik-v2', 'Taktik v2', 'Taktik v1 + profit-per-unit discipline: skips thin orders, prices scarce capacity dear, spends leftovers late.', (s) => {
  const headroom = s.order.ceiling - s.cost;
  if (headroom < 1) return null;
  if (headroom / s.order.size < 2 && s.ordersLeft > 6) return null; // thin profit per unit
  const pressure = s.myCapacityLeft / Math.max(1, s.ordersLeft);
  let share = pressure > 1.2 ? 0.4 : pressure > 0.7 ? 0.55 : 0.75;
  if (s.ordersLeft <= 6) share = Math.min(share, 0.15); // use leftover capacity or lose it
  if (s.myScore < s.opponentScore) share *= 0.85; // behind: bid a little keener
  return bidWithMargin(s, Math.max(2, Math.round(headroom * share)));
});

// Zufall-fix: seeded pseudo-random margin — same seed, same bids, every replay.
export const zufallFixBot = defineBot('zufall-fix', 'Zufall-fix', 'Seeded pseudo-random margin from the duel seed: chaotic, yet perfectly replayable.', (s) => {
  const rand = makeSeededRandom('zufall:' + s.seed + ':' + s.playing + ':' + s.seat);
  let roll = 0;
  for (let i = 0; i <= s.orderIndex; i++) roll = rand();
  const headroom = s.order.ceiling - s.cost;
  if (headroom < 1 || roll < 0.15) return null;
  return bidWithMargin(s, 1 + Math.floor(roll * headroom));
});

// Sprint v2: Sprint that stops wasting capacity on 5-unit orders early.
export const sprintV2Bot = defineBot('sprint-v2', 'Sprint v2', 'Sprint, but saves capacity: passes 5-unit orders while more than 10 orders remain.', (s) => {
  if (s.order.size >= 5 && s.ordersLeft > 10) return null;
  return bidWithMargin(s, 1);
});

export const REFERENCE_BOTS = [sprintBot, margeBot, taktikV1Bot, taktikV2Bot, zufallFixBot, sprintV2Bot];

export function botById(id) {
  return REFERENCE_BOTS.find((b) => b.id === id) || REFERENCE_BOTS[0];
}
