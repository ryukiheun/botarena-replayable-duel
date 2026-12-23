// BotArena UI — five screens, all driven by the real duel engine.
// Arena (live duel), Replay (step a finished duel), Leaderboard
// (round-robin), Version comparison, Developer (bot interface + log
// export/import). No network, no storage, deterministic from the seed.
import { runDuel } from './duel-engine.js';
import { REFERENCE_BOTS, botById } from './reference-bots.js';
import { BOT_INTERFACE } from './bot-interface.js';
import { exportDuelLogJson, importDuelLogJson, downloadDuelLog } from './duel-log-export-import.js';
import { runRoundRobinLeaderboard, compareBotVersions } from './leaderboard-and-versions.js';

const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const params = new URLSearchParams(location.search);

// ---------- shared duel viewer (arena + replay) ----------
function botOptions(selectedId) {
  return REFERENCE_BOTS.map((b) =>
    `<option value="${b.id}"${b.id === selectedId ? ' selected' : ''}>${esc(b.name)}</option>`).join('');
}

function seedBanner(log) {
  return `<div class="seed-banner">
    <span><span class="label">Seed</span> <span class="value">${esc(log.seed)}</span></span>
    <span><span class="label">Log hash</span> <span class="value hash">${esc(log.hash)}</span></span>
  </div>`;
}

// Flatten both playings into 60 steps; step k shows state after k orders.
function flattenSteps(log) {
  const steps = [];
  for (const p of log.playings) for (const r of p.rounds) steps.push({ playing: p, round: r });
  return steps;
}

function stateAt(log, step) {
  // Scores/capacity before any order of the current playing, then apply rounds.
  const steps = flattenSteps(log);
  const cur = steps[Math.min(step, steps.length - 1)];
  const p = cur.playing;
  const idx = step - (p.playing - 1) * 30; // rounds shown in this playing (0..30)
  const shown = idx > 0 ? p.rounds[idx - 1] : null;
  const prev = p.playing === 2 ? log.playings[0] : null;
  return {
    playing: p, idx, round: idx > 0 ? p.rounds[idx - 1] : null,
    nextOrder: idx < 30 ? log.orders[idx] : null,
    capA: shown ? shown.capacityA : 24, capB: shown ? shown.capacityB : 24,
    scoreA: (prev ? prev.seatA.score : 0) + (shown ? shown.scoreA : 0),
    scoreB: (prev ? prev.seatB.score : 0) + (shown ? shown.scoreB : 0),
    done: step >= 60,
  };
}

function bidChip(bid, valid, reason, won) {
  if (bid === null) return `<span class="pass">PASS</span>`;
  if (!valid) return `<span class="invalid">bid ${bid} — invalid (${esc(reason)})</span>`;
  return won ? `<span class="won">bid ${bid} — WON</span>` : `bid ${bid}`;
}

function duelViewerHtml(log, step) {
  const st = stateAt(log, step);
  const p = st.playing;
  const r = st.round;
  const order = r || st.nextOrder;
  const card = (seat, name, blurb, score, cap, bid, valid, reason) => `
    <div class="bot-card seat-${seat.toLowerCase()}${r && r.winnerSeat === seat ? ' winner' : ''}">
      <div class="seat-tag">Seat ${seat}${seat === 'A' ? ' · tie priority' : ''}</div>
      <div class="bot-name">${esc(name)}</div>
      <div class="bot-blurb">${esc(blurb)}</div>
      <div class="big-score">${score}<small> pts total</small></div>
      <div class="cap-bar"><div class="cap-fill" style="width:${(cap / 24) * 100}%"></div></div>
      <div class="cap-text">Capacity left: ${cap} / 24 units</div>
      <div class="bid-chip">${r ? bidChip(bid, valid, reason, r.winnerSeat === seat) : '<span class="pass">sealed bid…</span>'}</div>
    </div>`;
  const cells = log.orders.map((o, i) => {
    const round = p.rounds[i];
    const shown = i < st.idx;
    const cls = !shown ? '' : round.winnerSeat === 'A' ? 'done-a' : round.winnerSeat === 'B' ? 'done-b' : 'done-none';
    const now = i === st.idx - 1 ? ' now' : '';
    return `<div class="cell ${cls}${now}">#${i + 1}<small>${o.size}u · ≤${o.ceiling}</small></div>`;
  }).join('');
  const result = st.done ? `<div class="result-banner">${log.winner === 'draw'
    ? `Draw — ${log.totals.botX} : ${log.totals.botY}`
    : `${esc(log.winner === 'botX' ? log.botX.name : log.botY.name)} wins the duel ${Math.max(log.totals.botX, log.totals.botY)} : ${Math.min(log.totals.botX, log.totals.botY)}`}
    <div style="font-size:17px;font-weight:700;color:var(--muted)">Totals over both playings (seats swapped): ${esc(log.botX.name)} ${log.totals.botX} · ${esc(log.botY.name)} ${log.totals.botY}</div></div>` : '';
  return `${seedBanner(log)}
  <div class="duel-grid">
    ${card('A', p.seatA.name, botById(p.seatA.botId).blurb, st.scoreA, st.capA, r && r.bidA, r && r.validA, r && r.reasonA)}
    <div class="order-card">
      <div class="playing">Playing ${p.playing} of 2${p.playing === 2 ? ' · seats swapped' : ''}</div>
      <div class="order-num">Order ${Math.min(st.idx + (r ? 0 : 1), 30)} / 30</div>
      <div class="order-facts">needs <b>${order.size} units</b><br>ceiling <b>${order.ceiling} pts</b><br>cost <b>${order.size * 3} pts</b></div>
      <div class="why">${r ? esc(r.why) + (r.winnerSeat ? `<br>Winner earns <b>+${r.earned} pts</b> and spends ${r.size} capacity.` : '') : 'Both bots bid in secret. Step forward to reveal.'}</div>
    </div>
    ${card('B', p.seatB.name, botById(p.seatB.botId).blurb, st.scoreB, st.capB, r && r.bidB, r && r.validB, r && r.reasonB)}
  </div>
  <div class="order-strip">${cells}</div>${result}`;
}

