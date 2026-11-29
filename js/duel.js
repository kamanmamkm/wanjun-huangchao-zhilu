/**
 * 同窗對決。
 * 房號已包含種子同範圍，兩部電話各自抽到同一份選擇題。
 * 現有 Google 試算表的 keep／recall 只用來交換成績；接唔上就交換戰報碼。
 * 雲端房列在「存檔」表，學號以 Z 開頭，唔會寫入史績榜。
 */
import {
  DUEL_LEN,
  DUEL_LIMIT_MS,
  DUEL_XP_ONCE,
  canUseRank,
  contentRank,
  countCorrect,
  createRoomCode,
  formatRoomCode,
  judgeDuel,
  packSlip,
  paperFromCode,
  rankDetail,
  rankTitle,
  unpackSlip,
} from "./data/duel.js?v=rad180";
import { getCloudUrl } from "./data/cloud.js?v=rad180";
import { getSharedBlob, probeCloudAction, putSharedBlob } from "./cloud.js?v=rad180";
import { updateUser } from "./storage.js?v=rad180";

const ROOM_SECRET = "duel-room-v1";

let roomSupport = null;

async function roomsSupported() {
  if (roomSupport != null) return roomSupport;
  if (!getCloudUrl()) {
    roomSupport = false;
    return false;
  }
  try {
    const data = await probeCloudAction({ action: "keep", u: "ZPING" });
    roomSupport = !(data && data.error === "unknown");
  } catch {
    roomSupport = false;
  }
  return roomSupport;
}

let clockHandle = 0;
let pollHandle = 0;
let pollGen = 0;
let cloudBusy = false;

