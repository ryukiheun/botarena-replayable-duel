// BotArena engine self-tests: determinism, rules, replay, leaderboard, versions.
// Run: node tests/engine.test.mjs
import assert from 'node:assert';
import { runDuel, generateOrderSequence, judgeBid, hashDuelLog } from '../game/src/duel-engine.js';
import { REFERENCE_BOTS, botById } from '../game/src/reference-bots.js';
import { defineBot } from '../game/src/bot-interface.js';
import { exportDuelLogJson, importDuelLogJson } from '../game/src/duel-log-export-import.js';
import { runRoundRobinLeaderboard, compareBotVersions } from '../game/src/leaderboard-and-versions.js';

let checks = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); checks++; };

// Order sequence shape: 30 orders, size 1-5, ceiling 8-28, seed-determined.
for (const seed of ['a', 'arena-42', 'league-1', 'x'.repeat(40)]) {
  const orders = generateOrderSequence(seed);
  ok(orders.length === 30, '30 orders');
  ok(orders.every((o) => o.size >= 1 && o.size <= 5), 'size 1-5');
  ok(orders.every((o) => o.ceiling >= 8 && o.ceiling <= 28), 'ceiling 8-28');
  ok(JSON.stringify(orders) === JSON.stringify(generateOrderSequence(seed)), 'same seed same orders');
}

// Bid validity edges.
ok(!judgeBid(15, { size: 5, ceiling: 28 }, 24).valid, 'bid == cost invalid');
ok(judgeBid(16, { size: 5, ceiling: 28 }, 24).valid, 'bid cost+1 valid');
ok(!judgeBid(29, { size: 5, ceiling: 28 }, 24).valid, 'bid above ceiling invalid');
ok(!judgeBid(16, { size: 5, ceiling: 28 }, 4).valid, 'capacity short invalid');
ok(!judgeBid(null, { size: 1, ceiling: 8 }, 24).valid, 'pass is not a bid');
ok(!judgeBid(4.5, { size: 1, ceiling: 8 }, 24).valid, 'non-integer invalid');

// Determinism: same seed + bots -> identical log and hash, every pair.
for (const a of REFERENCE_BOTS) for (const b of REFERENCE_BOTS) {
  const l1 = runDuel(a, b, 'det-7');
  const l2 = runDuel(a, b, 'det-7');
  ok(JSON.stringify(l1) === JSON.stringify(l2), `deterministic ${a.id} vs ${b.id}`);
  ok(l1.hash === hashDuelLog(l1), 'hash stable');
}

// Rules inside every round of every duel.
for (const a of REFERENCE_BOTS) for (const b of REFERENCE_BOTS) {
  const log = runDuel(a, b, 'rules-3');
  ok(log.playings.length === 2, 'two playings');
  ok(log.playings[0].seatA.botId === a.id && log.playings[1].seatB.botId === a.id, 'seats swapped');
  for (const p of log.playings) {
    ok(p.rounds.length === 30, '30 rounds per playing');
    let capA = 24, capB = 24, scoreA = 0, scoreB = 0;
    for (const r of p.rounds) {
      ok(r.cost === 3 * r.size, 'cost 3/unit');
      if (r.winnerSeat === 'A') { capA -= r.size; scoreA += r.bidA - r.cost; ok(r.earned === r.bidA - r.cost, 'earn bid-cost'); }
      if (r.winnerSeat === 'B') { capB -= r.size; scoreB += r.bidB - r.cost; }
      if (!r.winnerSeat) ok(!r.validA && !r.validB, 'no valid bid -> nobody');
      if (r.validA && r.validB && r.bidA === r.bidB) ok(r.winnerSeat === 'A', 'tie -> Seat A');
      if (r.validA && r.validB && r.bidA !== r.bidB) ok(r.winnerSeat === (r.bidA < r.bidB ? 'A' : 'B'), 'lowest wins');
      ok(r.capacityA === capA && r.capacityB === capB, 'capacity accounting');
      ok(r.scoreA === scoreA && r.scoreB === scoreB, 'score accounting');
      ok(capA >= 0 && capB >= 0, 'capacity never negative');
    }
    ok(p.seatA.score === scoreA && p.seatB.score === scoreB, 'playing totals');
  }
  ok(log.totals.botX === log.playings[0].seatA.score + log.playings[1].seatB.score, 'duel total X');
  ok(log.winner === (log.totals.botX === log.totals.botY ? 'draw' : log.totals.botX > log.totals.botY ? 'botX' : 'botY'), 'winner/draw');
}

// Pass-bot and broken-bot edges: nobody wins, draw 0:0, no crash.
const passer = defineBot('passer', 'Passer', 'always passes', () => null);
const broken = defineBot('broken', 'Broken', 'throws', () => { throw new Error('boom'); });
const d0 = runDuel(passer, broken, 'edge-1');
ok(d0.totals.botX === 0 && d0.totals.botY === 0 && d0.winner === 'draw', 'pass vs broken draws 0:0');

// Export/import round-trip + tamper refusal.
const log = runDuel(botById('taktik-v2'), botById('sprint'), 'arena-42');
const back = importDuelLogJson(exportDuelLogJson(log));
ok(back.hash === log.hash && JSON.stringify(back) === JSON.stringify(log), 'export/import round-trip');
assert.throws(() => importDuelLogJson(exportDuelLogJson(log).replace('"arena-42"', '"arena-43"')), /Hash mismatch/);
checks++;
assert.throws(() => importDuelLogJson('{"nope":1}'), /Unknown format/);
checks++;

// Leaderboard: 6 bots, each plays 5 opponents x 2 seat orders x 3 seeds = 30.
const { rows } = runRoundRobinLeaderboard(REFERENCE_BOTS);
ok(rows.length === 6, '6 leaderboard rows');
for (const r of rows) {
  ok(r.played === 30, 'played 30');
  ok(r.wins + r.draws + r.losses === 30, 'W+D+L = played');
  ok(r.leaguePoints === 3 * r.wins + r.draws, 'league points 3/1');
}
ok(rows.every((r, i) => i === 0 || rows[i - 1].leaguePoints >= r.leaguePoints), 'sorted by league points');

// Version comparison: same opponents/seeds, diff adds up, changed orders real.
const cmp = compareBotVersions(botById('taktik-v1'), botById('taktik-v2'),
  [botById('sprint'), botById('marge'), botById('zufall-fix')]);
ok(cmp.perOpponent.length === 3, 'three opponents');
ok(cmp.diff === cmp.totalY - cmp.totalX, 'diff arithmetic');
ok(cmp.perOpponent.reduce((s, o) => s + o.diff, 0) === cmp.diff, 'per-opponent diffs sum');
ok(cmp.changedOrders.length > 0, 'changed orders listed');
console.log('leaderboard:', rows.map((r) => `${r.name} ${r.leaguePoints}pts avg${r.averageScore.toFixed(1)}`).join(' | '));
console.log(`taktik v1->v2 diff ${cmp.diff >= 0 ? '+' : ''}${cmp.diff} over 9 duels, ${cmp.changedOrders.length} changed orders`);
console.log(`arena-42 taktik-v2 vs sprint: ${log.totals.botX}:${log.totals.botY} hash ${log.hash}`);
console.log(`ALL ${checks} CHECKS PASSED`);
