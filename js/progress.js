/**
 * 晉升條件評估、掌握度、錯題札記、章節進度
 */
import { levelFromXp } from "./data/levels.js?v=rad180";
import {
  getIdentity,
  identityDisplayName,
  nextIdentity,
  gateFor,
  outfitForIdentity,
  IDENTITY_DISCLAIMER,
  migrateIdentityId,
  STARTING_IDENTITY_ID,
  IDENTITIES,
} from "./data/identities.js?v=rad180";
import { CHAPTERS, REMEDIALS } from "./data/chapters.js?v=rad180";
import { relicFor, isoDay } from "./data/flavor.js?v=rad180";
import { WHEEL_SLICES } from "./data/wheel.js?v=rad180";
import { ARENA_RIVALS, rivalWeekScore, weekId } from "./data/arena.js?v=rad180";
import { getTrial } from "./data/trials.js";
import { stageIdFromLevel, stageIdForUser, syncIdentityToLevel, levelBandLines, nextStageMinLevel, LEVEL_STAGE_BANDS } from "./data/levelStage.js?v=rad180";

export {
  IDENTITY_DISCLAIMER,
  outfitForIdentity,
  getIdentity,
  identityDisplayName,
  STARTING_IDENTITY_ID,
  IDENTITIES,
  stageIdFromLevel,
  stageIdForUser,
  syncIdentityToLevel,
  levelBandLines,
  nextStageMinLevel,
  LEVEL_STAGE_BANDS,
};

function clamp01(n) {
  return Math.min(1, Math.max(0, n));
}

export function ensureProgress(user) {
  if (!user.progress) {
    user.progress = {
      identityId: user.identityId || 0,
      chapters: {},
      mastery: {},
      skills: {},
      wrongNotes: [],
      remedials: {},
      trials: {},
      chronicle: { promotions: [], restored: [], quotes: [] },
      recent: [],
    };
  }
  if (typeof user.identityId !== "number") user.identityId = STARTING_IDENTITY_ID;
  user.progress.relics = user.progress.relics || [];
  user.progress.flavor = user.progress.flavor || {};
  user.progress.score = Number(user.progress.score) || 0;
  user.progress.charms = user.progress.charms || {};
  user.progress.visit = user.progress.visit || { day: "", streak: 0 };
  user.progress.homeRun = user.progress.homeRun || null;
  user.progress.arena = user.progress.arena || {};
  user.progress.wheel = user.progress.wheel || {};
  const w = user.progress.wheel;
  w.lastSpin = w.lastSpin || "";
  w.dayCorrect = w.dayCorrect || "";
  w.todayCorrect = Number(w.todayCorrect) || 0;
  if (typeof w.charges !== "number") {
    const day = isoDay();
    w.charges = w.lastSpin !== day && w.dayCorrect === day && w.todayCorrect >= 1 ? 1 : 0;
  }
  w.charges = Math.max(0, Number(w.charges) || 0);
  return user.progress;
}

export function ensureArena(user, day = isoDay()) {
  const p = ensureProgress(user);
  const a = p.arena || {};
  p.arena = a;
  const week = weekId();
  if (a.day && a.day !== day) {
    a.yesterdayScore = Number(a.todayScore) || 0;
    a.todayScore = 0;
  }
  if (!a.day) a.todayScore = Number(a.todayScore) || 0;
  a.day = day;
  if (a.week !== week) {
    a.week = week;
    a.weekScore = 0;
  }
  a.weekScore = Number(a.weekScore) || 0;
  a.todayScore = Number(a.todayScore) || 0;
  a.yesterdayScore = Number(a.yesterdayScore) || 0;
  a.bestStreak = Math.max(Number(a.bestStreak) || 0, Number(user.streak) || 0);
  return a;
}

export function arenaStandings(user) {
  const a = ensureArena(user);
  const mine = {
    id: "you",
    name: "你",
    you: true,
    score: a.weekScore,
  };
  const rows = [
    mine,
    ...ARENA_RIVALS.map((r) => ({
      id: r.id,
      name: r.name,
      vibe: r.vibe,
      you: false,
      score: rivalWeekScore(r.id, a.week),
    })),
  ].sort((x, y) => y.score - x.score || (x.you ? -1 : 1));
  const rank = rows.findIndex((r) => r.you) + 1;
  const ahead = rows.filter((r) => !r.you && r.score > mine.score).pop();
  const chase = ahead ? { name: ahead.name, need: ahead.score - mine.score + 1 } : null;
  return {
    week: a.week,
    todayScore: a.todayScore,
    yesterdayScore: a.yesterdayScore,
    weekScore: a.weekScore,
    bestStreak: a.bestStreak,
    streak: Number(user.streak) || 0,
    rank,
    total: rows.length,
    rows,
    chase,
    lead: !chase,
  };
}

