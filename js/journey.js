/**
 * 《任平生》主介面：行旅首頁、歷史長卷、待考札記、史冊
 */
import { CHAPTERS, chapterList } from "./data/chapters.js?v=rad180";
import {
  isBoardGame,
  interactCopy,
  createBoardPlay,
  renderBoard,
  bindBoard,
  clearBoardTimer,
} from "./stageBoards.js?v=rad180";
import { XP_REWARDS } from "./data/levels.js?v=rad180";
import { CUOSHI_BATTLES, getCuoshi, bossPack, nextBossId, wrongLineOf } from "./data/cuoshi.js?v=rad180";
import { IDENTITIES } from "./data/identities.js?v=rad180";
import { getStageVisual, SKILL_BARS, skillFill, realmLabel } from "./data/stageVisuals.js";
import { heroDisplayName, normalizeHeroName } from "./data/characters.js";
import { pickRandomHeroName, HERO_NAME_COUNT } from "./data/heroNames.js";
import { renderAvatar } from "./avatar.js?v=rad180";
import { renderHeroStage, renderStudyCompanion, renderPromoteReveal } from "./heroStage.js?v=rad180";
import { nextHook, nextStageAfter, todayEncounter, dailyStageQuestions, hydrateStageQuestions, flavorDoneToday, flavorHitsToday, DAILY_FLAVOR_HITS } from "./data/flavor.js?v=rad180";
import { renderFlavorSerial, renderSerialAside, bindFlavorSerial, serialLeadsFlavor, serialHookDetail, serialGoalChip } from "./flavorSerial.js?v=rad180";
import { schoolDay } from "./data/flavorSerial.js?v=rad180";
import { nightOf } from "./voyage.js?v=rad180";
import {
  userSnapshot,
  wheelStatus,
  buildPromotionOrder,
  completeStage,
  settleStage,
  isStageCompleted,
  isStageMastered,
  isStageCorrected,
  stageRecord,
  stageStatusLabel,
  masteryFromScore,
  STAGE_MASTERY_RATE,
  markNoteMastered,
  scoreTrial,
  flattenTrialParts,
  applyPromotion,
  getTrialData,
  IDENTITY_DISCLAIMER,
  identityDisplayName,
  getIdentity,
  queueReview,
  getFinaleState,
  saveFinaleSegment,
  markCuoshiWon,
  visitStreak,
  arenaStandings,
  levelBandLines,
  stageIdForUser,
} from "./progress.js?v=rad180";
import { getCloudUrl } from "./data/cloud.js?v=rad180";
import { updateUser, addXp, pushRecent } from "./storage.js?v=rad180";
import { renderCaseEntry } from "./case.js?v=rad180";
import { renderInquiryEntry } from "./inquiry.js?v=rad180";
import { renderLiteracyEntry } from "./literacy.js?v=rad180";
import { renderMuseumCard } from "./museum.js?v=rad180";
import { renderIdentityMissionEntry, renderIdentityMissionDoor } from "./identityMission.js?v=rad180";
import { getTrial } from "./data/trials.js";

function chapterShortTitle(ch) {
  const t = String(ch?.title || "");
  const m = t.match(/^(第[一二三四五六七八九十百]+章)/);
  return m ? m[1] : t || "長卷";
}

function makeStageTask(ch, stage, idx, extra = {}) {
  const short = chapterShortTitle(ch);
  return {
    kind: extra.resume ? "resume" : "stage",
    label: `繼續：${short}・第 ${idx + 1} 關`,
    detail: stage.title,
    chapterId: ch.id,
    stageId: stage.id,
    enterStage: `${ch.id}:${stage.id}`,
  };
}

/** 根據目前進度計下一關：未完成關卡 → 下一章 → 錯題／試煉。 */
export function nextJourneyTask(user, ui = {}) {
  const list = chapterList();
  const p = user.progress?.chapters || {};
  const notes = (user.progress?.wrongNotes || []).filter((n) => n.status !== "mastered");

  if (ui.scrollChapter && ui.scrollStage) {
    const ch = CHAPTERS[ui.scrollChapter];
    const stage = ch?.stages?.find((s) => s.id === ui.scrollStage);
    const rec = p[ui.scrollChapter]?.stages?.[ui.scrollStage];
    if (ch && stage && isChapterEnterable(user, ui.scrollChapter) && !isStageCompleted(rec)) {
      const idx = ch.stages.findIndex((s) => s.id === stage.id);
      return makeStageTask(ch, stage, idx, { resume: true });
    }
  }

  for (const ch of list) {
    const stages = ch.stages || [];
    if (!stages.length) continue;
    if (!isChapterEnterable(user, ch.id)) continue;
    const st = p[ch.id] || { stages: {} };
    const idx = stages.findIndex((s) => !isStageCompleted(st.stages?.[s.id]));
    if (idx >= 0) return makeStageTask(ch, stages[idx], idx);
  }

  if (notes.length) {
    return {
      kind: "notes",
      label: "複習錯題",
      detail: `尚有 ${notes.length} 則待掌握`,
      goto: "notes",
    };
  }

  const order = buildPromotionOrder(user);
  if (order.readyForTrial) {
    const finale = order.gate?.isFinale || order.gate?.trialId === "trial_ascension";
    return {
      kind: "trial",
      label: finale ? "終章試煉：天下待定" : "開始試煉",
      detail: finale
        ? "三段試煉可分開完成，全過後即可登基。"
        : order.nextName
          ? `挑戰「${order.nextName}」`
          : "晉升試煉已解鎖",
      goto: "home",
      hideQuestButton: finale,
    };
  }
  if (order.trialPassed && order.next) {
    return {
      kind: "promote",
      label: `確認晉升「${order.nextName}」`,
      detail: "條件已齊，可在行旅完成躍升。",
      goto: "home",
    };
  }

  const nextDraft = list.find((ch) => !(ch.stages || []).length);
  return {
    kind: "scroll",
    label: "重溫長卷",
    detail: nextDraft ? `${nextDraft.title} 製作中` : "已完成現有關卡",
    goto: "scroll",
  };
}

function lastHookLine(user) {
  const restored = user.progress?.chronicle?.restored || [];
  const last = restored[restored.length - 1];
  if (!last) return "";
  return nextHook(last.chapterId, last.stageId);
}

function renderFlavorCard(user, ui) {
  const serial = renderFlavorSerial(user);
  if (serial) return serial;
  const aside = renderSerialAside(user);
  const enc = todayEncounter(user);
  const done = flavorDoneToday(user, enc.day);
  const hits = flavorHitsToday(user, enc.day);
  if (done) {
    const closed = user.progress?.flavor?.serialClosed;
    const good = !!user.progress?.flavor?.good;
    const line = closed
      ? "聽日再來。"
      : good
        ? "拆穿了。聽日再來。"
        : "聽日再來。";
    return `${aside}<div class="flavor-card done">
      <p>${user.progress.flavor.reply || line}</p>
    </div>`;
  }
  return `${aside}<div class="flavor-card open">
    <p class="eyebrow">${hits + 1}／${DAILY_FLAVOR_HITS}</p>
    <p>${enc.setup}</p>
    <div class="options">
      ${enc.options
        .map((o, i) => `<button type="button" class="option" data-flavor-pick="${i}">${o.text}</button>`)
        .join("")}
    </div>
  </div>`;
}

function reviewQuestionIds(raw) {
  if (!raw || typeof raw !== "object") return [];
  const wrong = Array.isArray(raw.wrongQids) ? raw.wrongQids.filter(Boolean) : [];
  if (wrong.length) return wrong;
  return Array.isArray(raw.lastQids) ? raw.lastQids.filter(Boolean) : [];
}

/** 最早一關：已完成、未掌握、未做過錯題重答，而且仲搵到當次題目。 */
function findReviewStage(user) {
  const p = user.progress?.chapters || {};
  for (const ch of chapterList()) {
    const stages = ch.stages || [];
    if (!stages.length || !isChapterEnterable(user, ch.id)) continue;
    for (let i = 0; i < stages.length; i++) {
      const stage = stages[i];
      if (!(stage.questions || []).length) continue;
      const raw = p[ch.id]?.stages?.[stage.id];
      const rec = stageRecord(raw);
      if (!rec?.completed || rec.mastered || rec.corrected) continue;
      if (!reviewQuestionIds(raw).length) continue;
      return { ch, stage, idx: i, raw };
    }
  }
  return null;
}

function reviewTask(user) {
  const hit = findReviewStage(user);
  if (!hit) return null;
  return {
    kind: "review",
    label: `${chapterShortTitle(hit.ch)}・第 ${hit.idx + 1} 關`,
    detail: `${hit.stage.title}。首次未達八成，重答唔會改首次成績。`,
    chapterId: hit.ch.id,
    stageId: hit.stage.id,
    retryStage: `${hit.ch.id}:${hit.stage.id}`,
    primary: "錯題重答",
  };
}

function tonightHook(user) {
  const enc = todayEncounter(user);
  const flavorDone = flavorDoneToday(user, enc.day);
  if (serialLeadsFlavor(user)) {
    return {
      kind: "flavor",
      label: "今日機緣",
      detail: serialHookDetail(user),
      hideQuestButton: true,
    };
  }
  if (!flavorDone) {
    return {
      kind: "flavor",
      label: "拆一句",
      detail: "",
      primary: "去答",
      hideQuestButton: true,
    };
  }
  const review = reviewTask(user);
  if (review) return review;
  return null;
}

