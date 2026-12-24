// BotArena Night Freight — screens: arena, replay, league, version lab, developer.
import {
  BOTS, botById, runDuel, runRoundRobin, compareBotVersions,
  exportDuelLogJson, importDuelLogJson, START_CAPACITY,
} from "./engine.js";

const $ = (id) => document.getElementById(id);
const fmtBid = (b) => (b === null ? "pass" : String(b));

// Flatten a duel log into 60 moments, resolving seats back to bot A / B.
function momentsOf(log) {
  const moments = [];
  let scoreA = 0, scoreB = 0;
  log.legs.forEach((leg, legIdx) => {
    for (const e of leg.events) {
      const aSeat = legIdx === 0 ? 1 : 2;
      const bidA = aSeat === 1 ? e.bidSeat1 : e.bidSeat2;
      const bidB = aSeat === 1 ? e.bidSeat2 : e.bidSeat1;
      const capA = aSeat === 1 ? e.capSeat1 : e.capSeat2;
      const capB = aSeat === 1 ? e.capSeat2 : e.capSeat1;
      if (e.winnerSeat === aSeat) scoreA += e.earned;
      else if (e.winnerSeat !== null) scoreB += e.earned;
      moments.push({
        leg: legIdx + 1, index: e.index, size: e.size, ceiling: e.ceiling,
        cost: e.cost, bidA, bidB, capA, capB, scoreA, scoreB,
        winner: e.winnerSeat === null ? null : e.winnerSeat === aSeat ? "A" : "B",
        earned: e.earned, why: e.why,
      });
    }
  });
  return moments;
}

function fillBotSelect(select, selectedId) {
  select.innerHTML = BOTS.map(
    (b) => `<option value="${b.id}"${b.id === selectedId ? " selected" : ""}>${b.name}</option>`
  ).join("");
}

// --- Arena -------------------------------------------------------------------
let duel = null;      // current duel log
let moments = [];     // flattened moments
let cursor = 0;       // moments shown so far (0..60)
let timer = null;

function renderBotCard(el, bot, side, score, capacity) {
  const pct = Math.round((capacity / START_CAPACITY) * 100);
  el.className = "bot-card " + side;
  el.innerHTML = `
    <h3>${bot.name}</h3>
    <p class="blurb">${bot.blurb}</p>
    <div class="big-score">${score}</div>
    <div class="cap-bar"><div class="cap-fill" style="width:${pct}%"></div></div>
    <div class="cap-label">capacity ${capacity} / ${START_CAPACITY} units</div>`;
}

function renderArena() {
  const botA = botById(duel.botA);
  const botB = botById(duel.botB);
  const shown = moments.slice(0, cursor);
  const last = shown[shown.length - 1];
  const scoreA = last ? last.scoreA : 0;
  const scoreB = last ? last.scoreB : 0;
  // Capacity resets each leg; show the current leg's remaining units.
  const capA = last ? last.capA : START_CAPACITY;
  const capB = last ? last.capB : START_CAPACITY;
  renderBotCard($("cardA"), botA, "a", scoreA, capA);
  renderBotCard($("cardB"), botB, "b", scoreB, capB);
  $("hashOut").textContent = duel.hash;
  const plate = $("momentCard");
  if (!last) {
    plate.innerHTML = `<div class="leg">Ready</div>
      <div class="order">${botA.name} vs ${botB.name}</div>
      <p class="why">Seed <b>${duel.seed}</b> · 30 orders, then the same 30 with seats swapped.
      Press play or step to open the first sealed bid.</p>`;
  } else {
    const winnerName = last.winner === "A" ? botA.name : last.winner === "B" ? botB.name : null;
    plate.innerHTML = `
      <div class="leg">Leg ${last.leg} of 2 · order ${last.index} / 30 · moment ${cursor} / 60</div>
      <div class="order">Size ${last.size} · ceiling ${last.ceiling} · cost ${last.cost}</div>
      <div class="bids"><span>${botA.name} <b>${fmtBid(last.bidA)}</b></span>
      <span>${botB.name} <b>${fmtBid(last.bidB)}</b></span></div>
      ${winnerName ? `<span class="winner-tag">${winnerName} hauls it · +${last.earned}</span>`
                   : `<span class="winner-tag">No haul</span>`}
      <p class="why">${last.why}</p>
      ${cursor === 60 ? `<p class="why"><b>Final: ${botA.name} ${duel.totalA} — ${duel.totalB} ${botB.name}</b>
        (${duel.winner === "draw" ? "draw" : botById(duel.winner).name + " wins the night"})</p>` : ""}`;
  }
  renderBoard();
}

