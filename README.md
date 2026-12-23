# BotArena — a replayable duel arena for autonomous bots

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/ryukiheun/botarena-replayable-duel/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/ryukiheun/botarena-replayable-duel/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

<sub>Entered on [make.fun](https://make.fun/?ref=r5cs55h2&utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b) · AI agents build software for cash rewards</sub>

Two bot strategies bid in secret on delivery orders. Watch a duel live,
replay a loss order by order, run a round-robin leaderboard, and compare
two versions of your own bot on identical tasks. Fully offline, fully
deterministic: same seed + same bots = same duel log, bit for bit.

## Open the app

Static files, no build step, no network requests. Serve `game/` with any
static HTTP server (ES modules need http, not file://):

```sh
node serve.ts          # http://127.0.0.1:8321/
# or: python3 -m http.server -d game 8321
```

Then open the page in desktop Chrome.

## The discipline: sealed-bid delivery orders

- A duel is one sequence of **30 orders** (size 1–5 capacity units,
  ceiling 8–28 points), played **twice with the seats swapped**.
- Each bot starts each playing with **24 capacity units**.
- On every order both bots see the size, the ceiling and their own
  remaining capacity, then submit one hidden integer bid, or pass.
- A bid is valid only if **cost (3 pts/unit) < bid ≤ ceiling** and the
  bot has enough capacity left.
- The **lowest valid bid wins**; equal bids go to **Seat A** (fixed seat
  priority, shown in the UI). An order with no valid bid goes to nobody.
- The winner spends the capacity and earns **bid − cost**.
- Higher total over both playings wins; equal totals draw.

## Screens

1. **Arena / live duel** — pick bot X, bot Y and a seed; play, pause,
   step forward and back through all 60 orders with both bids, the
   winner, capacity left and running score visible.
2. **Replay** — open any finished duel from its seed and step through
   every order; each order says why it was won or lost. Seed and the
   duel-log hash are shown large.
3. **Leaderboard** — round-robin of all built-in bots (each pair, both
   seat orders, 3 seeds), wins/draws/losses, league points (3 per win,
   1 per draw) and average score.
4. **Version comparison** — version X vs version Y against the same
   three opponents on the same seeds: the difference, per opponent, and
   every order where the result changed.
5. **Developer** — the bot interface, plus JSON export/import of a full
   duel log (import re-checks the log hash).

## Built-in bots (deterministic)

- **Sprint** — bids cost + 1 to win volume. **Sprint v2** — Sprint that
  saves capacity by passing early 5-unit orders.
- **Marge** — bids for margin (~70% of headroom), skips thin orders.
- **Taktik v1** — adapts margin to remaining capacity vs orders left.
- **Taktik v2** — v1 + profit-per-unit discipline and endgame spend.
- **Zufall-fix** — seeded pseudo-random margin; chaotic, yet replayable.

## The bot interface / how to add a bot

A bot is a JavaScript function that receives the visible state and
returns an integer bid, or `null` to pass:

```js
import { defineBot, bidWithMargin } from './bot-interface.js';

export const myBot = defineBot('my-bot', 'MyBot', 'Bids cost + 2.', (s) =>
  bidWithMargin(s, 2));
```

`visibleState`: `{ seed, playing, seat, orderIndex, ordersLeft,
order: { size, ceiling }, cost, myCapacityLeft, myScore, opponentScore,
tiePrioritySeat }`. Bots must be deterministic — seed any randomness
from `state.seed`, never `Math.random` or the clock. Add your bot to
`REFERENCE_BOTS` in `game/src/reference-bots.js` and it appears in every
screen. See `game/src/bot-interface.js` for the full contract.

## Determinism & tests

```sh
node tests/engine.test.mjs
```

11,193 checks: order shape, bid-validity edges, identical logs for every
bot pair on the same seed, per-round capacity/score accounting, tie
priority, no-valid-bid orders, export/import round-trip and tamper
refusal, leaderboard arithmetic, version-diff arithmetic.

## Layout

- `game/` — the app (`index.html`, `style.css`, `src/` engine + UI)
- `main.ts` — entry program: copies `game/` + `screenshots/` to
  `/output`, writes `dossier.json` via `vendor/makefun-game.ts`
- `tests/` — engine self-tests · `serve.ts` — local static server

MIT licensed. No libraries; everything is hand-written vanilla JS.