export function userSnapshot(user) {
  const p = ensureProgress(user);
  const stageId = stageIdForUser(user);
  const identity = getIdentity(stageId);
  const next = nextIdentity(stageId);
  const lv = levelFromXp(user.xp);
  return {
    identity,
    identityName: identityDisplayName(identity, user.gender),
    next,
    nextName: next ? identityDisplayName(next, user.gender) : null,
    level: lv,
    outfit: outfitForIdentity(stageId, user.gender),
    stageId,
    progress: p,
    score: p.score || 0,
  };
}

/** 答題紀錄：唯一函式。掌握度／札記／統計只喺呢度改。 */
let attemptSeq = 0;
export function makeAttemptId() {
  attemptSeq += 1;
  return `att-${Date.now().toString(36)}-${attemptSeq.toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function hasAttempt(user, recordId) {
  const id = String(recordId || "");
  if (!id) return false;
  if ((user?.attemptIds || []).includes(id)) return true;
  return (user?.quizLog || []).some((e) => e.recordId === id);
}

export function recordAttempt(user, payload = {}) {
  const recordId = String(payload.recordId || "").trim();
  if (!recordId) return { ok: false, duplicate: false, reason: "missing-id" };
  if (hasAttempt(user, recordId)) return { ok: false, duplicate: true, recordId };

  const qid = payload.qid || "";
  const seenQid = !!(qid && user.answered?.[qid]);
  const correct = !!payload.correct && !payload.wrong;
  const wrong = !!payload.wrong || payload.correct === false;
  const qText = String(payload.qText || "").slice(0, 160);
  const skill = payload.skill || "";
  const topic = payload.topic || "";
  const beforeArena = arenaStandings(user);

  user.attemptIds = [recordId, ...(user.attemptIds || [])].slice(0, 400);
  user.quizLog = user.quizLog || [];
  user.quizLog.unshift({
    recordId,
    at: Date.now(),
    qid,
    qText,
    correct,
    grade: payload.grade || "",
    topic,
    skill,
    source: payload.source || (payload.game ? "遊戲" : "答題"),
    chapterId: payload.chapterId || "",
  });
  user.quizLog = user.quizLog.slice(0, 250);

  user.stats = user.stats || { correct: 0, wrong: 0, games: 0 };
  if (correct) {
    user.stats.correct = (user.stats.correct || 0) + 1;
    user.streak = (user.streak || 0) + 1;
  } else if (wrong) {
    user.stats.wrong = (user.stats.wrong || 0) + 1;
    user.streak = 0;
  }
  if (payload.game) user.stats.games = (user.stats.games || 0) + 1;
  if (qid) {
    user.answered = user.answered || {};
    user.answered[qid] = true;
  }

  const p = ensureProgress(user);
  if (correct) {
    const gained = seenQid ? 2 : 10;
    p.score = (p.score || 0) + gained;
    const arena = ensureArena(user);
    arena.todayScore += gained;
    arena.weekScore += gained;
    const day = isoDay();
    if (p.wheel.dayCorrect !== day) {
      p.wheel.dayCorrect = day;
      p.wheel.todayCorrect = 0;
    }
    p.wheel.todayCorrect = (p.wheel.todayCorrect || 0) + 1;
    p.wheel.charges = (Number(p.wheel.charges) || 0) + 1;
  }
  const bump = (obj, key, ok) => {
    if (!key) return;
    const cur = obj[key] || 0.35;
    obj[key] = clamp01(ok ? cur + 0.08 : cur - 0.03);
  };
  if (topic) bump(p.mastery, topic, correct);
  if (skill) bump(p.skills, skill, correct);

  if (wrong && qText) {
    p.wrongNotes = p.wrongNotes || [];
    const exists = p.wrongNotes.find((n) => n.qid === qid);
    if (!exists) {
      p.wrongNotes.unshift({
        id: `wn-${Date.now()}`,
        qid: qid || `x-${Date.now()}`,
        skill: skill || "recall",
        tag: skillTagLabel(skill || "recall"),
        qText: String(qText).slice(0, 120),
        status: "open",
        at: Date.now(),
      });
      p.wrongNotes = p.wrongNotes.slice(0, 40);
    }
  }

  if (correct && payload.chapterId && CHAPTERS[payload.chapterId]) {
    const ch = p.chapters[payload.chapterId] || { correct: 0, stages: {} };
    ch.correct = (ch.correct || 0) + 1;
    p.chapters[payload.chapterId] = ch;
  }

  const arena = ensureArena(user);
  arena.bestStreak = Math.max(Number(arena.bestStreak) || 0, Number(user.streak) || 0);
  const afterArena = arenaStandings(user);
  return {
    ok: true,
    duplicate: false,
    recordId,
    overtook: afterArena.rank < beforeArena.rank,
    rank: afterArena.rank,
    lead: afterArena.lead,
    chase: afterArena.chase,
  };
}

export const STAGE_MASTERY_RATE = 0.8;

export function stageRecord(raw) {
  if (!raw) return null;
  if (raw === true) {
    return {
      completed: true,
      mastered: true,
      corrected: false,
      retried: false,
      firstCorrect: 0,
      firstTotal: 0,
      retryCorrect: 0,
      retryTotal: 0,
      correct: 0,
      total: 0,
    };
  }
  const retried = !!raw.retried || !!raw.corrected;
  const hasFirst = raw.firstTotal != null && Number(raw.firstTotal) > 0;
  const firstCorrect = hasFirst ? Number(raw.firstCorrect) || 0 : Number(raw.correct) || 0;
  const firstTotal = hasFirst ? Number(raw.firstTotal) || 0 : Number(raw.total) || 0;
  // 舊資料：錯題重答會把成績寫成滿分並標「已掌握」。只保留首次達八成先算掌握。
  const mastered = hasFirst
    ? masteryFromScore(firstCorrect, firstTotal)
    : retried
      ? false
      : !!raw.mastered;
  return {
    completed: !!raw.completed,
    mastered,
    corrected: !!raw.corrected || retried,
    retried,
    firstCorrect,
    firstTotal,
    retryCorrect: Number(raw.retryCorrect) || 0,
    retryTotal: Number(raw.retryTotal) || 0,
    correct: firstCorrect,
    total: firstTotal,
  };
}

export function isStageCompleted(raw) {
  return !!stageRecord(raw)?.completed;
}

export function isStageMastered(raw) {
  return !!stageRecord(raw)?.mastered;
}

export function isStageCorrected(raw) {
  const rec = stageRecord(raw);
  return !!(rec?.corrected && !rec?.mastered);
}

export function stageStatusLabel(rec) {
  if (!rec) return "可進入";
  if (rec.mastered) return "已掌握";
  if (rec.corrected) return "已完成修正";
  if (rec.completed) return "已完成";
  return "可進入";
}

export function masteryFromScore(correct, total) {
  const t = Number(total) || 0;
  if (t <= 0) return false;
  return Number(correct) / t >= STAGE_MASTERY_RATE;
}

export function skillTagLabel(skill) {
  const map = {
    timeline: "時序未明",
    cause: "因果待辨",
    source: "史料待證",
    argue: "論證待練",
    recall: "基礎待固",
  };
  return map[skill] || "待重修";
}

export function settleStage(user, chapterId, stageId, info = {}) {
  const p = ensureProgress(user);
  const ch = p.chapters[chapterId] || { correct: 0, stages: {} };
  ch.stages = ch.stages || {};
  const prev = stageRecord(ch.stages[stageId]) || {
    completed: false,
    mastered: false,
    corrected: false,
    retried: false,
    firstCorrect: 0,
    firstTotal: 0,
    retryCorrect: 0,
    retryTotal: 0,
    correct: 0,
    total: 0,
  };
  const firstLocked = prev.firstTotal > 0;
  const firstCorrect = firstLocked
    ? prev.firstCorrect
    : info.firstCorrect != null
      ? Number(info.firstCorrect)
      : info.correct != null
        ? Number(info.correct)
        : prev.firstCorrect;
  const firstTotal = firstLocked
    ? prev.firstTotal
    : info.firstTotal != null
      ? Number(info.firstTotal)
      : info.total != null
        ? Number(info.total)
        : prev.firstTotal;
  const rec = {
    completed: prev.completed || !!info.completed,
    mastered: firstLocked ? prev.mastered : !!info.mastered,
    corrected: prev.corrected || !!info.corrected || !!info.retried,
    retried: prev.retried || !!info.retried || !!info.corrected,
    firstCorrect,
    firstTotal,
    retryCorrect: info.retryCorrect != null ? Number(info.retryCorrect) : prev.retryCorrect,
    retryTotal: info.retryTotal != null ? Number(info.retryTotal) : prev.retryTotal,
    correct: firstCorrect,
    total: firstTotal,
    at: Date.now(),
  };
  const prevRaw = ch.stages[stageId] && typeof ch.stages[stageId] === "object" ? ch.stages[stageId] : {};
  const wrongQids = Array.isArray(info.wrongQids)
    ? info.wrongQids.filter(Boolean)
    : Array.isArray(prevRaw.wrongQids)
      ? prevRaw.wrongQids
      : [];
  ch.stages[stageId] = {
    ...rec,
    drawN: prevRaw.drawN,
    lastQids: prevRaw.currentQids || prevRaw.lastQids,
    currentQids: [],
    wrongQids,
    ...(prevRaw.lastBossId ? { lastBossId: prevRaw.lastBossId } : {}),
  };
  const meta = CHAPTERS[chapterId];
  if (meta?.stages?.every((s) => isStageCompleted(ch.stages[s.id]))) ch.done = true;
  p.chapters[chapterId] = ch;
  p.chronicle = p.chronicle || { promotions: [], restored: [], quotes: [] };
  let dropped = null;
  if (!prev.completed && rec.completed) {
    p.chronicle.restored.push({ chapterId, stageId, at: Date.now() });
    dropped = grantRelic(user, chapterId, stageId);
  }
  return dropped;
}

/** 首次過關偶得信物；重玩唔再發。 */
export function grantRelic(user, chapterId, stageId) {
  const spec = relicFor(chapterId, stageId);
  if (!spec) return null;
  return grantNamedRelic(user, spec);
}

/** 學生自選的收藏目標。同一 id 只入帳一次。 */
export function grantNamedRelic(user, spec) {
  if (!spec?.id) return null;
  const p = ensureProgress(user);
  p.relics = p.relics || [];
  if (p.relics.some((r) => r.id === spec.id)) return null;
  p.relics.push({ id: spec.id, name: spec.name, hint: spec.hint, at: Date.now() });
  return spec;
}

export function charmBag(user) {
  const p = ensureProgress(user);
  p.charms = p.charms || {};
  return p.charms;
}

export function charmCount(user, id) {
  return Math.max(0, Number(charmBag(user)[id]) || 0);
}

export function grantCharm(user, id, n = 1) {
  if (!id) return;
  const bag = charmBag(user);
  bag[id] = (Number(bag[id]) || 0) + n;
}

export function consumeCharm(user, id) {
  const bag = charmBag(user);
  const n = Number(bag[id]) || 0;
  if (n < 1) return false;
  bag[id] = n - 1;
  return true;
}

function prevIsoDay(day) {
  const [y, m, d] = String(day).split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() - 1);
  return isoDay(dt);
}

/** 每日打開計連歸；每滿 3 日送一張續燈（唔加史績）。 */
export function touchDailyVisit(user, day = isoDay()) {
  const p = ensureProgress(user);
  p.visit = p.visit || { day: "", streak: 0 };
  const v = p.visit;
  if (v.day === day) return { streak: v.streak || 1, granted: false };
  const prev = v.day && v.day === prevIsoDay(day) ? (Number(v.streak) || 0) + 1 : 1;
  v.day = day;
  v.streak = prev;
  let granted = false;
  if (prev > 0 && prev % 3 === 0) {
    grantCharm(user, "lamp");
    granted = true;
  }
  return { streak: prev, granted };
}

export function visitStreak(user) {
  return Math.max(0, Number(ensureProgress(user).visit?.streak) || 0);
}

export function getHomeRun(user) {
  const run = ensureProgress(user).homeRun;
  if (!run?.unitId || !Array.isArray(run.steps) || !run.steps.length) return null;
  return run;
}

export function setHomeRun(user, run) {
  const p = ensureProgress(user);
  if (!run || run.phase !== "play" || !run.unitId) {
    p.homeRun = null;
    return;
  }
  p.homeRun = {
    unitId: run.unitId,
    lives: Math.max(0, Number(run.lives) || 0),
    combo: Number(run.combo) || 0,
    step: Math.max(0, Number(run.step) || 0),
    steps: [...run.steps],
    phase: "play",
  };
}

export function clearHomeRun(user) {
  ensureProgress(user).homeRun = null;
}

export function wheelStatus(user, day = isoDay()) {
  const p = ensureProgress(user);
  const w = p.wheel || {};
  const todayCorrect = w.dayCorrect === day ? w.todayCorrect || 0 : 0;
  const charges = Math.max(0, Number(w.charges) || 0);
  return {
    score: p.score || 0,
    todayCorrect,
    charges,
    lastPrize: w.lastPrize || null,
    canSpin: charges >= 1,
    charms: { ...charmBag(user) },
  };
}

export function applyWheelPrize(user, sliceIndex, day = isoDay()) {
  const slice = WHEEL_SLICES[sliceIndex];
  if (!slice) return { ok: false, reason: "bad-slice" };
  const st = wheelStatus(user, day);
  if (st.charges < 1) return { ok: false, reason: "need-correct" };
  const p = ensureProgress(user);
  p.wheel.charges = Math.max(0, (Number(p.wheel.charges) || 0) - 1);
  const xp = Number(slice.xp) || 0;
  const charm = slice.charm || "";
  if (charm) grantCharm(user, charm);
  p.wheel.lastSpin = day;
  p.wheel.lastPrize = { id: slice.id, label: slice.label, xp, charm, at: Date.now() };
  p.wheel.log = [{ ...p.wheel.lastPrize }, ...(p.wheel.log || [])].slice(0, 20);
  return { ok: true, slice };
}

/** 標記本關已完成（未必然掌握）。故事／互動關用。 */
export function completeStage(user, chapterId, stageId, extra = {}) {
  return settleStage(user, chapterId, stageId, {
    completed: true,
    mastered: !!extra.mastered,
    corrected: extra.corrected,
    correct: extra.correct,
    total: extra.total,
    firstCorrect: extra.firstCorrect,
    firstTotal: extra.firstTotal,
    retryCorrect: extra.retryCorrect,
    retryTotal: extra.retryTotal,
    retried: extra.retried,
  });
}

export function markRemedial(user, remedialId) {
  const p = ensureProgress(user);
  const r = REMEDIALS[remedialId];
  if (!r) return;
  p.remedials[remedialId] = (p.remedials[remedialId] || 0) + 1;
}

export function markNoteMastered(user, noteId) {
  const p = ensureProgress(user);
  const n = (p.wrongNotes || []).find((x) => x.id === noteId);
  if (n) n.status = "mastered";
}

function chapterTaskDone(user, cid) {
  const ch = CHAPTERS[cid];
  if (!ch) return true;
  if (!ch.stages?.length) return true;
  const st = user.progress?.chapters?.[cid];
  return !!(st?.done || (st?.correct || 0) >= (ch?.requiredCorrect || 999));
}

function requiredChapterTasks(gate) {
  return (gate?.chapters || []).filter((cid) => CHAPTERS[cid]?.stages?.length);
}

/**
 * 晉升令：等級靠經驗；身份要等級＋學習任務＋短試煉
 */
export function buildPromotionOrder(user) {
  const p = ensureProgress(user);
  const id = stageIdForUser(user);
  const gate = gateFor(id);
  const identity = getIdentity(id);
  const next = nextIdentity(id);
  const lv = levelFromXp(user.xp);
  const needLv = gate?.minLevel ?? nextStageMinLevel(lv.level);

  if (!next) {
    return {
      done: true,
      identity,
      next: null,
      nextName: null,
      items: [{ key: "max", ok: true, label: "已達最高身份，可回顧史冊或重溫試煉" }],
      canChallenge: false,
      readyForTrial: false,
      trialId: null,
      disclaimer: IDENTITY_DISCLAIMER,
    };
  }

  const nextName = identityDisplayName(next, user.gender);
  const levelOk = needLv != null && lv.level >= needLv;
  const requiredCh = requiredChapterTasks(gate);
  const tasksOk = requiredCh.every((cid) => chapterTaskDone(user, cid));
  const missingTasks = requiredCh
    .filter((cid) => !chapterTaskDone(user, cid))
    .map((cid) => CHAPTERS[cid]?.title || cid);
  const trialId = gate?.trialId;
  let trialPassed = trialId ? !!p.trials?.[trialId]?.passed : false;
  if (gate?.isFinale && getFinaleState(user).allDone) trialPassed = true;
  const readyForTrial = !!(gate && levelOk && tasksOk && !trialPassed);
  const canChallenge = readyForTrial;

  const items = [
    {
      key: "level",
      ok: levelOk,
      label: `達到 Lv.${needLv}`,
      hint: levelOk ? "" : `現 Lv.${lv.level}`,
      goto: levelOk ? null : "home",
    },
    {
      key: "tasks",
      ok: tasksOk,
      label: "完成指定學習任務",
      hint: missingTasks.length ? `尚欠：${missingTasks.join("、")}` : "",
      goto: tasksOk ? null : "scroll",
    },
    {
      key: "trial",
      ok: trialPassed,
      label: `通過${nextName}試煉`,
      hint: "",
    },
  ];

  return {
    done: false,
    identity,
    next,
    nextName,
    gate,
    items,
    canChallenge,
    readyForTrial,
    trialPassed,
    trialId,
    needLevel: needLv,
    levelOk,
    tasksOk,
    disclaimer: IDENTITY_DISCLAIMER,
  };
}

function topicLabel(k) {
  const m = {
    foundation: "基礎史識",
    figures: "人物",
    chronology: "時序",
    events: "事件",
    cause: "因果",
    institutions: "制度",
    policy: "政策",
    sources: "史料",
    synthesis: "綜合",
  };
  return m[k] || k;
}

function skillNice(k) {
  const m = {
    recall: "基礎識記",
    timeline: "時序掌握",
    cause: "因果分析",
    source: "史料分析",
    argue: "論證表達",
  };
  return m[k] || k;
}

function remedialGoto(skill) {
  if (skill === "timeline") return "timeline";
  if (skill === "argue") return "dialogue";
  return "notes";
}

export function evaluateTrialAnswer(part, answer) {
  if (!part) return { correct: false, score: 0 };
  if (part.type === "mc" || part.type === "source" || part.type === "compare") {
    const ok = Number(answer) === part.answer;
    return { correct: ok, score: ok ? 100 : 0, skill: part.skill };
  }
  if (part.type === "policy") {
    // 無單一神奇正解：選 preferred 滿分；其他選項若有後續論證仍可在 argue 補
    const ok = Number(answer) === (part.preferred ?? 0);
    return { correct: ok, score: ok ? 100 : 55, skill: part.skill };
  }
  if (part.type === "fill") {
    const t = String(answer || "").trim();
    const ok = (part.answers || []).some((a) => t === a || t.includes(a));
    return { correct: ok, score: ok ? 100 : 0, skill: part.skill };
  }
  if (part.type === "argue") {
    const t = String(answer || "");
    const hits = (part.keywords || []).filter((k) => t.includes(k)).length;
    const need = part.minHits || 2;
    const ok = hits >= need;
    const score = Math.min(100, Math.round((hits / Math.max(need, 1)) * 100));
    return { correct: ok, score, skill: part.skill, hits };
  }
  return { correct: false, score: 0 };
}

export function scoreTrial(trial, answers) {
  const parts = flattenTrialParts(trial);
  let total = 0;
  let sourceScores = [];
  let argueScores = [];
  const detail = [];
  parts.forEach((part, i) => {
    const r = evaluateTrialAnswer(part, answers[i]);
    total += r.score;
    if (part.skill === "source") sourceScores.push(r.score);
    if (part.skill === "argue") argueScores.push(r.score);
    detail.push({ ...r, part });
  });
  const avg = parts.length ? total / parts.length : 0;
  const sourceAvg = sourceScores.length
    ? sourceScores.reduce((a, b) => a + b, 0) / sourceScores.length
    : 100;
  const argueAvg = argueScores.length ? argueScores.reduce((a, b) => a + b, 0) / argueScores.length : 100;
  const passScore = trial.passScore ?? 70;
  const minSource = trial.minSource ?? 0;
  const minArgue = trial.minArgue ?? 0;
  const passed = avg >= passScore && sourceAvg >= minSource && argueAvg >= minArgue;
  const fails = [];
  if (avg < passScore) fails.push(`總分未達 ${passScore}（現 ${Math.round(avg)}）`);
  if (sourceAvg < minSource) fails.push(`史料部分未達最低 ${minSource}（現 ${Math.round(sourceAvg)}）`);
  if (argueAvg < minArgue) fails.push(`論證部分未達最低 ${minArgue}（現 ${Math.round(argueAvg)}）`);
  return { avg, sourceAvg, argueAvg, passed, fails, detail };
}

export function flattenTrialParts(trial) {
  if (!trial) return [];
  if (trial.segments) return trial.segments.flatMap((s) => s.parts || []);
  return trial.parts || [];
}

export function applyPromotion(user) {
  const order = buildPromotionOrder(user);
  if (!order.next) return { ok: false, reason: "已是最高身份" };
  const p = ensureProgress(user);
  p.trials = p.trials || {};
  const gate = order.gate;
  if (gate?.isFinale && getFinaleState(user).allDone) {
    p.trials[gate.trialId] = { ...(p.trials[gate.trialId] || {}), passed: true, at: Date.now() };
  }
  if (!order.trialPassed && !p.trials[gate?.trialId]?.passed) {
    return { ok: false, reason: "尚未通過晉升試煉" };
  }
  user.identityId += 1;
  p.identityId = user.identityId;
  p.chronicle = p.chronicle || { promotions: [], restored: [], quotes: [] };
  p.chronicle.promotions.push({
    to: user.identityId,
    at: Date.now(),
    trialId: gate.trialId,
  });
  return { ok: true, identityId: user.identityId };
}

export function openWeakRemedials(user) {
  const order = buildPromotionOrder(user);
  const weak = order.items.filter((i) => !i.ok && i.key?.startsWith("s-"));
  return weak.map((i) => {
    const skill = i.key.replace("s-", "");
    const rem = Object.values(REMEDIALS).find((r) => r.skill === skill);
    return rem;
  }).filter(Boolean);
}

export function getTrialData(id) {
  return getTrial(id);
}

/** 儲存論證短答供老師覆核 */
export function queueReview(user, { trialId, trialTitle, q, answer }) {
  const p = ensureProgress(user);
  p.pendingReviews = p.pendingReviews || [];
  p.pendingReviews.unshift({
    id: `rv-${Date.now()}`,
    trialId,
    trialTitle,
    q: String(q).slice(0, 200),
    answer: String(answer).slice(0, 500),
    status: "pending",
    at: Date.now(),
  });
  p.pendingReviews = p.pendingReviews.slice(0, 30);
}

/** 終章分段進度 */
export function getFinaleState(user) {
  const p = ensureProgress(user);
  p.finale = p.finale || { segments: {} };
  const trial = getTrial("trial_ascension");
  const segs = (trial?.segments || []).map((s) => ({
    ...s,
    saved: p.finale.segments[s.id] || null,
    done: !!p.finale.segments[s.id]?.passed,
  }));
  const allDone = segs.length > 0 && segs.every((s) => s.done);
  return { trial, segs, allDone };
}

export function saveFinaleSegment(user, segId, result, answers) {
  const p = ensureProgress(user);
  p.finale = p.finale || { segments: {} };
  p.finale.segments[segId] = {
    passed: result.passed,
    avg: result.avg,
    sourceAvg: result.sourceAvg,
    argueAvg: result.argueAvg,
    fails: result.fails,
    answers,
    at: Date.now(),
  };
  // 三段皆通過 → 標記終章試煉通過
  const st = getFinaleState(user);
  if (st.allDone) {
    p.trials.trial_ascension = {
      passed: true,
      avg: 100,
      at: Date.now(),
      finale: true,
    };
  }
}

export function markCuoshiWon(user, battleId) {
  const p = ensureProgress(user);
  p.cuoshi = p.cuoshi || {};
  p.cuoshi[battleId] = { won: true, at: Date.now() };
  p.chronicle = p.chronicle || { promotions: [], restored: [], quotes: [] };
  p.chronicle.restored.push({ chapterId: "cuoshi", stageId: battleId, at: Date.now() });
}