function renderRelicTray(user) {
  const relics = user.progress?.relics || [];
  const chip = serialGoalChip(user);
  if (!relics.length && !chip) {
    return `<p class="relic-tray muted">過關可偶得信物</p>`;
  }
  return `<div class="relic-tray" aria-label="信物">${relics
    .map((r) => `<span class="relic-stamp" title="${String(r.hint || "").replace(/"/g, "&quot;")}">${r.name}</span>`)
    .join("")}${chip}</div>`;
}

function escArena(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/"/g, "&quot;");
}

function renderArenaBoard(user, ui = {}) {
  if (getCloudUrl()) {
    const year = user.formYear || "";
    const pending = !Array.isArray(ui.cloudBoard);
    const all = Array.isArray(ui.cloudBoard) ? ui.cloudBoard : [];
    const rows = year ? all.filter((r) => !r.formYear || r.formYear === year) : all;
    const me = String(user.username || "").toUpperCase();
    const rank = rows.findIndex((r) => String(r.username || "").toUpperCase() === me) + 1;
    const mine = rows.find((r) => String(r.username || "").toUpperCase() === me);
    const ahead = rank > 1 ? rows[rank - 2] : null;
    const chase = pending
      ? "史績榜載入中…"
      : ui.cloudError && !rows.length
        ? "暫時連唔上全班榜，稍後會再試。"
        : ahead
          ? `再 ${Math.max(1, (ahead.score || 0) - (mine?.score || 0) + 1)} 史績就超 ${ahead.heroName || ahead.username}`
          : rows.length
            ? "本班暫居前列，守住先！"
            : "答對題目就會自動上榜。";
    const list = pending
      ? `<li><span class="arena-name">載入中</span></li>`
      : rows.length
        ? rows
            .slice(0, Number(ui.boardLimit) > 0 ? Number(ui.boardLimit) : 12)
            .map(
              (r, i) => `<li class="${String(r.username || "").toUpperCase() === me ? "is-you" : ""}">
        <span class="arena-pos">${i + 1}</span>
        <span class="arena-name">${escArena(r.heroName || r.username)} · ${escArena(r.identityName || "")}</span>
        <span class="arena-pts">${Number(r.score) || 0}</span>
      </li>`
            )
            .join("")
        : `<li><span class="arena-name">尚未有同窗呈報</span></li>`;
    return `
  <div class="arena-board edict">
    <p class="eyebrow">本班史績榜</p>
    <h4>${pending ? "載入中" : rank ? `你排第 ${rank}／${rows.length}` : "尚未上榜"}</h4>
    <p>${escArena(chase)}</p>
    <p class="muted" style="margin:.35rem 0 .5rem">${escArena(year || "全級")} · 接 Google 試算表，屋企都睇到。</p>
    <ol class="arena-list">${list}</ol>
  </div>`;
  }
  const board = arenaStandings(user);
  const vsYest =
    board.yesterdayScore > 0
      ? board.todayScore > board.yesterdayScore
        ? `今日已壓過昨日 +${board.todayScore - board.yesterdayScore}`
        : board.todayScore === board.yesterdayScore
          ? "今日史績同昨日打平"
          : `今日仲差昨日 ${board.yesterdayScore - board.todayScore}`
      : board.todayScore
        ? `今日已入 ${board.todayScore} 史績`
        : "答對就上榜";
  const chaseLine = board.lead
    ? "本週暫居榜首，守住先！"
    : `再 ${board.chase.need} 史績就超${board.chase.name}`;
  const rows = board.rows
    .map(
      (r, i) => `<li class="${r.you ? "is-you" : ""}">
        <span class="arena-pos">${i + 1}</span>
        <span class="arena-name">${r.you ? "你" : r.name}</span>
        <span class="arena-pts">${r.score}</span>
      </li>`
    )
    .join("");
  return `
  <div class="arena-board edict">
    <p class="eyebrow">科舉擬榜 · 本週</p>
    <h4>你排第 ${board.rank}／${board.total}</h4>
    <p>${chaseLine}</p>
    <p class="visit-streak">${vsYest}${board.streak >= 3 ? ` · 連捷 ${board.streak}` : ""}${
      board.bestStreak >= 3 ? ` · 最佳 ${board.bestStreak}` : ""
    }</p>
    <p class="muted" style="margin:.35rem 0 .5rem">虛擬同窗，每週一榜，唔係本班實名。</p>
    <ol class="arena-list">${rows}</ol>
  </div>`;
}

export function renderLeaderboardPage(user, ui = {}) {
  const cloud = !!getCloudUrl();
  return `
  <section class="panel-paper board-view">
    <h2>排行榜</h2>
    <p class="lead">${
      cloud
        ? "本班史績，答對就上榜。屋企同課堂睇到同一張榜。"
        : "本班真榜要老師接好試算表。而家先同虛擬同窗較量。"
    }</p>
    ${renderArenaBoard(user, { ...ui, boardLimit: 40 })}
  </section>`;
}

function nightChoices(night) {
  if (!night || night.done) return "";
  const miss = night.missShown ? `<p class="home-status">${escArena(night.missShown)}</p>` : "";
  return `<div class="night-choices">
    <button type="button" class="night-choice" data-night="1">${escArena(night.ok)}</button>
    <button type="button" class="night-choice" data-night="0">${escArena(night.bad)}</button>
  </div>${miss}`;
}

function nightPanel(night) {
  if (!night) return "";
  if (night.done) return `<p class="land-note">${escArena(night.placeName)}亮了。</p>`;
  return `<div class="night-aside">
    <p class="land-note">${escArena(night.who)}</p>
    <p class="play-door-title">${escArena(night.claim)}</p>
    ${nightChoices(night)}
  </div>`;
}

export function renderJourneyHome(user, char, ui = {}) {
  const snap = userSnapshot(user);
  const stageId = snap.stageId ?? user.identityId ?? 0;
  const order = buildPromotionOrder(user);
  const task = tonightHook(user) || nextJourneyTask(user, ui);
  const taskCh = task.chapterId ? CHAPTERS[task.chapterId] : null;
  const skills = user.progress?.skills || {};
  const vis = getStageVisual(stageId);
  const realm = realmLabel(stageId);
  const heroName = heroDisplayName(user, char);
  const gaps = (order.items || []).filter((i) => !i.ok);

  const skillBars = SKILL_BARS.slice(0, 3)
    .map((s) => {
      const fill = skillFill(skills, s.key);
      const blocks = [0, 1, 2, 3]
        .map((i) => `<i class="${fill > i * 0.25 ? "on" : ""}"></i>`)
        .join("");
      return `<div class="skill-row"><span>${s.label}</span><span class="skill-pips">${blocks}</span></div>`;
    })
    .join("");

  const ladder = IDENTITIES.map((idn) => {
    const unlocked = stageId >= idn.id;
    const current = stageId === idn.id;
    const label = identityDisplayName(idn, user.gender);
    if (current) return `<span class="grow-step current">【${label}】</span>`;
    if (unlocked) return `<span class="grow-step done">${label}</span>`;
    if (idn.id === stageId + 1) return `<span class="grow-step next">${label}</span>`;
    if (idn.id > stageId + 1 && idn.id <= stageId + 3)
      return `<span class="grow-step locked">${label}</span>`;
    if (idn.id === IDENTITIES.length - 1) return `<span class="grow-step locked">？</span>`;
    return "";
  })
    .filter(Boolean)
    .join('<span class="grow-sep">──</span>');

  const avatars = IDENTITIES.map((idn) => {
    const unlocked = stageId >= idn.id;
    const current = stageId === idn.id;
    const next = idn.id === stageId + 1;
    if (!unlocked && !next && idn.id > stageId + 1) {
      if (idn.id === IDENTITIES.length - 1)
        return `<button type="button" class="growth-av locked" disabled title="？">？</button>`;
      return "";
    }
    if (next && !unlocked) {
      return `<button type="button" class="growth-av next" data-nav="chronicle" title="下一階">
        ${renderAvatar(char, idn.id, "sm")}
      </button>`;
    }
    if (!unlocked) return "";
    return `<button type="button" class="growth-av ${current ? "current" : ""}" data-growth-pick="${idn.id}" title="${identityDisplayName(idn, user.gender)}">
      ${renderAvatar(char, idn.id, "sm")}
    </button>`;
  })
    .filter(Boolean)
    .join("");

  const isFinale = order.gate?.isFinale || order.gate?.trialId === "trial_ascension";
  const questAction = task.retryStage
    ? `data-retry-stage="${task.retryStage}"`
    : task.resumeRun
      ? `data-resume-run="1"`
    : task.kind === "trial" && !isFinale
      ? `id="btn-trial"`
      : task.kind === "promote"
        ? `id="btn-confirm-promote"`
        : task.enterStage
          ? `data-enter-stage="${task.enterStage}"`
          : `data-goto="${task.goto || "scroll"}"`;
  const streak = visitStreak(user);
  const wheel = wheelStatus(user);
  const flavorFirst = task.kind === "flavor";
  const questIsTrial = task.kind === "trial";
  const questIsPromote = task.kind === "promote";

  const serialLead = serialLeadsFlavor(user);
  const serialNote = serialLead ? serialHookDetail(user) : "";
  let heroKicker = "當前任務";
  let heroTitle = task?.label || "今日";
  let heroHook = task?.detail || "";
  const nightState = nightOf(user?.progress?.voyage, schoolDay());
  const nightHere = !!(nightState && !serialLead && !questIsTrial && !questIsPromote);
  if (serialLead) {
    heroKicker = `第${serialLead.no}章`;
    heroTitle = serialLead.title || heroTitle;
    heroHook = serialLead.suspense || heroHook;
  } else if (nightHere) {
    heroKicker = "今晚未了";
    heroTitle = nightState.done ? nightState.after : nightState.claim;
    heroHook = nightState.done ? `${nightState.placeName}亮了。` : nightState.who;
  } else if (task?.kind === "flavor" || task?.kind === "wheel" || task?.kind === "run" || task?.kind === "review") {
    heroKicker = "今晚未了";
  }
  const heroTime = serialLead && Number(serialLead.minutes) > 0 ? `約${serialLead.minutes}分鐘` : "";
  const heroButton = nightHere
    ? nightChoices(nightState)
    : task?.hideQuestButton
    ? `<a class="home-go" href="#home-challenge">${serialNote === "第一章已完成" ? "去收尾" : escArena(task?.primary || "去答")}</a>`
    : `<button type="button" class="home-go" ${questAction}>${escArena(task?.primary || task?.label || "繼續")}</button>`;

  let promoteBlock = "";
  if (order.next) {
    if (gaps.length) {
      promoteBlock = `<div class="promote-teaser edict">
        <h4>晉升尚欠</h4>
        <ul class="edict-list">
          ${gaps
            .map((i) => {
              const extra = i.hint ? ` <span class="muted">${i.hint}</span>` : "";
              return `<li class="wait"><span>○</span><div>${i.label}${extra}</div></li>`;
            })
            .join("")}
        </ul>
      </div>`;
    } else if (order.readyForTrial && !isFinale && !questIsTrial) {
      promoteBlock = `<div class="promote-teaser edict">
        <h4>下一身份：${order.nextName}</h4>
        <p class="muted" style="margin:0 0 .5rem">條件已齊，可開始試煉。</p>
        <button type="button" class="btn" id="btn-trial">開始試煉</button>
      </div>`;
    } else if (order.trialPassed && !questIsPromote) {
      promoteBlock = `<div class="promote-teaser edict">
        <h4>下一身份：${order.nextName}</h4>
        <p class="muted" style="margin:0 0 .5rem">${isFinale ? "三段試煉已過，可確認登基。" : "試煉已過，可確認晉升。"}</p>
        <button type="button" class="btn" id="btn-confirm-promote">${isFinale ? "確認登基" : "確認晉升"}</button>
      </div>`;
    }
  }

  const levelPct = Math.round(Number(snap.level.progress) || 0);
  const nameEdit = ui.heroNameEdit
    ? `<div class="hero-name-edit" id="hero-name-edit">
        <input id="ingame-hero-name" maxlength="8" value="${String(heroName).replace(/"/g, "&quot;")}" aria-label="角色名" />
        <button type="button" class="btn ghost" id="reroll-hero-name">換一個</button>
        <button type="button" class="btn ghost" id="save-hero-name">確認改名</button>
        <button type="button" class="btn ghost" id="cancel-hero-name">取消</button>
        <p class="muted">古風姓＋名共 ${HERO_NAME_COUNT} 組，亦可自訂。</p>
      </div>`
    : "";
  const wheelBlock =
    !flavorFirst && wheel.canSpin && task?.kind !== "wheel"
      ? `<div class="wheel-teaser">
        <p>天機輪尚有 ${wheel.charges} 次可轉。這是堂上得到的次數。</p>
        <button type="button" class="btn" data-goto="wheel">前往天機輪</button>
      </div>`
      : "";

  return `
  <section class="home-stage">
    <section class="home-hero">
      <div class="home-figure">
        ${renderHeroStage(char, stageId, "hero", {
          gender: user.gender,
          poster: true,
          hideQuote: true,
          showRelic: false,
          priorityBoost: true,
        })}
      </div>
      <div class="home-hero-copy">
        <p class="home-identity">${escArena(snap.identityName)}</p>
        <p class="home-who">
          <span>${escArena(heroName)}</span>
          <button type="button" class="name-pencil" id="toggle-hero-name" aria-label="改名" title="改名" aria-expanded="${ui.heroNameEdit ? "true" : "false"}">✎</button>
          <span class="home-lv">Lv.${snap.level.level}</span>
        </p>
        <div class="home-meter" role="progressbar" aria-valuenow="${levelPct}" aria-valuemin="0" aria-valuemax="100" aria-label="距離下一級的進度">
          <span style="width:${levelPct}%"></span>
        </div>
        ${nameEdit}
        <p class="home-kicker">${escArena(heroKicker)}</p>
        <h2>${escArena(heroTitle)}</h2>
        ${heroHook ? `<p class="home-hook">${escArena(heroHook)}</p>` : ""}
        ${serialNote === "第一章已完成" ? `<p class="home-status">${escArena(serialNote)}</p>` : ""}
        ${heroTime ? `<p class="home-time">${escArena(heroTime)}</p>` : ""}
        ${heroButton}
      </div>
    </section>
    <section class="home-explore" aria-label="玩">
      <h3>玩</h3>
      ${nightState && !nightHere ? nightPanel(nightState) : ""}
      <button type="button" class="play-door" data-goto="voyage">
        <span class="play-door-kicker">上路</span>
        <span class="play-door-title">${user.progress?.voyage?.bookDone ? (user.progress?.voyage?.pactDone ? "自己行" : "會盟草案") : "阿禾的求援信"}</span>
        <span class="play-door-go">${user.progress?.voyage?.bookDone ? (user.progress?.voyage?.pactDone ? "自己行" : "去核對") : "去聽"}</span>
      </button>
      <button type="button" class="play-door" data-goto="voyage" data-voyage-open="duel">
        <span class="play-door-kicker">同窗</span>
        <span class="play-door-title">同窗</span>
        <span class="play-door-go">同窗</span>
      </button>
      <button type="button" class="play-door" data-unit-lobby="1">
        <span class="play-door-kicker">闖關</span>
        <span class="play-door-title">單元闖關</span>
        <span class="play-door-go">揀單元</span>
      </button>
      <button type="button" class="play-door" data-goto="duel">
        <span class="play-door-kicker">對決</span>
        <span class="play-door-title">同窗對決</span>
        <span class="play-door-go">開局</span>
      </button>
      ${renderIdentityMissionDoor(user)}
    </section>
    <section class="home-challenge" id="home-challenge" tabindex="-1" aria-label="拆一句">
      <h3>拆一句</h3>
      ${renderFlavorCard(user, ui)}
    </section>
    <details class="home-more" ${ui.openBag ? "open" : ""}>
      <summary>行囊與說明</summary>
      <div class="home-more-body">
        <h3>身分任務</h3>
        ${renderIdentityMissionEntry(user)}
        <div class="home-compact">
          ${renderInquiryEntry(user)}
          ${renderCaseEntry(user)}
          ${renderMuseumCard(user)}
          ${renderLiteracyEntry(user)}
        </div>
        <div class="home-links">
          <button type="button" class="home-link" data-goto="shizhan">史戰風雲</button>
          <button type="button" class="home-link" data-goto="wordwall" data-bag-flip="1">機緣連線</button>
          <button type="button" class="home-link" data-nav="wheel">天機輪</button>
        </div>
        <h3>收藏</h3>
        ${renderRelicTray(user)}
        <h3>已解鎖身份</h3>
        <div class="growth-avatars">${avatars}</div>
        <p>${escArena(realm)}${taskCh?.arc ? ` · ${escArena(taskCh.arc)}` : ""}</p>
        <p>${escArena(vis.quote || "")}</p>
        <p>Lv.${snap.level.level} · 經驗 ${user.xp} · 史績 ${snap.score}</p>
        <p>${escArena(user.username)} · ${escArena(user.formYear || "")}</p>
        ${streak ? `<p>連歸 ${streak} 日${streak % 3 === 2 ? " · 聽日再開就有錦囊" : ""}</p>` : `<p>今日已記一筆歸程</p>`}
        ${lastHookLine(user) && task?.kind !== "flavor" ? `<p>${escArena(lastHookLine(user))}</p>` : ""}
        <div class="poster-skills">${skillBars}</div>
        <div class="growth-ladder">${ladder}</div>
        ${promoteBlock}
        ${renderFinaleBoard(user, order)}
        <div id="trial-panel" class="hidden"></div>
        ${wheelBlock}
        ${renderArenaBoard(user, ui)}
        <div class="home-links">
          <button type="button" class="home-link" data-nav="board">排行</button>
          <button type="button" class="home-link" data-nav="chronicle">打開史冊</button>
          <button type="button" class="btn ghost" id="logout-btn">登出</button>
        </div>
      </div>
    </details>
    <nav class="nav home-dock" aria-label="主要">
      <button type="button" data-nav="home" class="active"><span class="ico ico-home" aria-hidden="true"></span>行旅</button>
      <button type="button" data-nav="scroll"><span class="ico ico-scroll" aria-hidden="true"></span>長卷</button>
      <button type="button" data-nav="chronicle"><span class="ico ico-book" aria-hidden="true"></span>史冊</button>
      <button type="button" data-open-bag="1"><span class="ico ico-growth" aria-hidden="true"></span>行囊</button>
    </nav>
  </section>`;
}

function isChapterFullyDone(user, ch) {
  if (!ch) return false;
  const stages = ch.stages || [];
  if (!stages.length) return false;
  const st = user.progress?.chapters?.[ch.id] || {};
  if (st.done) return true;
  return stages.every((s) => isStageCompleted(st.stages?.[s.id]));
}

export function isChapterEnterable(user, chapterId) {
  const list = chapterList();
  const idx = list.findIndex((c) => c.id === chapterId);
  if (idx < 0) return false;
  const ch = list[idx];
  if (!(ch.stages || []).length) return false;
  for (let j = idx - 1; j >= 0; j--) {
    if ((list[j].stages || []).length) return isChapterFullyDone(user, list[j]);
  }
  return true;
}

const INTERACT_COPY = {
  timeline: {
    how: "把事件牌排成由早到晚。<strong>本局全部按時序排對（全對）</strong>即完成本關，會自動記入長卷。核對後才顯示年份。",
    start: "開始時序長廊",
    again: "再玩一局",
    done: "本關已完成——你已全對過一局。",
  },
  dialogue: {
    how: "選最符合史實或合理史觀的回應。<strong>完成與一位古人的整段對話</strong>即完成本關，會自動記入長卷。",
    start: "開始與古人對話",
    again: "再對話一回",
    done: "本關已完成——你已完成一段對話。",
  },
};

export function renderScroll(user) {
  const list = chapterList();
  const p = user.progress?.chapters || {};
  return `
  <section class="panel-paper scroll-view">
    <h2>歷史長卷</h2>
    <p class="lead">課程章節可隨老師進度學習；角色身份晉升另計，唔會因為未升官而鎖死課堂課題。</p>
    <div class="chapter-list">
      ${list
        .map((ch) => {
          const st = p[ch.id] || {};
          const hasStages = (ch.stages || []).length > 0;
          const total = (ch.stages || []).length || 0;
          const doneN = (ch.stages || []).filter((s) => isStageCompleted(st.stages?.[s.id])).length;
          const masteredN = (ch.stages || []).filter((s) => isStageMastered(st.stages?.[s.id])).length;
          const enterable = hasStages && isChapterEnterable(user, ch.id);
          const lockHint = hasStages && !enterable ? "先完成上一章" : "";
          return `
          <article class="chapter-card ${hasStages ? "" : "dim"} ${enterable ? "" : hasStages ? "locked" : ""}" data-open-chapter="${ch.id}">
            <div class="ch-arc">${ch.arc}</div>
            <h3>${ch.title}</h3>
            <p>${ch.blurb}</p>
            <p class="muted">${
              !hasStages
                ? "關卡製作中"
                : enterable
                  ? `已完成 ${doneN}/${total} · 已掌握 ${masteredN}/${total}`
                  : lockHint
            }</p>
            ${
              enterable
                ? `<button type="button" class="btn ghost" data-open-chapter="${ch.id}">進入</button>`
                : hasStages
                  ? `<button type="button" class="btn ghost" disabled>尚未解鎖</button>`
                  : ""
            }
          </article>`;
        })
        .join("")}
    </div>
  </section>`;
}

export function renderChapterDetail(user, chapterId, stageId, ui = {}) {
  const ch = CHAPTERS[chapterId];
  if (!ch) {
    return `<section class="play-sheet">
      <header class="play-bar">
        <button type="button" class="play-back" data-nav="scroll">返回長卷</button>
      </header>
      <div class="play-state is-error" role="status"><p>找不到這個章節。</p></div>
    </section>`;
  }
  if (!isChapterEnterable(user, chapterId)) {
    return `
    <section class="panel-paper">
      <button type="button" class="btn ghost" data-nav="scroll">← 返回長卷</button>
      <p class="eyebrow ink-red">${ch.arc}</p>
      <h2>${ch.title}</h2>
      <p class="lead">尚未解鎖。請先完成上一章全部關卡，再入本章。</p>
    </section>`;
  }
  const st = user.progress?.chapters?.[chapterId] || { stages: {} };
  if (!stageId) {
    return `
    <section class="panel-paper">
      <button type="button" class="btn ghost" data-nav="scroll">← 返回長卷</button>
      <p class="eyebrow ink-red">${ch.arc}</p>
      <h2>${ch.title}</h2>
      <p class="lead">${ch.blurb}</p>
      <p class="muted">答題關每次進入換一組新題（約 8 題），避開剛做過嘅。已完成＝做完當日呢組。已掌握＝首次答對八成。未達可做錯題重答，完成後為「已完成修正」，首次成績保留。</p>
      <div class="stage-grid">
        ${(ch.stages || [])
          .map((s, i) => {
            const prevDone = i === 0 || isStageCompleted(st.stages?.[(ch.stages[i - 1] || {}).id]);
            const rec = stageRecord(st.stages?.[s.id]);
            const done = !!rec?.completed;
            const mastered = !!rec?.mastered;
            const corrected = isStageCorrected(st.stages?.[s.id]);
            const locked = !prevDone && !done;
            const status = locked ? "先完成上一關" : stageStatusLabel(rec);
            return `
            <button type="button" class="stage-card ${done ? "done" : ""} ${mastered ? "mastered" : ""} ${corrected ? "corrected" : ""} ${locked ? "locked" : ""}"
              data-enter-stage="${ch.id}:${s.id}" ${locked ? "disabled" : ""}>
              <span class="ic">${s.icon}</span>
              <strong>${s.title}</strong>
              <span>${s.minutes || "—"} 分鐘</span>
              <span class="goal">${s.goal}</span>
              <em>${status}</em>
            </button>`;
          })
          .join("")}
      </div>
    </section>`;
  }
  const stage = (ch.stages || []).find((s) => s.id === stageId);
  if (!stage) return renderChapterDetail(user, chapterId, null, ui);
  return renderStagePlay(user, ch, stage, ui);
}

function questionsOfStage(user, ch, stage) {
  const rec = user.progress?.chapters?.[ch.id]?.stages?.[stage.id] || {};
  const drawN = Number(rec.drawN) || 1;
  if (Array.isArray(rec.currentQids) && rec.currentQids.length) {
    const hydrated = hydrateStageQuestions(user, stage, ch.id, rec.currentQids, drawN);
    if (hydrated.length) return hydrated;
  }
  return dailyStageQuestions(user, stage, ch.id, {
    drawN,
    excludeIds: rec.lastQids || [],
  });
}

function bumpStageDraw(ch, stage) {
  let qs = [];
  updateUser((u) => {
    const p = u.progress || {};
    p.chapters = p.chapters || {};
    const chp = p.chapters[ch.id] || { stages: {} };
    chp.stages = chp.stages || {};
    const raw = chp.stages[stage.id];
    const rec =
      raw && typeof raw === "object"
        ? { ...raw }
        : raw === true
          ? { completed: true, mastered: true }
          : {};
    const drawN = (Number(rec.drawN) || 0) + 1;
    qs = dailyStageQuestions(u, stage, ch.id, {
      drawN,
      excludeIds: rec.currentQids || rec.lastQids || [],
    });
    rec.drawN = drawN;
    rec.lastQids = rec.currentQids || rec.lastQids || [];
    rec.currentQids = qs.map((q) => q.id);
    chp.stages[stage.id] = rec;
    p.chapters[ch.id] = chp;
    u.progress = p;
  });
  return qs;
}

function renderStagePlay(user, ch, stage, ui = {}) {
  const companionSlot = `<div id="study-companion-slot" data-identity="${stageIdForUser(user)}"></div>`;
  if (stage.kind === "story") {
    return `
    <section class="panel-paper stage-play study-mode">
      ${companionSlot}
      <div class="q-top"><span>${ch.title}</span></div>
      <h2>${stage.title}</h2>
      <div class="story-box">${stage.body}</div>
      <p class="lead">學習目標：${stage.goal}</p>
      <button type="button" class="btn" data-finish-stage="${ch.id}:${stage.id}">明白了，繼續</button>
    </section>`;
  }
  if (stage.kind === "interact" && stage.gotoGame) {
    const play = ui.stageBoard;
    const boardOn =
      isBoardGame(stage.gotoGame) &&
      play &&
      play.cid === ch.id &&
      play.sid === stage.id &&
      play.game === stage.gotoGame;
    if (boardOn) {
      return `
      <section class="panel-paper stage-play study-mode board-play" data-board-game="${stage.gotoGame}">
        ${companionSlot}
        <div class="q-top"><span>${ch.title}</span><span>${stage.title}</span></div>
        ${renderBoard(stage, play)}
        <div class="row-actions">
          <button type="button" class="btn ghost" data-board-back="1">返回說明</button>
        </div>
      </section>`;
    }
    const done = isStageCompleted(user.progress?.chapters?.[ch.id]?.stages?.[stage.id]);
    const copy = interactCopy(stage) || INTERACT_COPY[stage.gotoGame] || INTERACT_COPY.timeline;
    return `
    <section class="panel-paper stage-play study-mode">
      ${companionSlot}
      <div class="q-top"><span>${stage.title}</span></div>
      <p class="lead">${stage.goal}</p>
      <p>${copy.how}</p>
      ${
        done
          ? `<p class="settle-line ok">${copy.done}</p>
             <button type="button" class="btn" data-start-interact="${ch.id}:${stage.id}">${copy.again}</button>
             <button type="button" class="btn ghost" data-open-chapter="${ch.id}">返回關卡</button>`
          : `<button type="button" class="btn" data-start-interact="${ch.id}:${stage.id}">${copy.start}</button>`
      }
    </section>`;
  }
  if (stage.kind === "boss" && stage.boss) {
    return `
    <section class="panel-paper stage-play study-mode" id="boss-stage" data-chapter="${ch.id}" data-stage="${stage.id}">
      ${companionSlot}
      <div class="q-top"><span>${stage.title}</span></div>
      <p class="lead">Boss 是一本被改亂的史書——撳出錯句，再揀修正。</p>
      <div class="boss-progress"><i style="width:0%" id="boss-bar"></i></div>
      <div id="boss-body"></div>
    </section>`;
  }
  const qs = questionsOfStage(user, ch, stage);
  const bar = playBar(
    `${escArena(ch.title)} · ${escArena(stage.title)}`,
    qs.length ? "sq-progress" : "",
    qs.length ? `進度 1 / ${qs.length}` : ""
  );
  if (!qs.length) {
    return `
    <section class="play-sheet stage-play study-mode" id="stage-quiz" data-chapter="${ch.id}" data-stage="${stage.id}">
      ${bar}
      <div class="play-state is-error" role="status">
        <p>這一關暫時沒有可答的題目。</p>
        <button type="button" class="play-back" data-leave-quiz="1">返回關卡</button>
      </div>
    </section>`;
  }
  return `
  <section class="play-sheet stage-play study-mode" id="stage-quiz" data-chapter="${ch.id}" data-stage="${stage.id}">
    ${bar}
    ${companionSlot}
    <div id="sq-body"></div>
  </section>`;
}

function playBar(title, progressId, progressText) {
  return `<header class="play-bar">
    <button type="button" class="play-back" data-leave-quiz="1">返回關卡</button>
    <div class="play-bar-copy">
      <p class="play-kicker">${title}</p>
      ${progressId ? `<p class="play-progress" id="${progressId}">${progressText}</p>` : ""}
    </div>
  </header>`;
}

function growthScrollHtml(user, char, growthFocus) {
  const snap = userSnapshot(user);
  const cur = snap.stageId ?? stageIdForUser(user);
  const promotions = user.progress?.chronicle?.promotions || [];
  const bands = levelBandLines(user.gender);
  const cards = IDENTITIES.map((idn) => {
    const unlocked = cur >= idn.id;
    const current = cur === idn.id;
    const nextHint = idn.id === cur + 1;
    const name = identityDisplayName(idn, user.gender);
    const band = bands.find((b) => b.id === idn.id);
    const promo = promotions.find((p) => p.to === idn.id);
    if (!unlocked && !nextHint) {
      return `
      <article class="growth-card locked">
        <div class="growth-preview unknown">？</div>
        <h3>未知</h3>
        <p class="muted">${band ? `${band.range} 達標後考試煉解鎖` : "繼續升級以揭曉"}</p>
      </article>`;
    }
    if (nextHint && !unlocked) {
      return `
      <article class="growth-card next-hint">
        ${renderHeroStage(char, idn.id, "md", {
          gender: user.gender,
          silhouette: true,
          previewId: idn.id,
          compact: true,
          showRelic: false,
          hideQuote: true,
        })}
        <h3>${name}</h3>
        <p class="muted">達 Lv.${band?.minLevel ?? "？"} 解鎖</p>
      </article>`;
    }
    return `
    <article class="growth-card ${current ? "current" : "done"}" data-growth-pick="${idn.id}">
      ${renderHeroStage(char, idn.id, "md", {
        gender: user.gender,
        compact: true,
        hideQuote: true,
        showRelic: false,
        preferStageArt: true,
      })}
      <h3>${current ? `【${name}】` : name} ${current ? "· 目前" : "· 已解鎖"}</h3>
      <p>${band?.range || ""}</p>
      <p class="muted">${promo?.trialId && promo.trialId !== "level_band" ? new Date(promo.at).toLocaleDateString() + " 試煉晉升" : promo?.byLevel ? `Lv.${promo.byLevel} 晉升` : promo ? new Date(promo.at).toLocaleDateString() + " 晉升" : idn.id === 0 ? "開局" : ""}</p>
    </article>`;
  }).join("");

  const focusId =
    typeof growthFocus === "number" && growthFocus <= cur ? growthFocus : cur;
  const focusVis = getStageVisual(focusId);
  const focusIdn = getIdentity(focusId);
  const focusPromo = promotions.find((p) => p.to === focusId);
  const focusBand = bands.find((b) => b.id === focusId);

  return `
    <div class="growth-scroll-view chronicle-growth">
      <h3>人物成長</h3>
      <p class="lead">等級靠長卷與遊戲累積；稱謂同造型跟等級帶。點已解鎖的身份可看這一階。</p>
      <div class="growth-rail">${cards}</div>
      <div class="growth-focus thin-card">
        ${renderHeroStage(char, focusId, "hero", { gender: user.gender, priorityBoost: true, preferStageArt: true })}
        <div class="growth-focus-meta">
          <p class="realm-kicker">${realmLabel(focusId)} · ${focusBand?.range || ""} · ${focusVis.vibe}</p>
          <h3>${identityDisplayName(focusIdn, user.gender)}</h3>
          <p class="stage-quote">「${focusVis.quote}」</p>
          <p class="muted">${focusPromo?.trialId && focusPromo.trialId !== "level_band" ? `晉升於 ${new Date(focusPromo.at).toLocaleString()}` : focusPromo?.byLevel ? `Lv.${focusPromo.byLevel} 晉升` : focusPromo ? `晉升於 ${new Date(focusPromo.at).toLocaleString()}` : focusId === 0 ? "旅程起點" : "已解鎖造型"}</p>
        </div>
      </div>
    </div>`;
}

export function renderCuoshi(user, opts = {}) {
  const won = user.progress?.cuoshi || {};
  const ids = opts.ids;
  const list = ids?.length ? CUOSHI_BATTLES.filter((b) => ids.includes(b.id)) : CUOSHI_BATTLES;
  const cards = list.map(
    (b) => `
    <article class="chapter-card ${won[b.id]?.won ? "done" : ""}">
      <p class="eyebrow">${b.difficulty || "關卡"}</p>
      <h3>${b.title} ${won[b.id]?.won ? "✓" : ""}</h3>
      <p>${b.blurb}</p>
      <button type="button" class="btn ${won[b.id]?.won ? "ghost" : ""}" data-cuoshi="${b.id}">
        ${won[b.id]?.won ? "再戰一回" : "進入戰場"}
      </button>
    </article>`
  ).join("");
  const back = opts.inRun
    ? `<button type="button" class="btn ghost" data-run-abort>放棄闖關</button>`
    : opts.backUnit
    ? `<button type="button" class="btn ghost" data-games-unit="${opts.backUnit}">返回本單元</button>`
    : `<button type="button" class="btn ghost" data-goto="scroll">返回長卷</button>`;
  return `
  <section class="panel-paper cuoshi-view">
    ${opts.hud || ""}
    <p class="eyebrow ink-red">趣味關卡 · 錯史之戰</p>
    <h2>修復被改亂的史頁</h2>
    <p class="lead">Boss 是錯史本身：讀殘卷，撳出錯句，再揀修正。</p>
    ${opts.charms || ""}
    <div class="cuoshi-grid${opts.inRun ? " hidden" : ""}">${cards}</div>
    <div id="cuoshi-panel" class="hidden"></div>
    ${back}
  </section>`;
}

function bindHeroNameEdit(ctx) {
  const { render, toast, getUser, state } = ctx;
  document.getElementById("toggle-hero-name")?.addEventListener("click", () => {
    state.heroNameEdit = !state.heroNameEdit;
    render();
  });
  document.getElementById("cancel-hero-name")?.addEventListener("click", () => {
    state.heroNameEdit = false;
    render();
  });
  const input = document.getElementById("ingame-hero-name");
  if (!input) return;
  input.focus();
  input.select();
  const save = (raw) => {
    try {
      const name = normalizeHeroName(raw);
      updateUser((u) => {
        u.heroName = name;
      });
      state.heroNameEdit = false;
      toast(`角色名已改為「${name}」`);
      render();
    } catch (ex) {
      toast(ex.message);
    }
  };
  document.getElementById("reroll-hero-name")?.addEventListener("click", () => {
    const u = getUser?.() || {};
    save(pickRandomHeroName(u.gender, u.heroName));
  });
  document.getElementById("save-hero-name")?.addEventListener("click", () => {
    save(input.value);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      save(input.value);
    }
    if (e.key === "Escape") {
      e.preventDefault();
      state.heroNameEdit = false;
      render();
    }
  });
}

function bindFlavor(user, ctx) {
  const { state, render, toast } = ctx;
  appClick("[data-open-flavor]", () => {
    state.flavorOpen = true;
    render();
  });
  appClick("[data-flavor-pick]", (btn) => {
    const fresh = ctx.getUser?.() || user;
    const enc = todayEncounter(fresh);
    if (flavorDoneToday(fresh, enc.day)) {
      toast("今日機緣已遇");
      state.flavorOpen = false;
      render();
      return;
    }
    const opt = enc.options[Number(btn.dataset.flavorPick)];
    if (!opt) return;
    const nextHits = opt.good
      ? DAILY_FLAVOR_HITS
      : Math.min(DAILY_FLAVOR_HITS, flavorHitsToday(fresh, enc.day) + 1);
    updateUser((u) => {
      const p = u.progress || {};
      const prevDone = [...(p.flavor?.doneIds || []), ...(p.flavor?.seen || [])];
      p.flavor = {
        day: enc.day,
        hits: nextHits,
        id: enc.id,
        good: !!opt.good,
        reply: opt.reply,
        seen: [...(p.flavor?.seen || []).filter((id) => id !== enc.id), enc.id].slice(-48),
        doneIds: [...new Set([...prevDone, enc.id])].slice(-800),
      };
      u.progress = p;
    });
    ctx.submitAnswer?.(opt.good ? XP_REWARDS.flavorGood || 3 : 0, {
      correct: !!opt.good,
      wrong: !opt.good,
      qid: `flavor-${enc.day}-${nextHits}`,
      qText: enc.setup,
      source: "機緣",
      keepView: true,
      nudge: false,
    });
    const leftover = DAILY_FLAVOR_HITS - nextHits;
    toast(opt.good ? "今晚這句拆穿了" : leftover > 0 ? `${opt.reply}（仲有 ${leftover} 句）` : opt.reply);
    if (leftover <= 0) state.flavorOpen = false;
    render();
  });
}

const BOARD_SKILL = {
  pair: "recall",
  cause: "cause",
  ledger: "argue",
  confront: "source",
  route: "recall",
  verdict: "argue",
};

function boardAnswerMeta(play, meta = {}, correct) {
  return {
    correct: !!correct,
    wrong: !correct,
    game: true,
    skill: BOARD_SKILL[play.game] || "recall",
    topic: CHAPTERS[play.cid]?.topics?.[0] || "",
    chapterId: play.cid,
    qid: `board-${play.cid}-${play.sid}-${play.game === "pair" ? "pair" : meta.index ?? 0}`,
    qText: String(meta.qText || play.title || "互動關").slice(0, 160),
    source: "長卷",
    keepView: true,
  };
}

function finishBoardStage(ctx) {
  const play = ctx.state.stageBoard;
  if (!play || play._saved) return;
  play._saved = true;
  const user = ctx.getUser?.();
  const already = isStageCompleted(user?.progress?.chapters?.[play.cid]?.stages?.[play.sid]);
  const total = Number(play.total) || 0;
  const correct = play.misses ? Math.max(0, total - play.misses) : total;
  if (!already && total > 0) {
    if (play.game === "pair") {
      ctx.submitAnswer?.(XP_REWARDS.wordwallRound, boardAnswerMeta(play, { qText: play.title }, true));
    }
    let dropped = null;
    updateUser((u) => {
      dropped = completeStage(u, play.cid, play.sid, {
        mastered: masteryFromScore(correct, total),
        firstCorrect: correct,
        firstTotal: total,
        correct,
        total,
      });
    });
    pushRecent(`完成互動關：${play.title || play.sid}`);
    addXp(XP_REWARDS.chapterBonus || 20, { correct: true });
    ctx.queueRelic?.(dropped);
    ctx.toast?.(dropped ? `偶得「${dropped.name}」。本關已記入長卷` : "本關已記入長卷");
  } else {
    ctx.toast?.("本關早已完成");
  }
  clearBoardTimer(play);
  ctx.state.stageBoard = null;
  ctx.state.view = "chapter";
  ctx.state.scrollChapter = play.cid;
  ctx.state.scrollStage = play.sid;
  ctx.render?.();
}

export function bindJourney(user, ctx) {
  const { render, toast, state, reward } = ctx;

  appClick("[data-open-chapter]", (btn) => {
    const cid = btn.dataset.openChapter;
    clearBoardTimer(state.stageBoard);
    state.stageBoard = null;
    const ch = CHAPTERS[cid];
    if (!(ch?.stages || []).length) {
      toast("本章關卡製作中。");
      return;
    }
    if (!isChapterEnterable(user, cid)) {
      toast("先完成上一章，再入本章。");
      return;
    }
    state.scrollChapter = cid;
    state.scrollStage = null;
    state.view = "chapter";
    render();
  });

  appClick("[data-start-interact]", (btn) => {
    const [cid, sid] = btn.dataset.startInteract.split(":");
    if (!isChapterEnterable(user, cid)) {
      toast("先完成上一章，再入本章。");
      return;
    }
    const stage = CHAPTERS[cid]?.stages?.find((s) => s.id === sid);
    const game = stage?.gotoGame || "timeline";
    state.scrollChapter = cid;
    state.scrollStage = sid;
    clearBoardTimer(state.stageBoard);
    state.stageBoard = null;
    if (isBoardGame(game)) {
      state.stageInteract = { cid, sid, game, title: stage?.title || "" };
      state.stageBoard = createBoardPlay(stage, { cid, sid, title: stage?.title || "" });
      state.view = "chapter";
      render();
      return;
    }
    state.stageInteract = {
      cid,
      sid,
      game,
      title: stage?.title || "",
      timelineIds: stage?.timelineIds || null,
      dialogueIds: stage?.dialogueIds || null,
    };
    if (game === "dialogue") {
      state.dialogue = { id: stage?.dialogueIds?.[0] || "d_qin", step: 0, replied: false, good: 0 };
    }
    if (game === "timeline") {
      state.timeline = state.timeline || {};
      state.timeline.setId = stage?.timelineIds?.[0] || state.timeline.setId;
      state.timeline.shuffleId = null;
      state.timeline.roundItems = null;
      state.timeline.order = null;
      state.timeline.cleared = false;
      state.timeline.revealed = false;
    }
    state.view = game;
    render();
  });

  appClick("[data-retry-stage]", (btn) => {
    const [cid, sid] = btn.dataset.retryStage.split(":");
    if (!isChapterEnterable(user, cid)) {
      toast("先完成上一章，再入本章。");
      return;
    }
    const fresh = ctx.getUser?.() || user;
    const ch = CHAPTERS[cid];
    const stage = ch?.stages?.find((s) => s.id === sid);
    const raw = fresh.progress?.chapters?.[cid]?.stages?.[sid];
    const ids = reviewQuestionIds(raw);
    const drawN = Number(raw?.drawN) || 1;
    const qs = hydrateStageQuestions(fresh, stage, cid, ids, drawN);
    if (!stage || !qs.length) {
      toast("呢關搵唔到可重答嘅題");
      return;
    }
    updateUser((u) => {
      const p = u.progress || {};
      p.chapters = p.chapters || {};
      const chp = p.chapters[cid] || { stages: {} };
      chp.stages = chp.stages || {};
      const prev = chp.stages[sid];
      const rec = prev && typeof prev === "object" ? { ...prev } : {};
      rec.currentQids = qs.map((q) => q.id);
      chp.stages[sid] = rec;
      p.chapters[cid] = chp;
      u.progress = p;
    });
    state.scrollChapter = cid;
    state.scrollStage = sid;
    state.view = "chapter";
    state.bossStep = 0;
    state.bossPlay = null;
    const rec = stageRecord(raw);
    state.stageQuiz = {
      ...blankStageQuiz(),
      phase: "retry",
      wrong: qs,
      index: 0,
      retryCorrect: 0,
      retryTotal: qs.length,
      firstCorrect: rec?.firstCorrect || 0,
      firstTotal: rec?.firstTotal || qs.length,
      qidKey: qs.map((q) => q.id).join(","),
    };
    render();
  });

  appClick("[data-leave-quiz]", () => {
    clearBoardTimer(state.stageBoard);
    state.stageBoard = null;
    state.scrollStage = null;
    state.stageQuiz = blankStageQuiz();
    state.view = "chapter";
    render();
  });

  appClick("[data-enter-stage]", (btn) => {
    const [cid, sid] = btn.dataset.enterStage.split(":");
    if (!isChapterEnterable(user, cid)) {
      toast("先完成上一章，再入本章。");
      return;
    }
    if (state.stageBoard && (state.stageBoard.cid !== cid || state.stageBoard.sid !== sid)) {
      clearBoardTimer(state.stageBoard);
      state.stageBoard = null;
    }
    state.scrollChapter = cid;
    state.scrollStage = sid;
    state.view = "chapter";
    state.stageQuiz = blankStageQuiz();
    state.bossStep = 0;
    state.bossPlay = null;
    const chEnter = CHAPTERS[cid];
    const stageEnter = chEnter?.stages?.find((s) => s.id === sid);
    if (stageEnter?.questions?.length) bumpStageDraw(chEnter, stageEnter);
    render();
    setTimeout(() => {
      bindStageRuntime(ctx.getUser?.() || user, ctx);
    }, 0);
  });

  appClick("[data-finish-stage]", (btn) => {
    const [cid, sid] = btn.dataset.finishStage.split(":");
    let dropped = null;
    updateUser((u) => {
      dropped = completeStage(u, cid, sid);
    });
    pushRecent(`完成 ${CHAPTERS[cid]?.title || ""} · ${sid}`);
    addXp(XP_REWARDS.chapterBonus || 20, { correct: true });
    ctx.queueRelic?.(dropped);
    const hook = nextHook(cid, sid);
    toast(dropped ? `偶得「${dropped.name}」。${hook}` : hook);
    const nxt = nextStageAfter(cid, sid);
    const fresh = ctx.getUser?.() || user;
    if (nxt && isChapterEnterable(fresh, nxt.chapterId)) {
      state.scrollChapter = nxt.chapterId;
      state.scrollStage = nxt.stageId;
      state.stageQuiz = blankStageQuiz();
      state.bossStep = 0;
      state.bossPlay = null;
      state.view = "chapter";
    } else {
      state.scrollStage = null;
      state.view = "chapter";
    }
    render();
  });

  bindStageRuntime(user, ctx);
  bindPromote(user, ctx);
  bindNotes(user, ctx);
  bindCuoshi(user, ctx);
  bindHeroNameEdit(ctx);
  bindGrowth(user, ctx);
  if (ctx.state?.openBag) {
    const bag = document.querySelector(".home-more");
    if (bag) {
      bag.open = true;
      bag.scrollIntoView({ block: "nearest" });
    }
    ctx.state.openBag = false;
  }
  bindFlavor(user, ctx);
  bindFlavorSerial(user, ctx);

  const slot = document.getElementById("study-companion-slot");
  if (slot && ctx.getCharacter) {
    const char = ctx.getCharacter();
    const id = Number(slot.dataset.identity || 0);
    slot.outerHTML = renderStudyCompanion(char, id, "行囊已備。答題時我會在旁點一句。");
  }

  const play = state.stageBoard;
  if (play && state.view === "chapter" && document.querySelector(".board-play")) {
    const stage = CHAPTERS[play.cid]?.stages?.find((s) => s.id === play.sid);
    bindBoard(play, stage, {
      isCurrent: () => state.stageBoard === play,
      render,
      toast,
      onBack: () => {
        clearBoardTimer(state.stageBoard);
        state.stageBoard = null;
        render();
      },
      onHit: (meta) => {
        if (play.game === "pair") return;
        ctx.submitAnswer?.(XP_REWARDS.mcCorrect || 4, boardAnswerMeta(play, meta, true));
      },
      onMiss: (meta) => {
        ctx.submitAnswer?.(0, boardAnswerMeta(play, meta, false));
      },
      onClear: () => finishBoardStage(ctx),
    });
  }
}

function bindCuoshi(user, ctx) {
  const { state } = ctx;
  appClick("[data-cuoshi]", (btn) => {
    state.cuoshi = { id: btn.dataset.cuoshi, phase: "spot", miss: [] };
    paintCuoshi(ctx);
  });
  if (state.cuoshi?.id && document.getElementById("cuoshi-panel")) {
    paintCuoshi(ctx);
  }
}

function paintCuoshi(ctx) {
  const { state, toast } = ctx;
  const battle = getCuoshi(state.cuoshi.id);
  const panel = document.getElementById("cuoshi-panel");
  if (!panel || !battle) return;
  panel.classList.remove("hidden");
  document.querySelector(".cuoshi-grid")?.classList.add("hidden");
  panel.scrollIntoView({ block: "nearest" });
  if (state.cuoshi.phase === "done") {
    updateUser((u) => markCuoshiWon(u, battle.id));
    pushRecent(`戰勝錯史：${battle.title}`);
    addXp(XP_REWARDS.chapterBonus || 20, { correct: true });
    const repaired = battle.fix?.repaired || "";
    const nextBtn =
      ctx.state.unitRun?.phase === "play"
        ? `<button type="button" class="btn" data-run-next>下一關</button>`
        : `<button type="button" class="btn" data-cuoshi-back>返回關卡列表</button>`;
    panel.innerHTML = `
      <div class="trial-result">
        <h3>史頁已修復</h3>
        <p>你完成了「${battle.title}」。</p>
        ${repaired ? `<p class="cuoshi-repaired">改寫：${repaired}</p>` : ""}
        ${nextBtn}
      </div>`;
    toast("錯史之戰勝利！");
    bindCuoshiListBack(panel, ctx);
    state.cuoshi = null;
    return;
  }
  paintPageGame(panel, battle, state.cuoshi, ctx, {
    qidBase: `cuoshi-${battle.id}`,
    source: "錯史",
    onWin: () => {
      state.cuoshi.phase = "done";
      paintCuoshi(ctx);
    },
  });
}

function bindCuoshiListBack(host, ctx) {
  host.querySelectorAll("[data-cuoshi-back]").forEach((btn) => {
    btn.addEventListener("click", () => {
      ctx.state.cuoshi = null;
      ctx.render();
    });
  });
}

function paintPageGame(host, pack, play, ctx, opts) {
  const phase = play.phase || "spot";
  if (phase === "fix") paintPageFix(host, pack, play, ctx, opts);
  else paintPageSpot(host, pack, play, ctx, opts);
}

function paintPageSpot(host, pack, play, ctx, opts) {
  const { toast } = ctx;
  const lines = pack.lines || [];
  const wrong = wrongLineOf(pack);
  const bar = document.getElementById("boss-bar");
  if (bar) bar.style.width = "45%";
  if (!lines.length || !wrong) {
    host.innerHTML = `
      <div class="trial-result">
        <h3>此關未載入</h3>
        <p>請強制刷新頁面後再試。</p>
        <button type="button" class="btn" data-cuoshi-back>返回關卡列表</button>
      </div>`;
    bindCuoshiListBack(host, ctx);
    return;
  }
  const missCount = (play.miss || []).length;
  const hint =
    (play.forceHint || missCount >= 2) && pack.spotHint ? `<p class="cuoshi-hint">${pack.spotHint}</p>` : "";
  host.innerHTML = `
    <div class="cuoshi-folio">
      <p class="eyebrow">${pack.title || "殘卷"} · 辨錯</p>
      <div class="cuoshi-page">
        <p class="cuoshi-page-mark">殘卷</p>
        <h3 class="cuoshi-page-title">${pack.pageTitle || ""}</h3>
        <p class="muted">${pack.spotLead || "撳一撳，找出寫錯嘅一句。"}</p>
        ${hint}
        <div class="cuoshi-lines">
          ${lines
            .map((ln) => {
              const miss = (play.miss || []).includes(ln.id);
              return `<button type="button" class="cuoshi-line${miss ? " is-miss" : ""}" data-line="${ln.id}">${ln.text}${miss ? "<small>非此句，可再撳其他</small>" : ""}</button>`;
            })
            .join("")}
        </div>
      </div>
    </div>`;
  host.querySelectorAll("[data-line]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (play.locked) return;
      const id = btn.dataset.line;
      const ok = id === wrong.id;
      const line = lines.find((l) => l.id === id);
      ctx.submitAnswer?.(ok ? XP_REWARDS.mcCorrect || 8 : 0, {
        correct: ok,
        wrong: !ok,
        skill: pack.fix?.skill || "timeline",
        qid: `${opts.qidBase}-line-${id}`,
        qText: line?.text || "",
        source: opts.source || "錯史",
        chapterId: opts.chapterId || "",
        keepView: true,
      });
      if (!ok) {
        play.miss = [...new Set([...(play.miss || []), id])];
        toast("呢句無問題——再搵寫錯嗰句");
        paintPageSpot(host, pack, play, ctx, opts);
        return;
      }
      play.locked = true;
      play.phase = "fix";
      toast("搵到錯句！而家改返正確");
      paintPageFix(host, pack, play, ctx, opts);
    });
  });
}

function paintPageFix(host, pack, play, ctx, opts) {
  const { toast } = ctx;
  play.locked = false;
  const wrong = wrongLineOf(pack);
  const fix = pack.fix || { prompt: "", options: [], answer: 0 };
  const bar = document.getElementById("boss-bar");
  if (bar) bar.style.width = "75%";
  host.innerHTML = `
    <div class="cuoshi-folio">
      <p class="eyebrow">${pack.title || "殘卷"} · 修正</p>
      <div class="cuoshi-page">
        <p class="cuoshi-page-mark">殘卷</p>
        <h3 class="cuoshi-page-title">${pack.pageTitle || ""}</h3>
        <p class="cuoshi-wrong-quote">錯句：「${wrong?.text || ""}」</p>
        <div class="q-text">${fix.prompt || "呢句應該點改？"}</div>
        <div class="options">
          ${(fix.options || []).map((o, idx) => `<button type="button" class="option" data-fix="${idx}">${o}</button>`).join("")}
        </div>
      </div>
    </div>`;
  host.querySelectorAll("[data-fix]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (play.locked) return;
      const ok = Number(btn.dataset.fix) === Number(fix.answer);
      ctx.submitAnswer?.(ok ? XP_REWARDS.mcCorrect || 8 : 0, {
        correct: ok,
        wrong: !ok,
        skill: fix.skill || "recall",
        qid: `${opts.qidBase}-fix`,
        qText: fix.prompt || "",
        source: opts.source || "錯史",
        chapterId: opts.chapterId || "",
        keepView: true,
      });
      if (!ok) {
        toast("未中——再揀一次（可重試）");
        return;
      }
      play.locked = true;
      toast(fix.explain || "史頁已改妥");
      opts.onWin?.();
    });
  });
}

function blankStageQuiz() {
  return {
    index: 0,
    correct: 0,
    locked: false,
    pick: null,
    wrong: [],
    phase: "main",
    mastered: false,
    retried: false,
    corrected: false,
    firstCorrect: 0,
    firstTotal: 0,
    retryCorrect: 0,
  };
}

function bindStageRuntime(user, ctx) {
  const { state, render, toast, reward } = ctx;
  const quizRoot = document.getElementById("stage-quiz");
  if (quizRoot) {
    const ch = CHAPTERS[quizRoot.dataset.chapter];
    const stage = ch.stages.find((s) => s.id === quizRoot.dataset.stage);
    const qs = questionsOfStage(ctx.getUser?.() || user, ch, stage);
    const qidKey = qs.map((q) => q.id).join(",");
    const keepRetry = state.stageQuiz?.phase === "retry" && state.stageQuiz.qidKey === qidKey;
    if (!keepRetry && (!state.stageQuiz || state.stageQuiz.qidKey !== qidKey)) {
      state.stageQuiz = { ...blankStageQuiz(), qidKey };
    }
    paintQuiz(qs, state, ch, stage, ctx);
  }
  const bossRoot = document.getElementById("boss-stage");
  if (bossRoot) {
    paintBoss(bossRoot, ctx);
  }
}

function quizPool(qs, quiz) {
  return quiz.phase === "retry" ? quiz.wrong : qs;
}

function paintQuizSettle(qs, state, ch, stage, ctx) {
  const { render, toast } = ctx;
  const quiz = state.stageQuiz;
  const body = document.getElementById("sq-body");
  const prog = document.getElementById("sq-progress");
  if (!body) return;
  if (prog) prog.textContent = "本關結算";
  const firstC = quiz.firstCorrect ?? quiz.correct;
  const firstT = quiz.firstTotal || qs.length;
  const retryT = quiz.retryTotal || (quiz.wrong || []).length;
  const retryC = quiz.retryCorrect || 0;
  const status = quiz.mastered ? "已掌握" : quiz.corrected || quiz.retried ? "已完成修正" : "已完成";
  const need = Math.ceil(qs.length * STAGE_MASTERY_RATE);
  const nxt = nextStageAfter(ch.id, stage.id);
  const canRetry = !quiz.mastered && !quiz.corrected && !quiz.retried && (quiz.wrong || []).length;
  const retryLine =
    quiz.corrected || quiz.retried
      ? `<p class="settle-line ok"><strong>錯題修正</strong>：${retryC}／${retryT}</p>`
      : quiz.wrong?.length
        ? `<p class="settle-line wait"><strong>已掌握</strong>：首次 ${firstC}／${firstT}，未達八成（須答對 ${need} 題）。可做錯題重答，首次成績保留。</p>`
        : `<p class="settle-line wait"><strong>已掌握</strong>：首次 ${firstC}／${firstT}，未達八成</p>`;
  body.innerHTML = `
    <div class="stage-settle">
      <h2>本關結算</h2>
      <p class="play-tag ${quiz.mastered ? "is-ok" : "is-wait"}">${status}</p>
      <p class="settle-line ok"><strong>首次作答</strong>：${firstC}／${firstT}</p>
      ${
        quiz.mastered
          ? `<p class="settle-line ok"><strong>已掌握</strong>：準確率已達八成</p>`
          : retryLine
      }
      <p class="next-hook">${nextHook(ch.id, stage.id)}</p>
      <p class="muted">做過同識咗係兩件事。錯題重答唔會覆蓋首次成績。</p>
      <div class="row-actions">
        ${
          canRetry
            ? `<button type="button" class="btn play-go" id="sq-retry">開始錯題重答</button>`
            : ""
        }
        ${
          nxt
            ? `<button type="button" class="btn ${canRetry ? "play-quiet" : "play-go"}" data-enter-stage="${nxt.chapterId}:${nxt.stageId}">繼續前路</button>`
            : ""
        }
        <button type="button" class="btn ${canRetry || nxt ? "play-quiet" : "play-go"}" id="sq-back">返回關卡</button>
      </div>
    </div>`;
  document.getElementById("sq-retry")?.addEventListener("click", () => {
    quiz.phase = "retry";
    quiz.index = 0;
    quiz.locked = false;
    quiz.pick = null;
    quiz.retryCorrect = 0;
    quiz.retryTotal = (quiz.wrong || []).length;
    paintQuiz(qs, state, ch, stage, ctx);
  });
  document.getElementById("sq-back")?.addEventListener("click", () => {
    toast(status === "已掌握" ? "本關已掌握" : status === "已完成修正" ? "本關已完成修正" : "本關已完成（尚未掌握）");
    state.scrollStage = null;
    state.view = "chapter";
    render();
  });
  body.querySelector("[data-enter-stage]")?.addEventListener("click", (e) => {
    const btn = e.currentTarget;
    const [cid, sid] = btn.dataset.enterStage.split(":");
    if (!isChapterEnterable(ctx.getUser?.() || {}, cid)) {
      toast("先完成上一章，再入本章。");
      return;
    }
    state.scrollChapter = cid;
    state.scrollStage = sid;
    state.stageQuiz = blankStageQuiz();
    state.bossStep = 0;
    state.bossPlay = null;
    state.view = "chapter";
    const chNext = CHAPTERS[cid];
    const stageNext = chNext?.stages?.find((s) => s.id === sid);
    if (stageNext?.questions?.length) bumpStageDraw(chNext, stageNext);
    render();
  });
  const heading = body.querySelector(".stage-settle h2");
  if (heading) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
}

function advanceAfterNext(qs, state, ch, stage, ctx) {
  const quiz = state.stageQuiz;
  const pool = quizPool(qs, quiz);
  if (quiz.index + 1 < pool.length) {
    quiz.index += 1;
    quiz.locked = false;
    quiz.pick = null;
    paintQuiz(qs, state, ch, stage, ctx);
    return;
  }
  if (quiz.phase === "retry") {
    quiz.retried = true;
    quiz.corrected = true;
    quiz.retryTotal = (quiz.wrong || []).length;
    updateUser((u) =>
      settleStage(u, ch.id, stage.id, {
        completed: true,
        corrected: true,
        retried: true,
        retryCorrect: quiz.retryCorrect || 0,
        retryTotal: quiz.retryTotal,
      })
    );
    quiz.phase = "settle";
    paintQuizSettle(qs, state, ch, stage, ctx);
    return;
  }
  quiz.mastered = masteryFromScore(quiz.correct, qs.length);
  quiz.firstCorrect = quiz.correct;
  quiz.firstTotal = qs.length;
  let dropped = null;
  updateUser((u) => {
    dropped = settleStage(u, ch.id, stage.id, {
      completed: true,
      mastered: quiz.mastered,
      firstCorrect: quiz.correct,
      firstTotal: qs.length,
      correct: quiz.correct,
      total: qs.length,
      wrongQids: (quiz.wrong || []).map((q) => q.id).filter(Boolean),
    });
  });
  ctx.queueRelic?.(dropped);
  pushRecent(`完成關卡：${stage.title}${quiz.mastered ? "（已掌握）" : ""}`);
  addXp(XP_REWARDS.chapterBonus);
  quiz.phase = "settle";
  paintQuizSettle(qs, state, ch, stage, ctx);
}

function paintQuiz(qs, state, ch, stage, ctx) {
  const quiz = state.stageQuiz;
  if (quiz.phase === "settle") {
    paintQuizSettle(qs, state, ch, stage, ctx);
    return;
  }
  const pool = quizPool(qs, quiz);
  const i = quiz.index;
  const q = pool[i];
  const body = document.getElementById("sq-body");
  const prog = document.getElementById("sq-progress");
  if (!body) return;
  if (!q) {
    body.innerHTML = `<div class="play-state is-error" role="status"><p>題目未能載入。</p></div>`;
    return;
  }
  if (prog) {
    prog.textContent =
      quiz.phase === "retry" ? `錯題重答 ${i + 1} / ${pool.length}` : `進度 ${i + 1} / ${qs.length}`;
  }
  const last = i + 1 >= pool.length;
  const nextLabel =
    quiz.phase === "retry" ? (last ? "完成錯題重答" : "明白，下一題") : last ? "完成本關題目" : "明白，下一題";

  const paintQuestion = () => {
    body.innerHTML = `
    <div class="mission-box"><strong>【任務】</strong>${stage.goal}</div>
    <div class="q-text">${q.q}</div>
    <div class="options">
      ${q.options.map((o, idx) => `<button type="button" class="option" data-sq="${idx}">${String.fromCharCode(65 + idx)}. ${o}</button>`).join("")}
    </div>
    <div class="feedback hidden" id="sq-fb"></div>
    <div class="row-actions">
      <button type="button" class="btn play-quiet" id="sq-hint">查看提示</button>
    </div>`;
    document.getElementById("sq-hint")?.addEventListener("click", () => {
      ctx.toast(q.misconception || q.explain || "先排除明顯不合理的選項");
    });
    body.querySelectorAll("[data-sq]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (quiz.locked) return;
        const pick = Number(btn.dataset.sq);
        const ok = pick === q.answer;
        quiz.locked = true;
        quiz.pick = pick;
        const recorded = ctx.submitAnswer?.(ok ? XP_REWARDS.mcCorrect : 0, {
          correct: ok,
          wrong: !ok,
          topic: q.topic,
          skill: q.skill,
          qid: q.id,
          qText: q.q,
          chapterId: ch.id,
          source: quiz.phase === "retry" ? "錯題重答" : "關卡",
          keepView: true,
        });
        if (recorded?.duplicate) {
          quiz.locked = false;
          return;
        }
        if (recorded && recorded.ok === false) {
          quiz.locked = false;
          ctx.toast?.("這次作答未寫入，請再選一次。");
          return;
        }
        const fb = document.getElementById("sq-fb");
        fb.classList.remove("hidden");
        fb.innerHTML = ok
          ? `<strong>正確。</strong> ${q.explain || ""}`
          : `<strong>未正確。</strong> ${q.explain || ""}<br>常見誤解：${q.misconception || "再讀一次材料／選項。"}`;
        body.querySelectorAll("[data-sq]").forEach((b) => {
          b.disabled = true;
          const idx = Number(b.dataset.sq);
          if (idx === q.answer) b.classList.add("correct");
          else if (idx === pick) b.classList.add("wrong");
        });
        if (quiz.phase === "main") {
          if (ok) quiz.correct += 1;
          else if (!quiz.wrong.some((w) => w.id === q.id)) quiz.wrong.push(q);
        } else if (quiz.phase === "retry" && ok) {
          quiz.retryCorrect = (quiz.retryCorrect || 0) + 1;
        }
        const actions = body.querySelector(".row-actions");
        if (quiz.phase === "retry" && !ok) {
          actions.insertAdjacentHTML(
            "beforeend",
            `<button type="button" class="btn play-go" id="sq-again">再試一次</button>`
          );
          document.getElementById("sq-again")?.addEventListener("click", () => {
            quiz.locked = false;
            quiz.pick = null;
            paintQuestion();
          });
        } else {
          actions.insertAdjacentHTML(
            "beforeend",
            `<button type="button" class="btn play-go" id="sq-next">${nextLabel}</button>`
          );
          document.getElementById("sq-next")?.addEventListener("click", () => {
            advanceAfterNext(qs, state, ch, stage, ctx);
          });
        }
      });
    });
    const qText = body.querySelector(".q-text");
    if (qText) {
      qText.tabIndex = -1;
      qText.focus({ preventScroll: true });
    }
  };

  paintQuestion();
}

function paintBoss(root, ctx) {
  const { state, toast, render } = ctx;
  const ch = CHAPTERS[root.dataset.chapter];
  const stage = ch.stages.find((s) => s.id === root.dataset.stage);
  const ids = stage.boss?.ids || [];
  const key = `${ch.id}:${stage.id}`;
  if (!state.bossPlay || state.bossPlay.stageKey !== key || !state.bossPlay.packId) {
    const fresh = ctx.getUser?.() || {};
    const last = fresh.progress?.chapters?.[ch.id]?.stages?.[stage.id]?.lastBossId || "";
    const packId = nextBossId(ids, last);
    state.bossPlay = { stageKey: key, phase: "spot", miss: [], packId };
    if (packId) {
      updateUser((u) => {
        const p = u.progress || {};
        p.chapters = p.chapters || {};
        const chp = p.chapters[ch.id] || { stages: {} };
        chp.stages = chp.stages || {};
        const prev = chp.stages[stage.id];
        const rec =
          prev && typeof prev === "object" ? { ...prev } : prev === true ? { completed: true, mastered: true } : {};
        rec.lastBossId = packId;
        chp.stages[stage.id] = rec;
        p.chapters[ch.id] = chp;
        u.progress = p;
      });
    }
  }
  const pack = bossPack(state.bossPlay.packId);
  const body = document.getElementById("boss-body");
  if (!pack?.lines || !body) return;
  paintPageGame(body, pack, state.bossPlay, ctx, {
    qidBase: `boss-${ch.id}-${stage.id}-${state.bossPlay.packId}`,
    source: "關卡",
    chapterId: ch.id,
    onWin: () => {
      const bar = document.getElementById("boss-bar");
      if (bar) bar.style.width = "100%";
      let dropped = null;
      updateUser((u) => {
        dropped = completeStage(u, ch.id, stage.id, { mastered: true, correct: 2, total: 2 });
      });
      ctx.queueRelic?.(dropped);
      pushRecent("擊敗錯史·章節試煉");
      addXp(XP_REWARDS.chapterBonus, { correct: true });
      toast(dropped ? `史頁修復！偶得「${dropped.name}」` : "史頁修復完成！");
      state.bossPlay = null;
      state.scrollStage = null;
      state.view = "chapter";
      render();
    },
  });
}

function renderFinaleBoard(user, order) {
  const isFinale = order.gate?.isFinale || order.gate?.trialId === "trial_ascension";
  const finale = isFinale || user.identityId >= 6 ? getFinaleState(user) : null;
  if (!finale || !(order.canChallenge || order.trialPassed || user.identityId >= 6)) return "";
  return `
    <div class="finale-board">
      <h3>終章試煉：天下待定</h3>
      <p class="lead">三段試煉可分開完成。全部通過後即可登基，解鎖帝王／女帝稱謂與造型。</p>
      <div class="finale-segs">
        ${finale.segs
          .map(
            (s) => `
          <article class="chapter-card ${s.done ? "done" : ""}">
            <h3>${s.title} ${s.done ? "✓" : ""}</h3>
            <p>${s.blurb}</p>
            <p class="muted">${s.done ? `已通過（${Math.round(s.saved.avg)} 分）` : "尚未完成"}</p>
            <button type="button" class="btn ${s.done ? "ghost" : ""}" data-finale-seg="${s.id}"
              ${order.canChallenge || order.trialPassed || user.identityId >= 6 ? "" : "disabled"}>
              ${s.done ? "重溫本段" : "開始本段"}
            </button>
          </article>`
          )
          .join("")}
      </div>
      ${
        finale.allDone
          ? `<p class="ink-gold">三段皆過——可確認登基，解鎖帝王／女帝。</p>`
          : ""
      }
    </div>`;
}

function bindPromote(user, ctx) {
  const { state, render, toast } = ctx;
  document.getElementById("btn-confirm-promote")?.addEventListener("click", () => {
    const fromId = ctx.getUser()?.identityId ?? 0;
    let toId = null;
    let name = "";
    updateUser((u) => {
      const r = applyPromotion(u);
      if (r.ok) {
        toId = r.identityId;
        name = identityDisplayName(getIdentity(r.identityId), u.gender);
        pushRecent(`晉升為${name}`);
      } else toast(r.reason);
    });
    if (name && toId != null) {
      addXp(XP_REWARDS.trialPassBonus || 40, { correct: true });
      state.promoteReveal = { fromId, toId };
      render();
    }
  });
  document.getElementById("btn-trial")?.addEventListener("click", () => {
    const order = buildPromotionOrder(ctx.getUser());
    if (order.trialPassed) {
      document.getElementById("btn-confirm-promote")?.click();
      return;
    }
    if (!order.canChallenge) {
      toast("尚未解鎖試煉");
      return;
    }
    state.trial = { id: order.trialId, index: 0, answers: [], segId: null };
    paintTrial(ctx);
  });
  appClick("[data-finale-seg]", (btn) => {
    state.trial = {
      id: "trial_ascension",
      segId: btn.dataset.finaleSeg,
      index: 0,
      answers: [],
    };
    paintTrial(ctx);
  });
}

export function bindGrowth(user, ctx) {
  appClick("[data-growth-pick]", (btn) => {
    ctx.state.growthFocus = Number(btn.dataset.growthPick);
    ctx.state.view = "chronicle";
    ctx.render();
  });
}

function paintTrial(ctx) {
  const { state, toast, render } = ctx;
  const trial = getTrialData(state.trial.id);
  const panel = document.getElementById("trial-panel");
  if (!panel || !trial) return;
  panel.classList.remove("hidden");
  panel.scrollIntoView({ behavior: "smooth", block: "nearest" });
  const seg = state.trial.segId
    ? (trial.segments || []).find((s) => s.id === state.trial.segId)
    : null;
  const scoringTrial = seg
    ? { ...trial, segments: undefined, parts: seg.parts || [], title: `${trial.title} · ${seg.title}` }
    : trial;
  const parts = flattenTrialParts(scoringTrial);
  const i = state.trial.index;
  if (i >= parts.length) {
    const result = scoreTrial(scoringTrial, state.trial.answers);
    const fromId = ctx.getUser()?.identityId ?? 0;
    let promoted = null;
    updateUser((u) => {
      if (seg) {
        saveFinaleSegment(u, seg.id, result, state.trial.answers);
      } else {
        u.progress.trials[trial.id] = {
          passed: result.passed,
          avg: result.avg,
          at: Date.now(),
          fails: result.fails,
        };
        if (result.passed) {
          const r = applyPromotion(u);
          if (r.ok) {
            promoted = {
              toId: r.identityId,
              name: identityDisplayName(getIdentity(r.identityId), u.gender),
            };
          }
        }
      }
    });
    if (promoted) {
      addXp(XP_REWARDS.trialPassBonus || 40, { correct: true });
      pushRecent(`晉升為${promoted.name}`);
      state.promoteReveal = { fromId, toId: promoted.toId };
      toast(`試煉通過！晉升為「${promoted.name}」`);
      render();
      return;
    }
    panel.innerHTML = `
      <div class="trial-result">
        <h3>${result.passed ? (seg ? "本段通過" : "試煉通過") : "尚未通過——進度保留"}</h3>
        <p>總分 ${Math.round(result.avg)}｜史料 ${Math.round(result.sourceAvg)}｜論證 ${Math.round(result.argueAvg)}</p>
        ${
          result.passed
            ? `<p>${seg ? "可繼續下一段。" : "可按「確認晉升」完成身份躍升。"}</p>`
            : `<ul>${result.fails.map((f) => `<li>${f}</li>`).join("")}</ul>
               <p>完成補強後可再挑戰<strong>另一組同等難度</strong>（唔使等日數）。</p>`
        }
        <button type="button" class="btn" data-goto="home">返回行旅</button>
      </div>`;
    if (result.passed) {
      pushRecent(seg ? `通過終章·${seg.title}` : `通過${trial.title}`);
      toast(seg ? "本段通過！進度已儲存" : "試煉通過！可確認晉升");
    } else toast("未通過——看看弱項再練");
    return;
  }
  const part = parts[i];
  panel.innerHTML = `
    <div class="trial-q stage-play">
      <p class="eyebrow">考核 ${i + 1}/${parts.length} · 提示較少</p>
      <h3>${seg ? seg.title : trial.title}</h3>
      <div class="q-text">${part.q}</div>
      ${
        part.options
          ? `<div class="options">${part.options
              .map((o, idx) => `<button type="button" class="option" data-ta="${idx}">${o}</button>`)
              .join("")}</div>`
          : `<textarea id="ta-input" rows="3" placeholder="寫出關鍵詞／短句即可（史實準確、證據相關、解釋合理）"></textarea>
             <button type="button" class="btn" id="ta-submit">提交</button>`
      }
    </div>`;
  const submit = (ans) => {
    state.trial.answers[i] = ans;
    if (part.type === "argue" || (!part.options && part.skill === "argue")) {
      updateUser((u) =>
        queueReview(u, {
          trialId: trial.id,
          trialTitle: seg ? seg.title : trial.title,
          q: part.q,
          answer: ans,
        })
      );
    }
    state.trial.index++;
    paintTrial(ctx);
  };
  panel.querySelectorAll("[data-ta]").forEach((btn) =>
    btn.addEventListener("click", () => submit(Number(btn.dataset.ta)))
  );
  document.getElementById("ta-submit")?.addEventListener("click", () => {
    submit(document.getElementById("ta-input")?.value || "");
  });
}

export function renderNotes(user) {
  const notes = user.progress?.wrongNotes || [];
  const open = notes.filter((n) => n.status !== "mastered");
  const groups = {};
  open.forEach((n) => {
    groups[n.tag] = groups[n.tag] || [];
    groups[n.tag].push(n);
  });
  const cards = Object.entries(groups)
    .map(
      ([tag, list]) => `
    <article class="note-card">
      <h3>${tag}</h3>
      ${list
        .slice(0, 5)
        .map(
          (n) => `
        <div class="note-item">
          <p><strong>我錯喺邊：</strong>${n.qText}</p>
          <p class="muted">簡短重溫：先分清時序／因果／史料，再答新題。</p>
          <button type="button" class="btn ghost" data-master-note="${n.id}">蓋上「已掌握」</button>
        </div>`
        )
        .join("")}
    </article>`
    )
    .join("");

  return `
  <section class="panel-paper">
    <p class="eyebrow ink-red">待考札記</p>
    <h2>待考札記</h2>
    <p class="lead">長卷關卡結算可重答錯題；呢度只記尚未掌握嘅弱項，蓋章後再戰。</p>
    <div class="note-grid">${cards || "<p>暫無未掌握錯題。繼續長卷吧。</p>"}</div>
    <div class="row-actions">
      <button type="button" class="btn ghost" data-goto="home">返回行旅</button>
      <button type="button" class="btn" data-goto="scroll">去長卷</button>
    </div>
  </section>`;
}

function bindNotes(user, ctx) {
  document.querySelectorAll("[data-master-note]").forEach((btn) => {
    btn.addEventListener("click", () => {
      updateUser((u) => markNoteMastered(u, btn.dataset.masterNote));
      addXp(Math.max(1, Math.round(XP_REWARDS.remedialBonus * 0.5)), { correct: true });
      ctx.toast("已蓋章：已掌握");
      ctx.render();
    });
  });
}

export function renderChronicle(user, char, growthFocus) {
  const entries = chronicleEntries(user);
  const relics = user.progress?.relics || [];
  const name = heroDisplayName(user, char);
  const rows = entries.length
    ? entries
        .map(
          (e) => `<li class="ledger-${e.kind}">
      <time>${e.when}</time>
      <span class="ledger-mark">${e.kind === "promote" ? "晉升" : "入冊"}</span>
      <span class="ledger-title">${e.title}</span>
    </li>`
        )
        .join("")
    : `<li class="ledger-empty">尚未入冊。去長卷過關或打錯史，史頁就會寫入呢度。</li>`;
  const chip = serialGoalChip(user);
  const stamps = relics.length || chip
    ? `<div class="chronicle-seals">
        <h3>信物印記</h3>
        <div class="relic-tray">${relics
          .map((r) => `<span class="relic-stamp" title="${String(r.hint || "").replace(/"/g, "&quot;")}">${r.name}</span>`)
          .join("")}${chip}</div>
      </div>`
    : "";
  return `
  <section class="panel-paper chronicle">
    <p class="eyebrow ink-red">私人藏本</p>
    <h2>我的史冊</h2>
    <p class="lead">過關、錯史、晉升按時間入冊。人物成長亦記在這本冊裡。</p>
    ${growthScrollHtml(user, char, growthFocus)}
    <h3>入冊記錄</h3>
    <ol class="chronicle-ledger">${rows}</ol>
    ${stamps}
    <p class="chronicle-colophon">${name} 記</p>
  </section>`;
}

function restoredLabel(r) {
  if (r.chapterId === "cuoshi") {
    return getCuoshi(r.stageId)?.title || "錯史之戰";
  }
  const ch = CHAPTERS[r.chapterId];
  if (!ch) return r.stageId || r.chapterId;
  const st = (ch.stages || []).find((s) => s.id === r.stageId);
  return `${chapterShortTitle(ch)} · ${st?.title || r.stageId}`;
}

function chronicleWhen(at) {
  if (!at) return "";
  try {
    return new Date(at).toLocaleDateString("zh-HK");
  } catch {
    return "";
  }
}

function chronicleEntries(user) {
  const c = user.progress?.chronicle || {};
  const seen = new Set();
  const restored = [];
  for (const r of c.restored || []) {
    const key = `${r.chapterId}:${r.stageId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    restored.push({
      at: r.at || 0,
      kind: "restore",
      title: restoredLabel(r),
      when: chronicleWhen(r.at),
    });
  }
  const promos = (c.promotions || []).map((p) => ({
    at: p.at || 0,
    kind: "promote",
    title: `晉升為「${identityDisplayName(getIdentity(p.to), user.gender)}」`,
    when: chronicleWhen(p.at),
  }));
  return [...restored, ...promos].sort((a, b) => (a.at || 0) - (b.at || 0));
}

function appClick(sel, fn) {
  document.querySelectorAll(sel).forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      fn(el);
    });
  });
}
