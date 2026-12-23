// BotArena sealed-bid duel engine — pure, deterministic, no DOM, no network.
// Rules (exactly as briefed):
//   * A duel is one sequence of 30 delivery orders, played twice with seats swapped.
//   * Each order needs 1-5 capacity units and pays at most 8-28 points (its ceiling).
//   * Each bot starts each playing with 24 capacity units.
//   * On every order both bots see the order size, the ceiling and their own
//     remaining capacity, then submit one hidden integer bid, or pass (null).
//   * A bid is valid only if it is above the bot's cost (3 points per unit),
//     not above the ceiling, and the bot has enough capacity left.
//   * The lowest valid bid wins; equal bids go to Seat A (fixed seat priority).
//   * The winner spends the capacity and earns its own bid minus its cost.
//   * An order with no valid bid goes to nobody.
//   * Higher total score over both playings wins the duel; equal totals draw.

export const ORDERS_PER_DUEL = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;
export const TIE_PRIORITY_SEAT = 'A'; // fixed, shown in the UI

// Deterministic string seed -> uint32 (FNV-1a).
export function hashSeedString(text) {
  let h = 0x811c9dc5;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

// mulberry32: small deterministic PRNG, identical in every JS engine.
export function makeSeededRandom(seedText) {
  let a = hashSeedString(seedText);
  return function nextRandom() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The 30 orders of a duel, derived only from the seed.
export function generateOrderSequence(seed) {
  const rand = makeSeededRandom('orders:' + seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_DUEL; i++) {
    orders.push({
      index: i,
      size: 1 + Math.floor(rand() * 5), // 1..5 capacity units
      ceiling: 8 + Math.floor(rand() * 21), // 8..28 points
    });
  }
  return orders;
}

export function bidCost(order) {
  return COST_PER_UNIT * order.size;
}

// Why a bid counts or not — used by the engine and shown in the replay.
export function judgeBid(bid, order, capacityLeft) {
  if (bid === null || bid === undefined) return { valid: false, reason: 'pass' };
  if (!Number.isInteger(bid)) return { valid: false, reason: 'not an integer bid' };
  if (capacityLeft < order.size) return { valid: false, reason: 'not enough capacity left' };
  if (bid <= bidCost(order)) return { valid: false, reason: 'bid not above cost ' + bidCost(order) };
  if (bid > order.ceiling) return { valid: false, reason: 'bid above ceiling ' + order.ceiling };
  return { valid: true, reason: 'valid bid' };
}

// One playing of the sequence: seatA bot vs seatB bot.
// A bot is a function visibleState -> integer bid | null (pass).
export function playOrderSequence(orders, seatABot, seatBBot, seed, playing) {
  const seats = [
    { seat: 'A', bot: seatABot, capacity: START_CAPACITY, score: 0, won: 0 },
    { seat: 'B', bot: seatBBot, capacity: START_CAPACITY, score: 0, won: 0 },
  ];
  const rounds = [];
  for (const order of orders) {
    const bids = seats.map((s, i) => {
      const visibleState = {
        seed,
        playing,
        seat: s.seat,
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_DUEL - order.index,
        order: { size: order.size, ceiling: order.ceiling },
        cost: bidCost(order),
        myCapacityLeft: s.capacity,
        myScore: s.score,
        opponentScore: seats[1 - i].score,
        tiePrioritySeat: TIE_PRIORITY_SEAT,
      };
      let bid = null;
      try { bid = s.bot.bid(visibleState); } catch { bid = null; }
      return bid === undefined ? null : bid;
    });
    const judged = bids.map((bid, i) => judgeBid(bid, order, seats[i].capacity));
    let winnerSeat = null;
    let why;
    const validSeats = [0, 1].filter((i) => judged[i].valid);
    if (validSeats.length === 0) {
      why = 'No valid bid — the order goes to nobody.';
    } else if (validSeats.length === 1) {
      winnerSeat = seats[validSeats[0]].seat;
      why = 'Only Seat ' + winnerSeat + ' bid validly (' + judged[1 - validSeats[0]].reason + ' opposite).';
    } else if (bids[0] === bids[1]) {
      winnerSeat = TIE_PRIORITY_SEAT;
      why = 'Equal bids at ' + bids[0] + ' — fixed seat priority gives it to Seat ' + TIE_PRIORITY_SEAT + '.';
    } else {
      winnerSeat = bids[0] < bids[1] ? 'A' : 'B';
      why = 'Lowest valid bid wins: ' + Math.min(bids[0], bids[1]) + ' beats ' + Math.max(bids[0], bids[1]) + '.';
    }
    let earned = 0;
    if (winnerSeat) {
      const w = seats[winnerSeat === 'A' ? 0 : 1];
      earned = bids[winnerSeat === 'A' ? 0 : 1] - bidCost(order);
      w.capacity -= order.size;
      w.score += earned;
      w.won += 1;
    }
    rounds.push({
      playing,
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: bidCost(order),
      bidA: bids[0],
      bidB: bids[1],
      validA: judged[0].valid,
      validB: judged[1].valid,
      reasonA: judged[0].reason,
      reasonB: judged[1].reason,
      winnerSeat,
      earned,
      why,
      capacityA: seats[0].capacity,
      capacityB: seats[1].capacity,
      scoreA: seats[0].score,
      scoreB: seats[1].score,
    });
  }
  return {
    playing,
    seatA: { botId: seatABot.id, name: seatABot.name, score: seats[0].score, capacityLeft: seats[0].capacity, ordersWon: seats[0].won },
    seatB: { botId: seatBBot.id, name: seatBBot.name, score: seats[1].score, capacityLeft: seats[1].capacity, ordersWon: seats[1].won },
    rounds,
  };
}

// A full duel: the same 30 orders played twice, seats swapped.
// botX sits in Seat A first, then Seat B. Totals decide; equal totals draw.
export function runDuel(botX, botY, seed) {
  const orders = generateOrderSequence(seed);
  const first = playOrderSequence(orders, botX, botY, seed, 1);
  const second = playOrderSequence(orders, botY, botX, seed, 2);
  const totalX = first.seatA.score + second.seatB.score;
  const totalY = first.seatB.score + second.seatA.score;
  const log = {
    format: 'botarena-duel-log/v1',
    seed: String(seed),
    rules: {
      orders: ORDERS_PER_DUEL,
      startCapacity: START_CAPACITY,
      costPerUnit: COST_PER_UNIT,
      tiePrioritySeat: TIE_PRIORITY_SEAT,
      seatSwap: true,
    },
    botX: { id: botX.id, name: botX.name },
    botY: { id: botY.id, name: botY.name },
    orders,
    playings: [first, second],
    totals: { botX: totalX, botY: totalY },
    winner: totalX === totalY ? 'draw' : totalX > totalY ? 'botX' : 'botY',
  };
  log.hash = hashDuelLog(log);
  return log;
}

// Short stable hash of the canonical duel log (FNV-1a over JSON, hex).
export function hashDuelLog(log) {
  const { hash, ...rest } = log;
  const text = JSON.stringify(rest);
  let h1 = 0x811c9dc5;
  let h2 = 0x1000193;
  for (let i = 0; i < text.length; i++) {
    h1 ^= text.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ text.charCodeAt(i), 0x85ebca6b);
  }
  return ((h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0'));
}
