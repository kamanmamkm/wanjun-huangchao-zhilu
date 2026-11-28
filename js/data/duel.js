/**
 * 同窗對決：房號決定同一份卷。
 * 兩部電話唔使先接通雲端，輸入同一個房號就會抽到同一組題。
 * 年級取較窄範圍：房號裡的數字高過自己，就入唔到。
 */
import { QUESTIONS } from "./questions.js?v=rad180";
import { allowedGradeKeys } from "./formYear.js?v=rad180";

export const DUEL_LEN = 6;
export const DUEL_LIMIT_MS = 120000;
export const DUEL_XP_ONCE = 8;

const ALPH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function contentRank(formYear) {
  const keys = allowedGradeKeys(formYear);
  if (keys.includes("中三")) return 3;
  if (keys.includes("中二")) return 2;
  return 1;
}

export function canUseRank(formYear, rank) {
  const n = Number(rank);
  return n >= 1 && n <= 3 && contentRank(formYear) >= n;
}

export function rankGrades(rank) {
  if (Number(rank) >= 3) return ["中一", "中二", "中三"];
  if (Number(rank) >= 2) return ["中一", "中二"];
  return ["中一"];
}

export function rankTitle(rank) {
  if (Number(rank) >= 3) return "中三題";
  if (Number(rank) >= 2) return "中二題";
  return "中一題";
}

export function rankDetail(rank) {
  if (Number(rank) >= 3) return "中一至中三";
  if (Number(rank) >= 2) return "中一＋中二";
  return "只限中一";
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleInPlace(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

function toAlph(n, len) {
  let x = n >>> 0;
  let s = "";
  for (let i = 0; i < len; i++) {
    s = ALPH[x % 32] + s;
    x = Math.floor(x / 32);
  }
  return s;
}

function fromAlph(s) {
  let n = 0;
  for (const ch of s) {
    const i = ALPH.indexOf(ch);
    if (i < 0) return null;
    n = n * 32 + i;
  }
  return n;
}

function checksum(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function encodeRoomCode(seed, rank) {
  const body = toAlph(seed & 0xfffff, 4) + String(rank);
  const check = ALPH[checksum(body) % 32];
  return body + check;
}

export function normalizeRoomCode(raw) {
  return String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
}

export function decodeRoomCode(raw) {
  const code = normalizeRoomCode(raw);
  if (code.length !== 6) return null;
  const rank = Number(code[4]);
  if (rank !== 1 && rank !== 2 && rank !== 3) return null;
  const body = code.slice(0, 5);
  if (ALPH[checksum(body) % 32] !== code[5]) return null;
  const seed = fromAlph(code.slice(0, 4));
  if (seed == null) return null;
  return { code, seed, rank };
}

export function formatRoomCode(code) {
  const c = normalizeRoomCode(code);
  if (c.length !== 6) return c;
  return `${c.slice(0, 4)}-${c.slice(4)}`;
}

function withShuffledOptions(q, rng) {
  const order = q.options.map((_, i) => i);
  shuffleInPlace(order, rng);
  return {
    id: q.id,
    grade: q.grade,
    topic: q.topic || "",
    q: q.q,
    options: order.map((i) => q.options[i]),
    answer: order.indexOf(q.answer),
    explain: q.explain || "",
  };
}

export function drawDuelPaper(rank, seed) {
  const grades = rankGrades(rank);
  const pool = (QUESTIONS.mc || []).filter(
    (q) => grades.includes(q.grade) && Array.isArray(q.options) && q.options.length >= 2 && Number.isInteger(q.answer)
  );
  const rng = mulberry32(seed >>> 0);
  const byTopic = new Map();
  for (const q of pool) {
    const topic = q.topic || "其他";
    if (!byTopic.has(topic)) byTopic.set(topic, []);
    byTopic.get(topic).push(q);
  }
  for (const arr of byTopic.values()) shuffleInPlace(arr, rng);
  const topics = shuffleInPlace([...byTopic.keys()], rng);
  const picked = [];
  let spins = 0;
  const guard = Math.max(topics.length, 1) * (DUEL_LEN + 2);
  while (picked.length < DUEL_LEN && topics.length && spins < guard) {
    const arr = byTopic.get(topics[spins % topics.length]);
    spins += 1;
    if (!arr || !arr.length) continue;
    picked.push(arr.pop());
  }
  return picked.map((q) => withShuffledOptions(q, rng));
}

export function createRoomCode(rank, seen = []) {
  const avoid = new Set(seen);
  let best = encodeRoomCode(Math.floor(Math.random() * 0x100000), rank);
  let bestOverlap = 99;
  for (let i = 0; i < 16; i++) {
    const seed = Math.floor(Math.random() * 0x100000);
    const code = encodeRoomCode(seed, rank);
    const ids = drawDuelPaper(rank, seed).map((q) => q.id);
    const overlap = ids.filter((id) => avoid.has(id)).length;
    if (overlap < bestOverlap) {
      best = code;
      bestOverlap = overlap;
    }
    if (overlap <= 1) return code;
  }
  return best;
}

export function paperFromCode(raw) {
  const room = decodeRoomCode(raw);
  if (!room) return null;
  const paper = drawDuelPaper(room.rank, room.seed);
  if (paper.length < DUEL_LEN) return null;
  return { ...room, paper };
}

export function packSlip(roomCode, correct, ms) {
  const room = decodeRoomCode(roomCode);
  if (!room) return "";
  const sec = Math.max(0, Math.min(180, Math.round(Number(ms) / 1000)));
  const payload = (Number(correct) & 7) | (sec << 3);
  const check = checksum(`${room.code}:${payload}`) % 32;
  const n = payload | (check << 11);
  return toAlph(n, 4);
}

export function unpackSlip(roomCode, raw) {
  const room = decodeRoomCode(roomCode);
  if (!room) return null;
  const token = normalizeRoomCode(raw);
  if (token.length !== 4) return null;
  const n = fromAlph(token);
  if (n == null) return null;
  const payload = n & 0x7ff;
  const check = (n >> 11) & 31;
  if (checksum(`${room.code}:${payload}`) % 32 !== check) return null;
  const correct = payload & 7;
  const sec = payload >> 3;
  if (correct > DUEL_LEN || sec > 180) return null;
  return { correct, ms: sec * 1000, seconds: sec };
}

/** 答對數先行，用時其次。相差一秒以內當作打和。 */
export function judgeDuel(a, b) {
  if (!a || !b) return "";
  if (a.correct !== b.correct) return a.correct > b.correct ? "a" : "b";
  const da = Number(a.ms) || 0;
  const db = Number(b.ms) || 0;
  if (Math.abs(da - db) <= 1000) return "draw";
  return da < db ? "a" : "b";
}

export function countCorrect(paper, picks) {
  return (paper || []).reduce((n, q, i) => n + (picks[i] === q.answer ? 1 : 0), 0);
}
