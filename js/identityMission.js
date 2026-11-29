/**
 * 身分任務：在行囊列出已解鎖的任務，完成寫入原本的 progress，第一次才加經驗。
 * 不改長卷、單元闖關、航程、登入同年級門檻。
 */
import {
  IDENTITY_MISSIONS,
  frameMission,
  missionKindLabel,
  visibleMissions,
} from "./data/identityMissions.js?v=rad180";
import { XP_REWARDS } from "./data/levels.js?v=rad180";
import { stageIdForUser } from "./data/levelStage.js?v=rad180";
import { updateUser } from "./storage.js?v=rad180";
import { createBoardPlay, renderBoard, bindBoard, clearBoardTimer } from "./stageBoards.js?v=rad180";

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sameUser(user, username) {
  return String(user?.username || "").toUpperCase() === String(username || "").toUpperCase();
}

export function readIdentityMission(user, id) {
  const raw = user?.progress?.identityMissions?.[id];
  if (!raw || typeof raw !== "object") return { done: false, rewarded: false, step: 0, at: 0 };
  return {
    done: !!raw.done,
    rewarded: !!raw.rewarded,
    step: Math.max(0, Number(raw.step) || 0),
    at: Number(raw.at) || 0,
  };
}

function unlocked(user) {
  return visibleMissions(stageIdForUser(user));
}

function beginStep(framed, stepIndex, replay) {
  const step = framed.steps[stepIndex];
  const play = {
    id: framed.id,
    title: framed.title,
    lead: framed.lead,
    rankName: framed.rankName,
    how: step.how,
    stepIndex,
    stepCount: framed.steps.length,
    engine: step.engine,
    framed,
    replay: !!replay,
    phase: "play",
    granted: false,
  };
  if (step.engine === "dialogue") {
    play.dialogue = { index: 0, replied: false, lastChoice: "", lastReply: "", good: false };
  } else {
    play.board = createBoardPlay(
      {
        gotoGame: step.engine,
        rounds: step.rounds,
        seconds: step.seconds || 45,
        title: framed.title,
      },
      { title: framed.title }
    );
  }
  return play;
}

export function startIdentityMission(user, id) {
  const mission = IDENTITY_MISSIONS.find((item) => item.id === id);
  if (!mission) return null;
  if (stageIdForUser(user) < mission.minIdentity) return null;
  const framed = frameMission(mission, user?.gender);
  const row = readIdentityMission(user, id);
  const index = row.done ? 0 : Math.min(row.step, framed.steps.length - 1);
  return beginStep(framed, index, row.done);
}

function saveStep(username, id, step) {
  let wrote = false;
  const saved = updateUser((user) => {
    if (!sameUser(user, username)) return;
    user.progress = user.progress || {};
    const all = user.progress.identityMissions || {};
    user.progress.identityMissions = all;
    const prev = all[id] || {};
    if (prev.done) return;
    all[id] = {
      done: false,
      rewarded: !!prev.rewarded,
      step: Math.max(Number(prev.step) || 0, step),
      at: Number(prev.at) || 0,
    };
    wrote = true;
  });
  return !!(saved && wrote);
}

function finishMission(username, id, title, stepCount) {
  let granted = false;
  let wrote = false;
  const saved = updateUser((user) => {
    if (!sameUser(user, username)) return;
    user.progress = user.progress || {};
    const all = user.progress.identityMissions || {};
    user.progress.identityMissions = all;
    const prev = all[id] || {};
    if (!prev.rewarded) {
      const gain = Number(XP_REWARDS.identityMission) || 10;
      user.xp = Math.max(0, (Number(user.xp) || 0) + gain);
      granted = true;
    }
    all[id] = { done: true, rewarded: true, step: stepCount, at: Date.now() };
    const line = `完成身分任務「${title}」`;
    user.progress.recent = [line, ...(user.progress.recent || [])].slice(0, 8);
    wrote = true;
  });
  return { ok: !!(saved && wrote), granted };
}