// ---------- Arena ----------
const arena = { botX: 'taktik-v2', botY: 'sprint', seed: 'arena-42', log: null, step: 0, timer: null };
function renderArena() {
  arena.log = runDuel(botById(arena.botX), botById(arena.botY), arena.seed);
  $('#view-arena').innerHTML = `
    <div class="controls">
      <label>Bot X (Seat A first)<select id="arena-x">${botOptions(arena.botX)}</select></label>
      <label>Bot Y (Seat B first)<select id="arena-y">${botOptions(arena.botY)}</select></label>
      <label>Seed<input type="text" id="arena-seed" value="${esc(arena.seed)}" size="14"></label>
      <button class="btn primary" id="arena-new">New duel</button>
    </div>
    <div id="arena-duel">${duelViewerHtml(arena.log, arena.step)}</div>
    <div class="transport">
      <button class="btn" id="arena-back">◀ Step back</button>
      <button class="btn primary" id="arena-play">${arena.timer ? '❚❚ Pause' : '▶ Play'}</button>
      <button class="btn" id="arena-fwd">Step forward ▶</button>
      <button class="btn" id="arena-reset">Reset</button>
    </div>
    <div class="progress">Order ${arena.step} of 60 (30 orders × 2 playings, seats swapped)</div>`;
  const refresh = () => renderArena();
  $('#arena-x').onchange = (e) => { arena.botX = e.target.value; arena.step = 0; stopArena(); refresh(); };
  $('#arena-y').onchange = (e) => { arena.botY = e.target.value; arena.step = 0; stopArena(); refresh(); };
  $('#arena-new').onclick = () => { arena.seed = $('#arena-seed').value.trim() || 'arena-42'; arena.step = 0; stopArena(); refresh(); };
  $('#arena-fwd').onclick = () => { arena.step = Math.min(60, arena.step + 1); refresh(); };
  $('#arena-back').onclick = () => { arena.step = Math.max(0, arena.step - 1); refresh(); };
  $('#arena-reset').onclick = () => { arena.step = 0; stopArena(); refresh(); };
  $('#arena-play').onclick = () => {
    if (arena.timer) { stopArena(); refresh(); return; }
    if (arena.step >= 60) arena.step = 0;
    arena.timer = setInterval(() => {
      arena.step++;
      if (arena.step >= 60) stopArena();
      renderArena();
    }, 650);
    refresh();
  };
}
function stopArena() { if (arena.timer) { clearInterval(arena.timer); arena.timer = null; } }

