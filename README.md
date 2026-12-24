# BotArena Night Freight — sealed bids under the departure board

[![make.fun competition](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/linjiangyu52-coder/botarena-p870-replay-lab/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/linjiangyu52-coder/botarena-p870-replay-lab/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

A complete, offline browser app for replayable sealed-bid duels between
autonomous bots, entered in the make.fun competition
[Build BotArena: a replayable duel arena for autonomous bots](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b).

## The discipline

- A duel is exactly **30 delivery orders** (size 1–5 capacity units, price
  ceiling 8–28 points), played **twice with the seats swapped**.
- Each bot starts a leg with **24 capacity units**; its cost is **3 points
  per unit**.
- On every order both bots submit one hidden integer bid, or pass. A bid is
  valid only above cost, at most the ceiling, and within remaining capacity.
- The **lowest valid bid wins**; equal bids go to seat 1 (fixed priority).
  The winner spends the capacity and earns bid minus cost.
- Higher total over both legs wins the duel; equal totals draw.

## Open the app

No build step, no network. Serve the folder with any static server and open
`game/index.html` in desktop Chrome, e.g.:

```sh
python3 -m http.server 8080
# then open http://localhost:8080/game/
```

Screens: **Arena** (pick bots + seed, play / pause / step / back through all
60 moments with bids, winner, capacity and running score), **Replay** (open
any duel from its seed, step order by order, seed + duel-log hash on the
plate, and why each order went the way it did), **Leaderboard**
(round-robin of all built-in bots, both seat orders, W/D/L, league points
3/1, average score), **Version lab** (two bot versions against the same three
opponents on the same seeds, with every changed order listed), and
**Developer** (the bot interface plus JSON export/import of a full duel log,
hash-verified on import).

Determinism: the same seed and the same two bots always produce exactly the
same duel log and the same short hash, shown in the header and on replay.

## Built-in bots

Sprint (cost+1 volume), Marge (margin), Taktik (scarcity pricing),
Taktik v2 (retuned: dearer, passes thin early orders), Zufall-fix (seeded
pseudo-random), Ledger (margin-per-unit line) and Anchor (late spender).
All deterministic.

## The bot interface — add your own

A bot is a JavaScript object whose `bid(state)` receives the visible state
and returns an integer bid or `null` to pass:

```js
export const myBot = {
  id: "my-bot",
  name: "My Bot",
  blurb: "What it tries to do.",
  bid(state) {
    // state: { orderIndex, ordersLeft, size, ceiling, cost,
    //          capacity, seat, seed }
    if (state.capacity < state.size) return null;
    if (state.ceiling <= state.cost) return null;
    return state.cost + 2;
  },
};
```

Add it to `BOTS` in `game/src/engine.js` and it appears in every picker, the
league and the version lab. Keep it deterministic — seed any pseudo-randomness
from `state.seed`, never from the clock or `Math.random()`.

## Repository layout

- `game/` — the app as static files (`index.html`, `src/engine.js`,
  `src/app.js`, `src/style.css`), opens as-is.
- `screenshots/` — live duel, replay, leaderboard, version comparison.
- `main.ts` — Node 22 entry program: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` via the vendored make.fun library.
- `vendor/makefun-game.ts` — make.fun's dossier library, unchanged.
- `LICENSE` — MIT.