export function renderIdentityMissionEntry(user) {
  const list = unlocked(user);
  if (!list.length) {
    return `<p data-mission-locked="1">升至士人之後，這裡會出現要你親手做的任務。</p>`;
  }
  return list
    .map((mission) => {
      const framed = frameMission(mission, user.gender);
      const row = readIdentityMission(user, mission.id);
      const label = row.done ? "再做一次" : row.step > 0 ? "繼續" : "開始";
      const status = row.done ? "已完成" : row.step > 0 ? "做到一半" : "未做";
      return `<article class="case-entry" data-mission-card="${esc(mission.id)}">
        <p class="muted">${esc(framed.rankName)} · ${esc(missionKindLabel(mission))}</p>
        <h3>${esc(framed.title)}</h3>
        <p>${esc(status)}。${esc(framed.lead)}</p>
        <button type="button" class="btn" data-open-mission="${esc(mission.id)}">${label}</button>
      </article>`;
    })
    .join("");
}

export function renderIdentityMissionDoor(user) {
  const next = unlocked(user).find((mission) => !readIdentityMission(user, mission.id).done);
  if (!next) return "";
  const framed = frameMission(next, user.gender);
  const row = readIdentityMission(user, next.id);
  return `<button type="button" class="play-door" data-open-mission="${esc(next.id)}" data-mission-door="1">
    <span class="play-door-kicker">身分任務 · ${esc(framed.rankName)}</span>
    <span class="play-door-title">${esc(framed.title)}</span>
    <span class="play-door-go">${row.step > 0 ? "繼續" : "去做"}</span>
  </button>`;
}

function renderDialogue(play) {
  const step = play.framed.steps[play.stepIndex];
  const dlg = play.dialogue;
  const line = step.lines[dlg.index];
  const last = dlg.index + 1 >= step.lines.length;
  const more = play.stepIndex + 1 < play.stepCount;
  const nextLabel = dlg.good ? (last ? (more ? "下一段" : "完成任務") : "繼續") : "再答一次";
  return `
    <div class="dialogue-stage">
      <div class="npc">
        <div class="face">📜</div>
        <div class="bubble"><strong>${esc(step.speaker)}</strong><br>${esc(line.prompt)}</div>
      </div>
      ${
        dlg.replied
          ? `<div class="npc"><div class="face">🧑</div><div class="bubble">${esc(dlg.lastChoice)}</div></div>
             <div class="npc"><div class="face">📜</div><div class="bubble">${esc(dlg.lastReply)}</div></div>
             <button type="button" class="btn" data-mission-next="1">${nextLabel}</button>`
          : `<div class="options">${line.choices
              .map(
                (choice, i) =>
                  `<button type="button" class="option" data-mission-choice="${i}">${esc(choice.text)}</button>`
              )
              .join("")}</div>`
      }
    </div>`;
}

export function renderIdentityMission(play) {
  if (!play) {
    return `<section class="panel"><p>這個任務暫時開不到。</p><button type="button" class="btn ghost" data-mission-home="1">返回行囊</button></section>`;
  }
  if (play.phase === "end") {
    const gain = Number(XP_REWARDS.identityMission) || 10;
    const xp = play.granted
      ? `經驗 +${gain}。`
      : "經驗已在第一次完成時發過，這次不再發。";
    return `<section class="panel board-play" id="identity-mission" data-mission-done="${esc(play.id)}">
      <p class="eyebrow ink-gold">身分任務 · ${esc(play.rankName)}</p>
      <h2>${esc(play.title)}</h2>
      <p class="lead">這一事做完。</p>
      <p class="feedback" data-mission-xp="1">${esc(xp)}</p>
      <div class="row-actions">
        <button type="button" class="btn" data-mission-replay="1">再做一次</button>
        <button type="button" class="btn ghost" data-mission-home="1">返回行囊</button>
      </div>
    </section>`;
  }
  const seg = play.stepCount > 1 ? `第 ${play.stepIndex + 1}／${play.stepCount} 段` : "";
  const body =
    play.engine === "dialogue"
      ? renderDialogue(play)
      : play.board?.error
        ? `<p>${esc(play.board.error)}</p>`
        : renderBoard(play.framed.steps[play.stepIndex], play.board);
  return `<section class="panel board-play" id="identity-mission" data-mission-play="${esc(play.id)}">
    <p class="eyebrow ink-gold">身分任務 · ${esc(play.rankName)}${seg ? ` · ${esc(seg)}` : ""}</p>
    <h2>${esc(play.title)}</h2>
    <p class="lead">${esc(play.lead)}</p>
    ${play.how ? `<p class="muted">${esc(play.how)}</p>` : ""}
    ${body}
    <div class="row-actions">
      <button type="button" class="btn ghost" data-mission-home="1">返回行囊</button>
    </div>
  </section>`;
}