// ---------- Replay ----------
const replay = { botX: 'taktik-v2', botY: 'marge', seed: 'arena-42', log: null, step: 37 };
function renderReplay() {
  if (!replay.log) replay.log = runDuel(botById(replay.botX), botById(replay.botY), replay.seed);
  const log = replay.log;
  $('#view-replay').innerHTML = `
    <h2>Replay — step through a finished duel</h2>
    <p class="sub">Open any duel from its seed (or import its JSON log on the Developer page) and step order by order.
    Every order shows both sealed bids and <b>why</b> it was won or lost. Same seed + same bots = same log hash, every time.</p>
    <div class="controls">
      <label>Bot X<select id="replay-x">${botOptions(replay.botX)}</select></label>
      <label>Bot Y<select id="replay-y">${botOptions(replay.botY)}</select></label>
      <label>Seed<input type="text" id="replay-seed" value="${esc(replay.seed)}" size="14"></label>
      <button class="btn primary" id="replay-open">Open replay</button>
      <button class="btn" id="replay-export">Export log JSON</button>
    </div>
    <div id="replay-duel">${duelViewerHtml(log, replay.step)}</div>
    <div class="transport">
      <button class="btn" id="replay-back">◀ Previous order</button>
      <button class="btn" id="replay-fwd">Next order ▶</button>
      <button class="btn" id="replay-end">Jump to result</button>
    </div>
    <div class="progress">Replay step ${replay.step} of 60 · seed ${esc(log.seed)} · hash ${esc(log.hash)}</div>`;
  $('#replay-open').onclick = () => {
    replay.botX = $('#replay-x').value; replay.botY = $('#replay-y').value;
    replay.seed = $('#replay-seed').value.trim() || 'arena-42';
    replay.log = runDuel(botById(replay.botX), botById(replay.botY), replay.seed);
    replay.step = 0; renderReplay();
  };
  $('#replay-export').onclick = () => downloadDuelLog(log);
  $('#replay-fwd').onclick = () => { replay.step = Math.min(60, replay.step + 1); renderReplay(); };
  $('#replay-back').onclick = () => { replay.step = Math.max(0, replay.step - 1); renderReplay(); };
  $('#replay-end').onclick = () => { replay.step = 60; renderReplay(); };
}

// ---------- Leaderboard ----------
function renderLeaderboard() {
  const { rows, seeds } = runRoundRobinLeaderboard(REFERENCE_BOTS);
  const body = rows.map((r, i) => `<tr${i === 0 ? ' class="champion"' : ''}>
    <td>${i + 1}. ${esc(r.name)}${i === 0 ? ' 🏆' : ''}</td><td>${r.played}</td><td>${r.wins}</td>
    <td>${r.draws}</td><td>${r.losses}</td><td><b>${r.leaguePoints}</b></td><td>${r.averageScore.toFixed(1)}</td></tr>`).join('');
  $('#view-leaderboard').innerHTML = `
    <h2>Leaderboard — round-robin of all built-in bots</h2>
    <p class="sub">Every pair meets in both seat orders on seeds ${seeds.map(esc).join(', ')}
    (${rows[0].played} duels per bot; each duel is 30 orders played twice with seats swapped).
    League points: <b>3 per win, 1 per draw</b>. Fully deterministic — rerun it, same table.</p>
    <div class="panel"><table>
      <tr><th>Bot</th><th>Played</th><th>Wins</th><th>Draws</th><th>Losses</th><th>League pts</th><th>Avg score</th></tr>
      ${body}</table></div>`;
}

// ---------- Version comparison ----------
const compare = { x: 'taktik-v1', y: 'taktik-v2' };
function renderCompare() {
  const opponents = REFERENCE_BOTS.filter((b) => b.id !== compare.x && b.id !== compare.y).slice(0, 3);
  const res = compareBotVersions(botById(compare.x), botById(compare.y), opponents);
  const rows = res.perOpponent.map((o) => `<tr><td>vs ${esc(o.opponent)}</td><td>${o.totalX}</td><td>${o.totalY}</td>
    <td class="${o.diff >= 0 ? 'pos' : 'neg'}"><b>${o.diff >= 0 ? '+' : ''}${o.diff}</b></td></tr>`).join('');
  const changed = res.changedOrders.slice(0, 12).map((c) => `<tr>
    <td>${esc(c.opponent)} · ${esc(c.seed)} · P${c.playing} #${c.orderIndex + 1}</td>
    <td>${c.size}u ≤${c.ceiling}</td><td>${c.bidX ?? 'pass'} → ${c.bidY ?? 'pass'}</td>
    <td>${c.earnedX} → ${c.earnedY}</td><td class="${c.delta >= 0 ? 'pos' : 'neg'}"><b>${c.delta >= 0 ? '+' : ''}${c.delta}</b></td></tr>`).join('');
  $('#view-compare').innerHTML = `
    <h2>Version comparison — same opponents, same seeds</h2>
    <p class="sub">${esc(res.versionX)} vs ${esc(res.versionY)} against the same three opponents
    (${opponents.map((o) => esc(o.name)).join(', ')}) on seeds ${res.seeds.map(esc).join(', ')}.
    Identical tasks, so every point of difference is the version change.</p>
    <div class="controls">
      <label>Version X<select id="cmp-x">${botOptions(compare.x)}</select></label>
      <label>Version Y<select id="cmp-y">${botOptions(compare.y)}</select></label>
    </div>
    <div class="panel" style="margin-bottom:16px">
      <div class="diff-big">${esc(res.versionY)} <span class="${res.diff >= 0 ? 'pos' : 'neg'}">${res.diff >= 0 ? '+' : ''}${res.diff} pts</span>
      <span style="font-size:20px;color:var(--muted)"> vs ${esc(res.versionX)} (${res.totalY} : ${res.totalX} total)</span></div>
      <table><tr><th>Opponent</th><th>${esc(res.versionX)}</th><th>${esc(res.versionY)}</th><th>Difference</th></tr>${rows}</table>
    </div>
    <div class="panel"><h2 style="font-size:22px">Orders where the result changed (${res.changedOrders.length})</h2>
      <table><tr><th>Where</th><th>Order</th><th>Bid X → Y</th><th>Earned X → Y</th><th>Delta</th></tr>${changed}</table></div>`;
  $('#cmp-x').onchange = (e) => { compare.x = e.target.value; renderCompare(); };
  $('#cmp-y').onchange = (e) => { compare.y = e.target.value; renderCompare(); };
}

