// Leaderboard (round-robin) and version comparison — both run the real
// duel engine on fixed seeds, so every table is reproducible.
import { runDuel } from './duel-engine.js';

export const LEADERBOARD_SEEDS = ['league-1', 'league-2', 'league-3'];

// Every pair, both seat orders (runDuel itself already swaps seats inside
// one duel; here each pair also meets with X/Y exchanged), 3 seeds each.
export function runRoundRobinLeaderboard(bots, seeds = LEADERBOARD_SEEDS) {
  const table = new Map(bots.map((b) => [b.id, {
    botId: b.id, name: b.name, played: 0, wins: 0, draws: 0, losses: 0,
    leaguePoints: 0, scoreSum: 0,
  }]));
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = 0; j < bots.length; j++) {
      if (i === j) continue;
      for (const seed of seeds) {
        const log = runDuel(bots[i], bots[j], seed);
        duels.push(log);
        const x = table.get(bots[i].id);
        const y = table.get(bots[j].id);
        x.played++; y.played++;
        x.scoreSum += log.totals.botX;
        y.scoreSum += log.totals.botY;
        if (log.winner === 'draw') {
          x.draws++; y.draws++; x.leaguePoints += 1; y.leaguePoints += 1;
        } else if (log.winner === 'botX') {
          x.wins++; y.losses++; x.leaguePoints += 3;
        } else {
          y.wins++; x.losses++; y.leaguePoints += 3;
        }
      }
    }
  }
  const rows = [...table.values()].map((r) => ({
    ...r,
    averageScore: r.played ? r.scoreSum / r.played : 0,
  })).sort((a, b) => b.leaguePoints - a.leaguePoints || b.averageScore - a.averageScore || a.name.localeCompare(b.name));
  return { rows, duels, seeds };
}

export const VERSION_COMPARE_SEEDS = ['compare-1', 'compare-2', 'compare-3'];

// Version X vs version Y against the same three opponents on the same
// seeds. Returns per-opponent totals, the overall difference, and every
// order whose winner or earnings changed between the two versions.
export function compareBotVersions(versionX, versionY, opponents, seeds = VERSION_COMPARE_SEEDS) {
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  for (const opponent of opponents) {
    let sumX = 0;
    let sumY = 0;
    for (const seed of seeds) {
      const logX = runDuel(versionX, opponent, seed);
      const logY = runDuel(versionY, opponent, seed);
      sumX += logX.totals.botX;
      sumY += logY.totals.botY;
      for (let p = 0; p < 2; p++) {
        for (let r = 0; r < logX.playings[p].rounds.length; r++) {
          const a = logX.playings[p].rounds[r];
          const b = logY.playings[p].rounds[r];
          // Compare from the version bot's point of view in each playing.
          const seatOfVersion = p === 0 ? 'A' : 'B';
          const wonX = a.winnerSeat === seatOfVersion;
          const wonY = b.winnerSeat === seatOfVersion;
          const earnX = wonX ? a.earned : 0;
          const earnY = wonY ? b.earned : 0;
          if (wonX !== wonY || earnX !== earnY) {
            changedOrders.push({
              opponent: opponent.name, seed, playing: p + 1, orderIndex: r,
              size: a.size, ceiling: a.ceiling,
              bidX: p === 0 ? a.bidA : a.bidB, bidY: p === 0 ? b.bidA : b.bidB,
              earnedX: earnX, earnedY: earnY, delta: earnY - earnX,
            });
          }
        }
      }
    }
    perOpponent.push({ opponent: opponent.name, totalX: sumX, totalY: sumY, diff: sumY - sumX });
    totalX += sumX;
    totalY += sumY;
  }
  changedOrders.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return { versionX: versionX.name, versionY: versionY.name, seeds, perOpponent, totalX, totalY, diff: totalY - totalX, changedOrders };
}