function advance(play, username, ctx) {
  const next = play.stepIndex + 1;
  if (next < play.stepCount) {
    if (!play.replay && !saveStep(username, play.id, next)) {
      ctx.toast?.("進度未儲存，請再試一次。");
      if (play.board) {
        play.board.won = false;
        play.board.picked = null;
        play.board.locked = false;
      }
      ctx.render?.();
      return;
    }
    clearBoardTimer(play.board);
    const restarted = beginStep(play.framed, next, play.replay);
    ctx.state.identityMission = restarted;
    ctx.toast?.("這一段過了");
    ctx.render?.();
    return;
  }
  const res = finishMission(username, play.id, play.title, play.stepCount);
  if (!res.ok) {
    ctx.toast?.("進度未儲存，請再試一次。");
    if (play.board) {
      play.board.won = false;
      play.board.picked = null;
      play.board.locked = false;
    }
    ctx.render?.();
    return;
  }
  clearBoardTimer(play.board);
  play.phase = "end";
  play.granted = res.granted;
  ctx.state.identityMission = play;
  ctx.render?.();
}

export function bindIdentityMission(user, ctx) {
  const play = ctx.state.identityMission;
  const root = document.getElementById("identity-mission");
  if (!root || !play) return;
  const username = user?.username || "";

  root.querySelector("[data-mission-home]")?.addEventListener("click", () => {
    clearBoardTimer(play.board);
    ctx.state.identityMission = null;
    ctx.state.view = "home";
    ctx.state.openBag = true;
    ctx.render?.();
  });
  root.querySelector("[data-mission-replay]")?.addEventListener("click", () => {
    clearBoardTimer(play.board);
    ctx.state.identityMission = beginStep(play.framed, 0, true);
    ctx.render?.();
  });

  if (play.phase === "end") return;

  if (play.engine === "dialogue") {
    root.querySelectorAll("[data-mission-choice]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const step = play.framed.steps[play.stepIndex];
        const line = step.lines[play.dialogue.index];
        const choice = line?.choices?.[Number(btn.dataset.missionChoice)];
        if (!choice || play.dialogue.replied) return;
        play.dialogue.replied = true;
        play.dialogue.good = !!choice.good;
        play.dialogue.lastChoice = choice.text;
        play.dialogue.lastReply = choice.reply;
        if (!choice.good) ctx.toast?.("這句未穩，聽聽同門怎樣說。");
        ctx.render?.();
      });
    });
    root.querySelector("[data-mission-next]")?.addEventListener("click", () => {
      const dlg = play.dialogue;
      if (!dlg.replied) return;
      if (!dlg.good) {
        dlg.replied = false;
        dlg.lastChoice = "";
        dlg.lastReply = "";
        ctx.render?.();
        return;
      }
      const step = play.framed.steps[play.stepIndex];
      if (dlg.index + 1 < step.lines.length) {
        dlg.index += 1;
        dlg.replied = false;
        dlg.good = false;
        dlg.lastChoice = "";
        dlg.lastReply = "";
        ctx.render?.();
        return;
      }
      advance(play, username, ctx);
    });
    return;
  }

  if (!play.board || play.board.error) return;
  bindBoard(play.board, play.framed.steps[play.stepIndex], {
    isCurrent: () => ctx.state.view === "identityMission" && ctx.state.identityMission === play,
    render: ctx.render,
    toast: ctx.toast,
    onHit: () => {},
    onMiss: () => {},
    onClear: () => advance(play, username, ctx),
  });
}