// ---------- Developer ----------
function renderDeveloper() {
  const log = arena.log || runDuel(botById(arena.botX), botById(arena.botY), arena.seed);
  $('#view-developer').innerHTML = `
    <h2>Developer — write a bot, move duel logs as JSON</h2>
    <div class="two-col">
      <div class="panel"><h2 style="font-size:22px">The bot interface</h2>
        <p class="sub">A bot is a JavaScript function that receives the visible state and returns a bid or pass.
        Register it with <b>defineBot(id, name, blurb, bid)</b> from <b>src/bot-interface.js</b> and add it to
        REFERENCE_BOTS in <b>src/reference-bots.js</b>.</p>
        <pre>// bid(visibleState) -&gt; integer bid | null (pass)
// input:  ${esc(BOT_INTERFACE.input)}
// output: ${esc(BOT_INTERFACE.output)}
// valid:  ${esc(BOT_INTERFACE.validity)}
// deterministic: ${esc(BOT_INTERFACE.determinism)}

import { defineBot, bidWithMargin } from './bot-interface.js';

export const myBot = defineBot('my-bot', 'MyBot',
  'Bids cost + 2, keener late.', (s) =&gt;
    bidWithMargin(s, s.ordersLeft &lt;= 5 ? 1 : 2));</pre>
        <p class="sub">Built-in bots: ${REFERENCE_BOTS.map((b) => `<b>${esc(b.name)}</b>`).join(' · ')}</p>
      </div>
      <div class="panel"><h2 style="font-size:22px">Duel log export / import (JSON)</h2>
        <p class="sub">Export the current arena duel (seed ${esc(log.seed)}, hash ${esc(log.hash)}), or paste a log
        below and import it into the Replay screen. Import re-checks the hash — altered logs are refused.</p>
        <div class="controls">
          <button class="btn primary" id="dev-export">Export current duel JSON</button>
          <button class="btn" id="dev-download">Download .json</button>
        </div>
        <textarea class="log" id="dev-log" placeholder="Paste a botarena-duel-log/v1 JSON here…"></textarea>
        <div class="controls" style="margin-top:12px">
          <button class="btn primary" id="dev-import">Import into Replay</button>
          <span id="dev-msg" class="sub" style="margin:0"></span>
        </div>
      </div>
    </div>`;
  $('#dev-export').onclick = () => { $('#dev-log').value = exportDuelLogJson(log); };
  $('#dev-download').onclick = () => downloadDuelLog(log);
  $('#dev-import').onclick = () => {
    try {
      replay.log = importDuelLogJson($('#dev-log').value);
      replay.seed = replay.log.seed; replay.step = 0;
      showView('replay');
    } catch (err) { $('#dev-msg').textContent = err.message; }
  };
}

// ---------- tabs / boot ----------
const renderers = { arena: renderArena, replay: renderReplay, leaderboard: renderLeaderboard, compare: renderCompare, developer: renderDeveloper };
function showView(name) {
  stopArena();
  for (const key of Object.keys(renderers)) $('#view-' + key).classList.toggle('hidden', key !== name);
  document.querySelectorAll('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
  renderers[name]();
}
document.querySelectorAll('#tabs button').forEach((b) => { b.onclick = () => showView(b.dataset.view); });

// Screenshot / deep-link states: ?shot=arena|replay|leaderboard|compare
const shot = params.get('shot');
if (shot === 'arena') { arena.step = 17; showView('arena'); }
else if (shot === 'replay') { replay.step = 37; showView('replay'); }
else if (shot === 'leaderboard') showView('leaderboard');
else if (shot === 'compare') showView('compare');
else showView('arena');