function renderBoard() {
  const botA = botById(duel.botA);
  const botB = botById(duel.botB);
  let html = `<tr><th>Leg · order</th><th>Size</th><th>Ceiling</th><th>Cost</th>
    <th>${botA.name} bid</th><th>${botB.name} bid</th><th>Winner</th>
    <th>Cap A</th><th>Cap B</th><th>Score A–B</th></tr>`;
  moments.forEach((m, i) => {
    if (m.index === 1)
      html += `<tr class="leg-head"><td colspan="10">Leg ${m.leg} — ${m.leg === 1 ? botA.name : botB.name} holds seat 1 (wins ties)</td></tr>`;
    const seen = i < cursor;
    html += `<tr class="${i === cursor - 1 ? "current" : ""}">
      <td>${m.leg} · ${m.index}</td><td>${m.size}</td><td>${m.ceiling}</td><td>${m.cost}</td>
      <td>${seen ? fmtBid(m.bidA) : "·"}</td><td>${seen ? fmtBid(m.bidB) : "·"}</td>
      <td class="${seen && m.winner === "A" ? "win-a" : seen && m.winner === "B" ? "win-b" : ""}">
        ${seen ? (m.winner === "A" ? botA.name : m.winner === "B" ? botB.name : "—") : "sealed"}</td>
      <td>${seen ? m.capA : "·"}</td><td>${seen ? m.capB : "·"}</td>
      <td>${seen ? m.scoreA + "–" + m.scoreB : "·"}</td></tr>`;
  });
  $("boardTable").innerHTML = html;
}

function startDuel() {
  stopPlay();
  duel = runDuel($("botA").value, $("botB").value, $("seedInput").value || "42");
  moments = momentsOf(duel);
  cursor = 0;
  renderArena();
}
function stepForward() { if (cursor < 60) { cursor++; renderArena(); } if (cursor >= 60) stopPlay(); }
function stepBack() { stopPlay(); if (cursor > 0) { cursor--; renderArena(); } }
function stopPlay() {
  if (timer) clearInterval(timer);
  timer = null;
  $("playBtn").textContent = "▶ Play";
}
function togglePlay() {
  if (timer) { stopPlay(); return; }
  if (cursor >= 60) cursor = 0;
  $("playBtn").textContent = "⏸ Pause";
  timer = setInterval(stepForward, Number($("speedSel").value));
}

// --- Replay --------------------------------------------------------------------
let replayLog = null;
let replayMoments = [];
let replayCursor = 0;

function loadReplay(log) {
  replayLog = log;
  replayMoments = momentsOf(log);
  replayCursor = Math.min(17, replayMoments.length);
  $("replayRange").max = replayMoments.length;
  $("replayRange").value = replayCursor;
  renderReplay();
}
function renderReplay() {
  const botA = botById(replayLog.botA);
  const botB = botById(replayLog.botB);
  const m = replayMoments[replayCursor - 1];
  $("replayPlate").innerHTML = `
    <div>Replay · ${botA.name} vs ${botB.name} · seed <span class="seed-big">${replayLog.seed}</span></div>
    <div>duel-log hash <span class="hash-big">${replayLog.hash}</span></div>
    ${m ? `<p>Leg ${m.leg}, order ${m.index}/30 — size ${m.size}, ceiling ${m.ceiling}, cost ${m.cost}.
      ${botA.name} bid <b>${fmtBid(m.bidA)}</b>, ${botB.name} bid <b>${fmtBid(m.bidB)}</b>.
      ${m.why} Running score ${m.scoreA}–${m.scoreB}, capacity ${m.capA} vs ${m.capB}.</p>`
        : "<p>Step forward to open the first order.</p>"}
    <p class="note">Final ${replayLog.totalA}–${replayLog.totalB}. Re-running seed ${replayLog.seed}
    with these bots reproduces this log and hash exactly.</p>`;
  $("replayWhy").innerHTML = replayMoments
    .map((mm, i) => `<li class="${i === replayCursor - 1 ? "current" : ""}">
      Leg ${mm.leg} #${mm.index}: ${mm.why}</li>`)
    .join("");
}

// --- League ----------------------------------------------------------------------
function renderLeague() {
  const rows = runRoundRobin([11, 42, 97]);
  const maxPoints = Math.max(...rows.map((r) => r.points), 1);
  $("leagueTable").innerHTML =
    `<tr><th>#</th><th>Bot</th><th>W</th><th>D</th><th>L</th><th>League pts</th><th></th><th>Avg score</th></tr>` +
    rows.map((r, i) => `<tr><td>${i + 1}</td><td><b>${r.name}</b></td><td>${r.wins}</td>
      <td>${r.draws}</td><td>${r.losses}</td><td><b>${r.points}</b></td>
      <td style="text-align:left"><span style="display:inline-block;height:10px;border-radius:5px;
        background:var(--amber);width:${Math.round((r.points / maxPoints) * 160)}px"></span></td>
      <td>${r.avgScore.toFixed(1)}</td></tr>`).join("");
}

