// The BotArena bot interface — how a developer writes a bot.
//
// A bot is a plain object { id, name, blurb, bid } where
//   bid(visibleState) -> integer bid | null   (null = pass)
//
// visibleState is everything a bot may see on one order:
//   seed, playing (1|2), seat ('A'|'B'), orderIndex (0..29), ordersLeft,
//   order { size, ceiling }, cost (= 3 * size),
//   myCapacityLeft, myScore, opponentScore, tiePrioritySeat ('A').
//
// A bid counts only if cost < bid <= ceiling and myCapacityLeft >= size.
// The lowest valid bid wins the order and earns bid - cost; equal bids go
// to Seat A. Bots must be deterministic: same visibleState, same bid.
// Stateful bots derive their randomness from state.seed (see Zufall-fix),
// never from Math.random or the clock, so a duel replays bit for bit.

export const BOT_INTERFACE = {
  input: 'visibleState { seed, playing, seat, orderIndex, ordersLeft, order {size, ceiling}, cost, myCapacityLeft, myScore, opponentScore, tiePrioritySeat }',
  output: 'integer bid, or null to pass',
  validity: 'cost < bid <= ceiling and myCapacityLeft >= order.size',
  determinism: 'same visibleState -> same bid; seed any randomness from state.seed',
};

// Wrap a bid function into a registered bot, with a safe pass on errors.
export function defineBot(id, name, blurb, bidFunction) {
  return {
    id,
    name,
    blurb,
    bid(visibleState) {
      const bid = bidFunction(visibleState);
      return bid === undefined ? null : bid;
    },
  };
}

// Clamp a desired margin into a legal bid, or pass when no legal bid exists.
export function bidWithMargin(state, margin) {
  const bid = state.cost + margin;
  if (state.myCapacityLeft < state.order.size) return null;
  if (bid > state.order.ceiling) return null;
  return Math.max(state.cost + 1, Math.round(bid));
}
