// BotArena Night Freight — deterministic sealed-bid duel engine.
// A duel: 30 delivery orders, played twice with seats swapped (60 moments).
// Each bot starts a leg with 24 capacity units; cost is 3 points per unit.
// A valid bid is an integer above cost, at most the ceiling, and the bot
// must still hold enough capacity. Lowest valid bid wins; seat 1 wins ties.
// The winner spends the capacity and earns bid minus cost.

export const ORDERS_PER_LEG = 30;
export const START_CAPACITY = 24;
export const COST_PER_UNIT = 3;

// --- deterministic randomness ---------------------------------------------
export function hashSeedText(text) {
  let h = 2166136261 >>> 0;
  const s = String(text);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function makeRng(seed) {
  let a = hashSeedText(seed) || 1;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function ordersForSeed(seed) {
  const rng = makeRng("orders:" + seed);
  const orders = [];
  for (let i = 0; i < ORDERS_PER_LEG; i++) {
    const size = 1 + Math.floor(rng() * 5); // 1..5 capacity units
    const ceiling = 8 + Math.floor(rng() * 21); // 8..28 points
    orders.push({ index: i + 1, size, ceiling, cost: size * COST_PER_UNIT });
  }
  return orders;
}

// --- the bot interface ------------------------------------------------------
// A bot is { id, name, blurb, bid(state) } where state is everything the
// bot may see: { orderIndex, ordersLeft, size, ceiling, cost, capacity,
// seat, seed }. bid returns an integer bid, or null to pass.
function clampBid(want, state) {
  if (state.capacity < state.size) return null;
  if (state.ceiling <= state.cost) return null;
  const bid = Math.max(state.cost + 1, Math.min(state.ceiling, Math.round(want)));
  return bid;
}

export const BOTS = [
  {
    id: "sprint",
    name: "Sprint",
    blurb: "Bids cost+1 and wins on volume; capacity is its only brake.",
    bid: (s) => clampBid(s.cost + 1, s),
  },
  {
    id: "marge",
    name: "Marge",
    blurb: "Asks for two thirds of the headroom; passes thin orders.",
    bid: (s) => {
      const headroom = s.ceiling - s.cost;
      if (headroom < 4) return null;
      return clampBid(s.cost + Math.ceil(headroom * 0.66), s);
    },
  },
  {
    id: "taktik",
    name: "Taktik",
    blurb: "Prices scarcity: dearer when capacity is tight against orders left.",
    bid: (s) => taktikBid(s, 0.45),
  },
  {
    id: "taktik2",
    name: "Taktik v2",
    blurb: "Taktik retuned: dearer bids, and passes thin early orders to save capacity.",
    bid: (s) => {
      const marginPerUnit = (s.ceiling - s.cost) / s.size;
      if (s.ordersLeft > 10 && marginPerUnit < 1.4) return null;
      return taktikBid(s, 0.68);
    },
  },
  {
    id: "zufall",
    name: "Zufall-fix",
    blurb: "Seeded pseudo-random bids; same seed, same night, every time.",
    bid: (s) => {
      const rng = makeRng("zufall:" + s.seed + ":" + s.seat + ":" + s.orderIndex);
      if (rng() < 0.15) return null;
      const span = s.ceiling - s.cost;
      return clampBid(s.cost + 1 + Math.floor(rng() * Math.max(1, span)), s);
    },
  },
  {
    id: "ledger",
    name: "Ledger",
    blurb: "Only hauls orders whose margin per unit clears its ledger line.",
    bid: (s) => {
      const marginPerUnit = (s.ceiling - s.cost) / s.size;
      if (marginPerUnit < 1.6) return null;
      return clampBid(s.cost + Math.ceil(s.size * 1.8), s);
    },
  },
  {
    id: "anchor",
    name: "Anchor",
    blurb: "Waits out the early board, then spends everything late.",
    bid: (s) => {
      if (s.ordersLeft > 12 && s.size < 4) return null;
      const late = s.ordersLeft <= 6;
      return clampBid(s.cost + (late ? 1 : 3), s);
    },
  },
];

function taktikBid(s, baseShare) {
  if (s.capacity < s.size || s.ceiling <= s.cost) return null;
  const pressure = s.capacity / Math.max(1, s.ordersLeft); // units per order left
  let share = baseShare;
  if (pressure < 0.6) share += 0.35; // scarce: charge for the space
  else if (pressure > 1.6) share -= 0.2; // plentiful: buy the win cheap
  if (s.capacity <= s.size + 2 && s.ordersLeft > 4) share += 0.2; // guard the tail
  if (s.seat === 2) share -= 0.05; // seat 2 loses ties, so shade down
  const headroom = s.ceiling - s.cost;
  return clampBid(s.cost + Math.max(1, Math.round(headroom * share)), s);
}

export function botById(id) {
  return BOTS.find((b) => b.id === id) || BOTS[0];
}

// --- running a duel ---------------------------------------------------------
export function isValidBid(bid, state) {
  return (
    Number.isInteger(bid) &&
    bid > state.cost &&
    bid <= state.ceiling &&
    state.capacity >= state.size
  );
}

function playLeg(orders, seat1Bot, seat2Bot, seed, leg) {
  const cap = { 1: START_CAPACITY, 2: START_CAPACITY };
  const score = { 1: 0, 2: 0 };
  const events = [];
  for (const order of orders) {
    const bids = {};
    for (const seat of [1, 2]) {
      const bot = seat === 1 ? seat1Bot : seat2Bot;
      const state = {
        orderIndex: order.index,
        ordersLeft: ORDERS_PER_LEG - order.index + 1,
        size: order.size,
        ceiling: order.ceiling,
        cost: order.cost,
        capacity: cap[seat],
        seat,
        seed,
      };
      let raw = null;
      try {
        raw = bot.bid(state);
      } catch {
        raw = null;
      }
      bids[seat] = isValidBid(raw, state) ? raw : null;
    }
    let winnerSeat = null;
    if (bids[1] !== null && bids[2] !== null) winnerSeat = bids[1] <= bids[2] ? 1 : 2;
    else if (bids[1] !== null) winnerSeat = 1;
    else if (bids[2] !== null) winnerSeat = 2;
    let earned = 0;
    if (winnerSeat !== null) {
      earned = bids[winnerSeat] - order.cost;
      cap[winnerSeat] -= order.size;
      score[winnerSeat] += earned;
    }
    events.push({
      leg,
      index: order.index,
      size: order.size,
      ceiling: order.ceiling,
      cost: order.cost,
      bidSeat1: bids[1],
      bidSeat2: bids[2],
      winnerSeat,
      earned,
      capSeat1: cap[1],
      capSeat2: cap[2],
      scoreSeat1: score[1],
      scoreSeat2: score[2],
      why: explainOrder(order, bids, winnerSeat),
    });
  }
  return { events, scoreSeat1: score[1], scoreSeat2: score[2] };
}

export function explainOrder(order, bids, winnerSeat) {
  const fmt = (b) => (b === null ? "pass" : String(b));
  if (winnerSeat === null) {
    if (order.ceiling <= order.cost)
      return `No valid bid exists: ceiling ${order.ceiling} is not above cost ${order.cost}.`;
    return `Both passed (${fmt(bids[1])} / ${fmt(bids[2])}); the order leaves empty.`;
  }
  const loser = winnerSeat === 1 ? 2 : 1;
  if (bids[loser] === null)
    return `Seat ${winnerSeat} bid ${bids[winnerSeat]} unopposed; seat ${loser} passed.`;
  if (bids[1] === bids[2])
    return `Equal bids at ${bids[1]}; fixed seat priority gives it to seat 1.`;
  return `Seat ${winnerSeat}'s ${bids[winnerSeat]} undercuts seat ${loser}'s ${bids[loser]}; lowest valid bid wins.`;
}

// Full duel: same orders twice, seats swapped. Returns a plain JSON log.
export function runDuel(botAId, botBId, seed) {
  const botA = botById(botAId);
  const botB = botById(botBId);
  const orders = ordersForSeed(seed);
  const leg1 = playLeg(orders, botA, botB, seed, 1); // A in seat 1
  const leg2 = playLeg(orders, botB, botA, seed, 2); // B in seat 1
  const totalA = leg1.scoreSeat1 + leg2.scoreSeat2;
  const totalB = leg1.scoreSeat2 + leg2.scoreSeat1;
  const log = {
    format: "botarena-night-freight/duel-log/v1",
    seed: String(seed),
    botA: botA.id,
    botB: botB.id,
    orders,
    legs: [leg1, leg2],
    totalA,
    totalB,
    winner: totalA === totalB ? "draw" : totalA > totalB ? botA.id : botB.id,
  };
  log.hash = hashDuelLog(log);
  return log;
}

// Short stable hash of the whole log (cyrb53, hex). Same duel, same hash.
export function hashDuelLog(log) {
  const text = JSON.stringify([log.seed, log.botA, log.botB, log.legs, log.totalA, log.totalB]);
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return ((h2 >>> 0).toString(16).padStart(8, "0") + (h1 >>> 0).toString(16).padStart(8, "0")).slice(0, 12);
}

// --- league & version lab ---------------------------------------------------
export function runRoundRobin(seeds = [11, 42, 97]) {
  const table = new Map(
    BOTS.map((b) => [b.id, { id: b.id, name: b.name, wins: 0, draws: 0, losses: 0, points: 0, scoreSum: 0, duels: 0 }])
  );
  for (let i = 0; i < BOTS.length; i++) {
    for (let j = i + 1; j < BOTS.length; j++) {
      for (const seed of seeds) {
        // runDuel already plays both seat orders on identical orders.
        const log = runDuel(BOTS[i].id, BOTS[j].id, seed);
        const a = table.get(BOTS[i].id);
        const b = table.get(BOTS[j].id);
        a.duels++; b.duels++;
        a.scoreSum += log.totalA; b.scoreSum += log.totalB;
        if (log.winner === "draw") {
          a.draws++; b.draws++; a.points += 1; b.points += 1;
        } else if (log.winner === BOTS[i].id) {
          a.wins++; b.losses++; a.points += 3;
        } else {
          b.wins++; a.losses++; b.points += 3;
        }
      }
    }
  }
  return [...table.values()]
    .map((row) => ({ ...row, avgScore: row.duels ? row.scoreSum / row.duels : 0 }))
    .sort((x, y) => y.points - x.points || y.avgScore - x.avgScore || x.name.localeCompare(y.name));
}

// Same three opponents, same seeds: where did version Y change the night?
export function compareBotVersions(versionXId, versionYId, opponentIds, seeds = [7, 42, 123]) {
  const rows = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  for (const oppId of opponentIds) {
    for (const seed of seeds) {
      const x = runDuel(versionXId, oppId, seed);
      const y = runDuel(versionYId, oppId, seed);
      totalX += x.totalA;
      totalY += y.totalA;
      rows.push({
        opponent: botById(oppId).name,
        seed: String(seed),
        scoreX: x.totalA,
        scoreY: y.totalA,
        oppScoreX: x.totalB,
        oppScoreY: y.totalB,
        delta: y.totalA - x.totalA,
      });
      for (let leg = 0; leg < 2; leg++) {
        for (let k = 0; k < ORDERS_PER_LEG; k++) {
          const ex = x.legs[leg].events[k];
          const ey = y.legs[leg].events[k];
          const xWon = (leg === 0 && ex.winnerSeat === 1) || (leg === 1 && ex.winnerSeat === 2);
          const yWon = (leg === 0 && ey.winnerSeat === 1) || (leg === 1 && ey.winnerSeat === 2);
          const xBid = leg === 0 ? ex.bidSeat1 : ex.bidSeat2;
          const yBid = leg === 0 ? ey.bidSeat1 : ey.bidSeat2;
          if (xWon !== yWon || xBid !== yBid) {
            changedOrders.push({
              opponent: botById(oppId).name,
              seed: String(seed),
              leg: leg + 1,
              index: ex.index,
              size: ex.size,
              ceiling: ex.ceiling,
              bidX: xBid,
              bidY: yBid,
              wonX: xWon,
              wonY: yWon,
            });
          }
        }
      }
    }
  }
  return { rows, changedOrders, totalX, totalY, delta: totalY - totalX };
}

// --- duel log export / import ------------------------------------------------
export function exportDuelLogJson(log) {
  return JSON.stringify(log, null, 2);
}

export function importDuelLogJson(text) {
  const log = JSON.parse(text);
  if (!log || log.format !== "botarena-night-freight/duel-log/v1")
    throw new Error("Not a BotArena Night Freight duel log.");
  if (!Array.isArray(log.legs) || log.legs.length !== 2)
    throw new Error("Duel log must carry exactly two legs.");
  const recomputed = hashDuelLog(log);
  if (log.hash && log.hash !== recomputed)
    throw new Error(`Hash mismatch: log says ${log.hash}, contents hash to ${recomputed}.`);
  log.hash = recomputed;
  return log;
}