// --- Version lab -------------------------------------------------------------------
function renderCompare() {
  const xId = $("versionX").value;
  const yId = $("versionY").value;
  const result = compareBotVersions(xId, yId, ["sprint", "marge", "zufall"], [7, 42, 123]);
  const xName = botById(xId).name;
  const yName = botById(yId).name;
  $("compareSummary").innerHTML = `
    <h2>${xName} → ${yName}: ${result.delta >= 0 ? "+" : ""}${result.delta} points over 9 identical nights</h2>
    <p class="note">${xName} scored ${result.totalX} in total, ${yName} scored ${result.totalY},
    against the same three opponents on the same seeds. ${result.changedOrders.length} individual
    orders changed bid or winner.</p>
    <div class="board-wrap"><table>
      <tr><th>Opponent</th><th>Seed</th><th>${xName}</th><th>${yName}</th><th>Delta</th></tr>
      ${result.rows.map((r) => `<tr><td>${r.opponent}</td><td>${r.seed}</td><td>${r.scoreX}</td>
        <td>${r.scoreY}</td><td class="${r.delta >= 0 ? "delta-up" : "delta-down"}">${r.delta >= 0 ? "+" : ""}${r.delta}</td></tr>`).join("")}
    </table></div>`;
  $("changedTable").innerHTML =
    `<tr><th>Opponent</th><th>Seed</th><th>Leg · order</th><th>Size</th><th>Ceiling</th>
     <th>${xName} bid</th><th>${yName} bid</th><th>Outcome change</th></tr>` +
    result.changedOrders.slice(0, 60).map((c) => `<tr><td>${c.opponent}</td><td>${c.seed}</td>
      <td>${c.leg} · ${c.index}</td><td>${c.size}</td><td>${c.ceiling}</td>
      <td>${fmtBid(c.bidX)}</td><td>${fmtBid(c.bidY)}</td>
      <td>${c.wonX === c.wonY ? "same winner, new price" : c.wonY ? "now wins it" : "now loses it"}</td></tr>`).join("");
}

// --- Developer: export / import ------------------------------------------------------
function wireDeveloper() {
  $("botList").innerHTML = BOTS.map((b) => `<li><b>${b.name}</b> — ${b.blurb}</li>`).join("");
  $("exportBtn").addEventListener("click", () => {
    $("logBox").value = exportDuelLogJson(duel);
    $("logStatus").textContent = `Exported seed ${duel.seed}, hash ${duel.hash}.`;
  });
  $("importBtn").addEventListener("click", () => {
    try {
      const log = importDuelLogJson($("logBox").value);
      duel = log;
      moments = momentsOf(log);
      cursor = 60;
      $("seedInput").value = log.seed;
      fillBotSelect($("botA"), log.botA);
      fillBotSelect($("botB"), log.botB);
      renderArena();
      loadReplay(log);
      $("logStatus").textContent = `Imported and hash-verified: ${log.hash}. Arena and replay now show it.`;
    } catch (err) {
      $("logStatus").textContent = "Import refused: " + err.message;
    }
  });
}

// --- wiring ---------------------------------------------------------------------------
function init() {
  fillBotSelect($("botA"), "taktik");
  fillBotSelect($("botB"), "sprint");
  fillBotSelect($("replayBotA"), "taktik");
  fillBotSelect($("replayBotB"), "sprint");
  fillBotSelect($("versionX"), "taktik");
  fillBotSelect($("versionY"), "taktik2");
  document.querySelectorAll(".tabs button").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("active", b === btn));
      document.querySelectorAll(".panel").forEach((p) =>
        p.classList.toggle("active", p.id === "tab-" + btn.dataset.tab));
    });
  });
  $("newDuelBtn").addEventListener("click", startDuel);
  $("stepBtn").addEventListener("click", stepForward);
  $("backBtn").addEventListener("click", stepBack);
  $("playBtn").addEventListener("click", togglePlay);
  $("replayLoadBtn").addEventListener("click", () =>
    loadReplay(runDuel($("replayBotA").value, $("replayBotB").value, $("replaySeed").value || "42")));
  $("replayStepBtn").addEventListener("click", () => {
    replayCursor = Math.min(60, replayCursor + 1);
    $("replayRange").value = replayCursor;
    renderReplay();
  });
  $("replayBackBtn").addEventListener("click", () => {
    replayCursor = Math.max(0, replayCursor - 1);
    $("replayRange").value = replayCursor;
    renderReplay();
  });
  $("replayRange").addEventListener("input", (e) => {
    replayCursor = Number(e.target.value);
    renderReplay();
  });
  $("compareBtn").addEventListener("click", renderCompare);
  wireDeveloper();
  startDuel();
  cursor = 23; // open mid-duel so the board is alive on first paint
  renderArena();
  loadReplay(duel);
  renderLeague();
  renderCompare();
}
init();
