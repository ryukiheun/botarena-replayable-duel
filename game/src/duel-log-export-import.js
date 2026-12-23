// Duel log JSON export / import — a finished duel as one portable file.
// Export serializes the full log (seed, orders, both playings, hash).
// Import parses and validates it, and re-checks the hash so a tampered or
// truncated log is refused instead of replayed wrong.
import { hashDuelLog, ORDERS_PER_DUEL } from './duel-engine.js';

export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  let log;
  try { log = JSON.parse(text); } catch { throw new Error('Not JSON — paste an exported BotArena duel log.'); }
  if (!log || log.format !== 'botarena-duel-log/v1') throw new Error('Unknown format — expected botarena-duel-log/v1.');
  if (!Array.isArray(log.orders) || log.orders.length !== ORDERS_PER_DUEL) throw new Error('Log must hold exactly 30 orders.');
  if (!Array.isArray(log.playings) || log.playings.length !== 2) throw new Error('Log must hold both playings (seats swapped).');
  for (const p of log.playings) {
    if (!Array.isArray(p.rounds) || p.rounds.length !== ORDERS_PER_DUEL) throw new Error('Each playing must hold 30 rounds.');
  }
  if (hashDuelLog(log) !== log.hash) throw new Error('Hash mismatch — this log was altered after export.');
  return log;
}

// Download helper for the developer page (browser only, no network).
export function downloadDuelLog(log) {
  const blob = new Blob([exportDuelLogJson(log)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'botarena-duel-' + log.seed + '-' + log.hash.slice(0, 8) + '.json';
  a.click();
  URL.revokeObjectURL(url);
}