export function pauseDuelTimers() {
  window.clearInterval(clockHandle);
  window.clearInterval(pollHandle);
  clockHandle = 0;
  pollHandle = 0;
  pollGen += 1;
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function playerName(user) {
  const name = String(user?.heroName || "").trim();
  return (name || user?.username || "同窗").slice(0, 8);
}

function meOf(user) {
  return {
    id: String(user?.username || "").toUpperCase(),
    name: playerName(user),
    year: user?.formYear || "",
  };
}

function blankDuel(user) {
  return {
    phase: "lobby",
    rank: contentRank(user?.formYear),
    code: "",
    paper: [],
    index: 0,
    picks: [],
    startedAt: 0,
    mine: null,
    xpGain: 0,
    joinDraft: "",
    slipDraft: "",
    error: "",
    lastVerdict: "",
    theirs: null,
    cloud: getCloudUrl() ? "wait" : "off",
    cloudNote: "",
    cloudSig: "",
    room: null,
    role: "",
  };
}

function ensureDuel(user, state) {
  if (!state.duel) state.duel = blankDuel(user);
  return state.duel;
}

function fmtClock(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function fmtSec(ms) {
  return `${Math.max(0, Math.round(Number(ms) / 1000))} 秒`;
}

function roomKey(code) {
  return `Z${code}`.slice(0, 16);
}

function cleanResult(raw) {
  if (!raw || typeof raw !== "object") return null;
  const correct = Number(raw.correct);
  const ms = Number(raw.ms);
  if (!Number.isInteger(correct) || correct < 0 || correct > DUEL_LEN) return null;
  if (!Number.isFinite(ms) || ms < 0 || ms > DUEL_LIMIT_MS + 2000) return null;
  return { correct, ms };
}

function emptyRoom(code) {
  return {
    kind: "duel",
    code,
    host: "",
    hostName: "",
    hostYear: "",
    guest: "",
    guestName: "",
    guestYear: "",
    hostResult: null,
    guestResult: null,
    at: 0,
  };
}

function applyPatch(prev, me, patch) {
  const room = prev && prev.kind === "duel" && prev.code === patch.code ? { ...prev } : emptyRoom(patch.code);
  if (patch.claim === "host" && (!room.host || room.host === me.id)) {
    room.host = me.id;
    room.hostName = me.name;
    room.hostYear = me.year;
  }
  if (patch.claim === "guest" && (!room.guest || room.guest === me.id)) {
    room.guest = me.id;
    room.guestName = me.name;
    room.guestYear = me.year;
  }
  if (patch.result) {
    const clean = cleanResult(patch.result);
    if (clean && room.host === me.id) room.hostResult = clean;
    else if (clean && room.guest === me.id) room.guestResult = clean;
  }
  room.at = Date.now();
  return room;
}

async function loadRoom(code) {
  if (!getCloudUrl()) return { ok: false, reason: "off" };
  try {
    const data = await getSharedBlob(roomKey(code), ROOM_SECRET);
    if (!data || data.kind !== "duel" || data.code !== code) return { ok: false, reason: "miss" };
    return { ok: true, room: data };
  } catch (ex) {
    const msg = ex?.message || "";
    if (msg === "missing") return { ok: false, reason: "miss" };
    return { ok: false, reason: "fail" };
  }
}

async function saveRoom(code, room) {
  if (!getCloudUrl()) return { ok: false, reason: "off" };
  try {
    await putSharedBlob(roomKey(code), ROOM_SECRET, room);
    return { ok: true };
  } catch {
    return { ok: false, reason: "fail" };
  }
}

async function claimSeat(code, me, role) {
  if (!getCloudUrl()) return { cloud: "off" };
  if (!(await roomsSupported())) return { cloud: "old" };
  for (let i = 0; i < 3; i++) {
    const loaded = await loadRoom(code);
    if (loaded.reason === "fail") return { cloud: "fail" };
    const prev = loaded.ok ? loaded.room : null;
    if (role === "host" && prev?.host && prev.host !== me.id) return { cloud: "busy", room: prev };
    if (role === "guest" && prev?.host === me.id) return { cloud: "live", room: prev, self: true };
    if (role === "guest" && prev?.guest && prev.guest !== me.id) return { cloud: "busy", room: prev };
    const room = applyPatch(prev, me, { code, claim: role });
    const saved = await saveRoom(code, room);
    if (!saved.ok) return { cloud: "fail" };
    const check = await loadRoom(code);
    if (!check.ok) continue;
    const slot = role === "host" ? check.room.host : check.room.guest;
    if (slot === me.id) return { cloud: "live", room: check.room };
  }
  return { cloud: "fail" };
}

async function pushResult(code, me, result) {
  if (!getCloudUrl() || !(await roomsSupported())) return null;
  for (let i = 0; i < 3; i++) {
    const loaded = await loadRoom(code);
    if (!loaded.ok && loaded.reason === "fail") return null;
    const prev = loaded.ok ? loaded.room : null;
    const room = applyPatch(prev, me, { code, result });
    if (room.host !== me.id && room.guest !== me.id) return room;
    const saved = await saveRoom(code, room);
    if (!saved.ok) return null;
    const check = await loadRoom(code);
    if (!check.ok) continue;
    const mine = check.room.host === me.id ? check.room.hostResult : check.room.guestResult;
    if (mine && mine.correct === result.correct) return check.room;
  }
  return null;
}

function opponentFrom(room, meId) {
  if (!room) return null;
  if (room.host === meId) {
    const result = cleanResult(room.guestResult);
    return result ? { ...result, name: room.guestName || "同窗" } : null;
  }
  if (room.guest === meId) {
    const result = cleanResult(room.hostResult);
    return result ? { ...result, name: room.hostName || "同窗" } : null;
  }
  return null;
}

function cloudLine(d) {
  if (d.cloud === "off") return "呢部機未設定雲端。打完交換戰報碼，一樣可以對結果。";
  if (d.cloud === "old") return "雲端腳本未有自動對結果。交換戰報碼就可以。老師更新試算表腳本之後，打完會自動對到。";
  if (d.cloud === "fail") return "雲端暫時接唔上。打完交換戰報碼，一樣可以對結果。";
  if (d.cloud === "busy") return "雲端房已有另一位同窗。你仍可答同一份卷，打完用戰報碼對結果。";
  if (d.cloud === "live") return "雲端已接通。同窗打完會自動對到結果。";
  return "雲端對緊房。就算未接通，交換戰報碼都可以對結果。";
}

function seenIds(user) {
  const seen = user?.progress?.duel?.seen;
  return Array.isArray(seen) ? seen : [];
}

function settleXp(user, paper, mine) {
  let gained = 0;
  updateUser((u) => {
    u.progress = u.progress || {};
    const prev = u.progress.duel || {};
    const seen = [...(Array.isArray(prev.seen) ? prev.seen : []), ...paper.map((q) => q.id)].slice(-24);
    const next = {
      xp: prev.xp ? 1 : 0,
      played: (Number(prev.played) || 0) + 1,
      seen,
      last: {
        code: mine.code,
        correct: mine.correct,
        ms: mine.ms,
        at: Date.now(),
      },
    };
    if (!next.xp) {
      next.xp = 1;
      u.xp = Math.max(0, (Number(u.xp) || 0) + DUEL_XP_ONCE);
      gained = DUEL_XP_ONCE;
    }
    u.progress.duel = next;
    const line = `同窗對決答對 ${mine.correct}／${DUEL_LEN}`;
    u.progress.recent = [line, ...(u.progress.recent || [])].slice(0, 8);
  });
  return gained;
}

function openPaper(d, packed, role) {
  d.code = packed.code;
  d.paper = packed.paper;
  d.rank = packed.rank;
  d.role = role;
  d.phase = "lobby";
  d.index = 0;
  d.picks = packed.paper.map(() => null);
  d.startedAt = 0;
  d.mine = null;
  d.theirs = null;
  d.xpGain = 0;
  d.error = "";
  d.room = null;
}

function startPlay(d) {
  d.phase = "play";
  d.index = 0;
  d.picks = d.paper.map(() => null);
  d.startedAt = Date.now();
  d.mine = null;
  d.error = "";
}

function finishPlay(user, d) {
  if (d.phase !== "play") return;
  const elapsed = Math.min(DUEL_LIMIT_MS, Math.max(0, Date.now() - d.startedAt));
  const correct = countCorrect(d.paper, d.picks);
  d.mine = { correct, ms: elapsed, code: d.code };
  d.xpGain = settleXp(user, d.paper, d.mine);
  d.phase = "result";
  d.error = "";
}

function winnerWord(kind) {
  if (kind === "a") return "你勝";
  if (kind === "b") return "同窗勝";
  if (kind === "draw") return "打和";
  return "未有同窗成績";
}

function renderLobby(user, d) {
  const maxRank = contentRank(user?.formYear);
  const ranks = [1, 2, 3]
    .map((rank) => {
      const open = rank <= maxRank;
      return `<button type="button" class="chip ${d.rank === rank ? "active" : ""}" data-duel-rank="${rank}" ${open ? "" : "disabled"}>${rankTitle(rank)}</button>`;
    })
    .join("");
  const last = user?.progress?.duel?.last;
  const lastBlock =
    last?.code && paperFromCode(last.code)
      ? `<div class="edict" data-duel-last="1">
          <p class="eyebrow">上一局</p>
          <p>房號 ${esc(formatRoomCode(last.code))} · 你答對 ${esc(last.correct)}／${DUEL_LEN} · 用時 ${esc(fmtSec(last.ms))}</p>
          <p>你的戰報碼 <strong data-duel-last-slip="1">${esc(packSlip(last.code, last.correct, last.ms))}</strong></p>
          <label>貼上同窗戰報碼
            <input id="duel-last-slip" maxlength="6" autocomplete="off" spellcheck="false" value="${esc(d.slipDraft)}" />
          </label>
          <button type="button" class="btn" id="duel-last-judge">對上一局</button>
          <p class="form-error" data-duel-last-error="1"></p>
          <p data-duel-last-out="1">${esc(d.lastVerdict || "")}</p>
        </div>`
      : "";
  const share = d.code
    ? `<div class="edict">
        <p class="eyebrow">房號 · ${esc(rankTitle(d.rank))}（${esc(rankDetail(d.rank))}）</p>
        <p class="duel-code" data-duel-code="1">${esc(formatRoomCode(d.code))}</p>
        <p>讀俾同窗，或者佢自己輸入。橫線後面第一個數字係範圍：1 中一、2 中二、3 中三。</p>
        <p>${esc(cloudLine(d))}</p>
        <p data-duel-presence="1">${presenceLine(d, user)}</p>
        <div class="row-actions">
          <button type="button" class="btn" id="duel-start">開始答題</button>
          <button type="button" class="btn ghost" id="duel-reset">改範圍，重開</button>
        </div>
      </div>`
    : "";
  return `<section class="panel panel-paper" data-duel-root="1" data-duel-phase="lobby">
    <p class="eyebrow">玩</p>
    <h2>同窗對決</h2>
    <p class="lead">兩個學號，同一份卷。限時之內，比邊個答得又準又快。每人用自己的帳號，唔使共用登入。</p>
    <p class="muted">${DUEL_LEN} 題選擇，全卷限時 ${fmtClock(DUEL_LIMIT_MS)}。兩人年級不同，請用較低嗰級，咁兩邊都唔會見到超出自己年級的題。</p>
    <div class="toolbar" aria-label="題目範圍">${ranks}</div>
    <div class="row-actions">
      <button type="button" class="btn" id="duel-create">開新局</button>
    </div>
    ${share}
    <form id="duel-join" class="form-grid">
      <label>有房號？加入
        <input id="duel-join-code" maxlength="8" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="例如 K7NP-2Q" value="${esc(d.joinDraft)}" />
      </label>
      <button type="submit" class="btn">加入</button>
      <p class="form-error" data-duel-error="1">${esc(d.error)}</p>
    </form>
    ${lastBlock}
    <div class="row-actions">
      <button type="button" class="btn ghost" data-goto="home">返回行旅</button>
    </div>
  </section>`;
}

function presenceLine(d, user) {
  const room = d.room;
  const me = meOf(user).id;
  if (!room) return "";
  if (room.host === me && room.guest) return `同窗 ${room.guestName || room.guest} 已入房。`;
  if (room.guest === me && room.host) return `房主 ${room.hostName || room.host} 已在房。`;
  return "";
}

function renderPlay(d) {
  const q = d.paper[d.index];
  const remain = Math.max(0, DUEL_LIMIT_MS - (Date.now() - d.startedAt));
  const low = remain <= 15000 ? " is-low" : "";
  const dots = d.paper
    .map((_, i) => {
      const on = i === d.index ? " active" : "";
      const done = d.picks[i] != null ? " is-on" : "";
      return `<button type="button" class="chip${on}${done}" data-duel-jump="${i}">${i + 1}</button>`;
    })
    .join("");
  const options = q.options
    .map((text, i) => {
      const picked = d.picks[d.index] === i ? " picked" : "";
      return `<button type="button" class="option${picked}" data-duel-pick="${i}">${String.fromCharCode(65 + i)}. ${esc(text)}</button>`;
    })
    .join("");
  const last = d.index >= d.paper.length - 1;
  return `<section class="panel panel-paper" data-duel-root="1" data-duel-phase="play" data-duel-ids="${esc(d.paper.map((item) => item.id).join(","))}">
    <div class="duel-clock${low}" aria-live="polite">
      <span>全卷限時</span>
      <strong id="duel-clock">${fmtClock(remain)}</strong>
    </div>
    <p class="eyebrow">第 ${d.index + 1}／${d.paper.length} 題 · ${esc(q.grade)} · ${esc(q.topic)}</p>
    <div class="duel-dots">${dots}</div>
    <div class="question-box">
      <div class="q-text">${esc(q.q)}</div>
      <div class="options">${options}</div>
    </div>
    <p class="muted">未答的題會計錯。揀完可以改，時鐘唔會停。</p>
    <div class="row-actions">
      ${last ? `<button type="button" class="btn" id="duel-submit">交卷</button>` : `<button type="button" class="btn" id="duel-next">下一題</button>`}
      <button type="button" class="btn ghost" data-goto="home">離開</button>
    </div>
  </section>`;
}

function renderResult(user, d) {
  const mine = d.mine;
  const opp = opponentFrom(d.room, meOf(user).id);
  const shownOpp = opp || d.theirs || null;
  const kind = shownOpp ? judgeDuel(mine, shownOpp) : "";
  const verdict = winnerWord(kind === "a" ? "a" : kind === "b" ? "b" : kind);
  const winnerAttr = kind === "a" ? "you" : kind === "b" ? "them" : kind === "draw" ? "draw" : "wait";
  const xpLine =
    d.xpGain > 0
      ? `首次完成，經驗 +${d.xpGain}。再戰唔會再加。`
      : "呢局係重玩，經驗唔會再加。";
  const review = d.paper
    .map((q, i) => {
      const pick = d.picks[i];
      const ok = pick === q.answer;
      return `<li class="${ok ? "ok" : "no"}">
        <p><span>${ok ? "✓" : "✗"}</span> ${esc(q.q)}</p>
        <p class="muted">你揀：${pick == null ? "未答" : esc(q.options[pick])}。正解：${esc(q.options[q.answer])}。${esc(q.explain)}</p>
      </li>`;
    })
    .join("");
  return `<section class="panel panel-paper" data-duel-root="1" data-duel-phase="result" data-duel-ids="${esc(d.paper.map((item) => item.id).join(","))}" data-duel-correct="${mine.correct}" data-duel-ms="${mine.ms}" data-duel-winner="${winnerAttr}">
    <p class="eyebrow">同窗對決 · ${esc(formatRoomCode(d.code))}</p>
    <h2 class="duel-banner" data-duel-verdict="1">${esc(verdict)}</h2>
    <p>準繩先決，用時其次。相差一秒以內當作打和。</p>
    <div class="duel-score">
      <article>
        <p class="eyebrow">你 · ${esc(playerName(user))}</p>
        <p>答對 <strong>${mine.correct}／${DUEL_LEN}</strong></p>
        <p>用時 <strong>${esc(fmtSec(mine.ms))}</strong></p>
      </article>
      <article>
        <p class="eyebrow">${esc(shownOpp?.name || "同窗")}</p>
        <p>答對 <strong>${shownOpp ? `${shownOpp.correct}／${DUEL_LEN}` : "—"}</strong></p>
        <p>用時 <strong>${shownOpp ? esc(fmtSec(shownOpp.ms)) : "—"}</strong></p>
      </article>
    </div>
    <p data-duel-xp="1">${esc(xpLine)}</p>
    <p>你的戰報碼 <strong class="duel-code" data-duel-slip="1">${esc(packSlip(d.code, mine.correct, mine.ms))}</strong></p>
    <p class="muted">${esc(cloudLine(d))}</p>
    <form id="duel-slip-form" class="form-grid">
      <label>貼上同窗的戰報碼
        <input id="duel-slip" maxlength="6" autocomplete="off" spellcheck="false" value="${esc(d.slipDraft)}" />
      </label>
      <button type="submit" class="btn">對結果</button>
      <p class="form-error" data-duel-error="1">${esc(d.error)}</p>
    </form>
    <ul class="duel-review">${review}</ul>
    <div class="row-actions">
      <button type="button" class="btn" id="duel-again">再戰一局</button>
      <button type="button" class="btn ghost" data-goto="home">返回行旅</button>
    </div>
  </section>`;
}

export function renderDuel(user, state) {
  const d = ensureDuel(user, state);
  if (d.phase === "play" && d.paper[d.index]) return renderPlay(d);
  if (d.phase === "result" && d.mine) return renderResult(user, d);
  return renderLobby(user, d);
}

function noteCloud(d, cloud) {
  d.cloud = cloud;
  d.cloudNote = cloudLine(d);
}

async function refreshCloud(user, ctx, gen) {
  const d = ctx.state.duel;
  if (!d?.code || gen !== pollGen || cloudBusy || d.cloud === "old" || d.cloud === "off") return;
  if (!getCloudUrl()) {
    noteCloud(d, "off");
    return;
  }
  cloudBusy = true;
  try {
    const loaded = await loadRoom(d.code);
    if (gen !== pollGen || ctx.state.duel !== d) return;
    if (!loaded.ok) {
      if (d.cloud === "busy") return;
      const next = loaded.reason === "off" ? "off" : "fail";
      if (d.cloud === next) return;
      noteCloud(d, next);
      if (d.phase !== "play" && gen === pollGen) ctx.render();
      return;
    }
    d.room = loaded.room;
    if (d.cloud !== "busy") noteCloud(d, "live");
    const opp = opponentFrom(loaded.room, meOf(user).id);
    if (opp) d.theirs = opp;
    const sig = JSON.stringify({
      host: loaded.room.host || "",
      guest: loaded.room.guest || "",
      hostResult: loaded.room.hostResult || null,
      guestResult: loaded.room.guestResult || null,
      cloud: d.cloud,
    });
    if (sig === d.cloudSig) return;
    d.cloudSig = sig;
    if (d.phase === "play") return;
    if (document.activeElement && /duel-slip|duel-join-code|duel-last-slip/.test(document.activeElement.id || "")) return;
    ctx.render();
  } finally {
    cloudBusy = false;
  }
}

export function bindDuel(user, ctx) {
  const gen = ++pollGen;
  window.clearInterval(clockHandle);
  window.clearInterval(pollHandle);
  clockHandle = 0;
  pollHandle = 0;
  const d = ensureDuel(user, ctx.state);
  if (d.phase === "play") {
    const remain = DUEL_LIMIT_MS - (Date.now() - d.startedAt);
    if (remain <= 0) {
      finishPlay(user, d);
      ctx.toast("時間到");
      ctx.render();
      return;
    }
    clockHandle = window.setInterval(() => {
      if (gen !== pollGen) return;
      const left = DUEL_LIMIT_MS - (Date.now() - d.startedAt);
      const el = document.getElementById("duel-clock");
      if (el) {
        el.textContent = fmtClock(Math.max(0, left));
        el.parentElement?.classList.toggle("is-low", left <= 15000);
      }
      if (left <= 0) {
        window.clearInterval(clockHandle);
        finishPlay(user, d);
        ctx.toast("時間到");
        void publishMine(user, ctx);
        ctx.render();
      }
    }, 250);
  }
  if (d.code && d.cloud !== "old" && d.cloud !== "off" && (d.phase === "lobby" || d.phase === "result")) {
    void refreshCloud(user, ctx, gen);
    pollHandle = window.setInterval(() => {
      void refreshCloud(user, ctx, gen);
    }, 3000);
  }

  document.querySelectorAll("[data-duel-rank]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const rank = Number(btn.dataset.duelRank);
      if (!canUseRank(user.formYear, rank) || btn.disabled) return;
      d.rank = rank;
      d.error = "";
      ctx.render();
    });
  });

  document.getElementById("duel-create")?.addEventListener("click", () => {
    if (!canUseRank(user.formYear, d.rank)) {
      d.error = "呢個範圍超過你的年級。";
      ctx.render();
      return;
    }
    const code = createRoomCode(d.rank, seenIds(user));
    const packed = paperFromCode(code);
    if (!packed) {
      d.error = "題目暫時抽唔到，請再試。";
      ctx.render();
      return;
    }
    openPaper(d, packed, "host");
    noteCloud(d, getCloudUrl() ? "wait" : "off");
    ctx.render();
    void claimSeat(code, meOf(user), "host").then((res) => {
      if (ctx.state.duel !== d || d.code !== code) return;
      noteCloud(d, res.cloud);
      if (res.room) d.room = res.room;
      ctx.render();
    });
  });

  document.getElementById("duel-reset")?.addEventListener("click", () => {
    const rank = d.rank;
    ctx.state.duel = blankDuel(user);
    ctx.state.duel.rank = rank;
    ctx.render();
  });

  document.getElementById("duel-start")?.addEventListener("click", () => {
    if (!d.paper.length) return;
    startPlay(d);
    ctx.render();
  });

  document.getElementById("duel-join")?.addEventListener("submit", (e) => {
    e.preventDefault();
    const draft = document.getElementById("duel-join-code")?.value || d.joinDraft;
    d.joinDraft = draft;
    const packed = paperFromCode(draft);
    if (!packed) {
      d.error = "房號唔啱，請再對一次。";
      ctx.render();
      return;
    }
    if (!canUseRank(user.formYear, packed.rank)) {
      d.error = `呢組題係${rankTitle(packed.rank)}，超過你的年級。請同窗改開${rankTitle(contentRank(user.formYear))}。`;
      ctx.render();
      return;
    }
    if (String(user.username).toUpperCase() && d.role === "host" && d.code === packed.code) {
      d.error = "";
      ctx.render();
      return;
    }
    openPaper(d, packed, "guest");
    noteCloud(d, getCloudUrl() ? "wait" : "off");
    ctx.render();
    void claimSeat(packed.code, meOf(user), "guest").then((res) => {
      if (ctx.state.duel !== d || d.code !== packed.code) return;
      if (res.self) d.role = "host";
      noteCloud(d, res.cloud);
      if (res.room) d.room = res.room;
      ctx.render();
    });
  });

  document.getElementById("duel-join-code")?.addEventListener("input", (e) => {
    d.joinDraft = e.target.value;
  });

  document.querySelectorAll("[data-duel-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (d.phase !== "play") return;
      d.picks[d.index] = Number(btn.dataset.duelPick);
      ctx.render();
    });
  });
  document.querySelectorAll("[data-duel-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (d.phase !== "play") return;
      d.index = Number(btn.dataset.duelJump);
      ctx.render();
    });
  });
  document.getElementById("duel-next")?.addEventListener("click", () => {
    if (d.index < d.paper.length - 1) d.index += 1;
    ctx.render();
  });
  document.getElementById("duel-submit")?.addEventListener("click", () => {
    finishPlay(user, d);
    ctx.render();
    void publishMine(user, ctx);
  });

  document.getElementById("duel-slip-form")?.addEventListener("submit", (e) => {
    e.preventDefault();
    applySlip(d, d.code, document.getElementById("duel-slip")?.value || "");
    ctx.render();
  });
  document.getElementById("duel-slip")?.addEventListener("input", (e) => {
    d.slipDraft = e.target.value;
  });

  document.getElementById("duel-last-judge")?.addEventListener("click", () => {
    const last = user?.progress?.duel?.last;
    if (!last?.code) return;
    const input = document.getElementById("duel-last-slip");
    const slip = unpackSlip(last.code, input?.value || "");
    const out = document.querySelector("[data-duel-last-out]");
    const err = document.querySelector("[data-duel-last-error]");
    if (!slip) {
      d.lastVerdict = "";
      if (out) out.textContent = "";
      if (err) err.textContent = "戰報碼唔啱，請再對一次。";
      return;
    }
    const kind = judgeDuel({ correct: Number(last.correct) || 0, ms: Number(last.ms) || 0 }, slip);
    const word = kind === "a" ? "你勝" : kind === "b" ? "同窗勝" : "打和";
    d.lastVerdict = `${word}。同窗答對 ${slip.correct}／${DUEL_LEN}，用時 ${fmtSec(slip.ms)}。`;
    if (out) out.textContent = d.lastVerdict;
    if (err) err.textContent = "";
  });

  document.getElementById("duel-again")?.addEventListener("click", () => {
    const rank = contentRank(user?.formYear);
    ctx.state.duel = blankDuel(user);
    ctx.state.duel.rank = rank;
    ctx.render();
  });
}

function applySlip(d, code, raw) {
  d.slipDraft = raw;
  const slip = unpackSlip(code, raw);
  if (!slip) {
    d.error = "戰報碼唔啱，請再對一次。";
    return;
  }
  d.error = "";
  d.theirs = { correct: slip.correct, ms: slip.ms, name: d.theirs?.name || "同窗" };
}

async function publishMine(user, ctx) {
  const d = ctx.state.duel;
  if (!d?.mine || !d.code) return;
  const me = meOf(user);
  const room = await pushResult(d.code, me, { correct: d.mine.correct, ms: d.mine.ms });
  if (ctx.state.duel !== d) return;
  if (!room) {
    if (d.cloud !== "off") noteCloud(d, getCloudUrl() ? "fail" : "off");
  } else {
    d.room = room;
    noteCloud(d, "live");
    const opp = opponentFrom(room, me.id);
    if (opp) d.theirs = opp;
  }
  if (d.phase === "result") ctx.render();
}
