/**
 * PeerTuberガチャ - 動的レアリティ配分・分位数パック分類・ガチャ抽選ロジック
 */

import { RARITY_ORDER, RARITY_META, PEERTUBE_CATEGORIES } from './constants.js';

export function formatCompactViews(num) {
  const n = Number(num || 0);
  if (n >= 10000) {
    const man = n / 10000;
    return (man >= 10 ? Math.round(man) : man.toFixed(1).replace(/\.0$/, '')) + '万回';
  }
  return n.toLocaleString('ja-JP') + '回';
}

export function formatCompactNum(num) {
  const n = Number(num || 0);
  if (n >= 10000) {
    const man = n / 10000;
    return (man >= 10 ? Math.round(man) : man.toFixed(1).replace(/\.0$/, '')) + '万';
  }
  return n.toLocaleString('ja-JP');
}

export function formatDuration(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  return `${m}:${String(r).padStart(2, '0')}`;
}

/**
 * 少件数インスタンスでも破綻しない動的レアリティ配分を計算する。
 * - n <= 5: 重複しない代表ティアをバランス良く割り当て（必ずLRを含む）
 * - n >= 6: すべてのレアリティ(LR/UR/SSR/SR/R/N)が最低1件は存在するよう保証しつつ、
 *   パーセンタイル比率（LR ~3%, UR ~6%, SSR ~13%, SR ~20%, R ~28%, N ~30%）で配分する。
 */
export function buildRaritySlots(n) {
  if (n <= 0) return [];
  if (n === 1) return ['LR'];
  if (n === 2) return ['LR', 'R'];
  if (n === 3) return ['LR', 'SR', 'N'];
  if (n === 4) return ['LR', 'SSR', 'R', 'N'];
  if (n === 5) return ['LR', 'UR', 'SSR', 'R', 'N'];

  // 目標比率（カード図鑑上の枠配分。排出確率は RARITY_META.weight で独立制御）
  const shares = [0.03, 0.06, 0.13, 0.20, 0.28, 0.30];
  const counts = shares.map((s) => Math.max(1, Math.round(n * s)));

  // 合計を n に一致させる（N → R → SR → SSR → UR の順で調整、各ティア最低1件保証）
  let diff = counts.reduce((a, b) => a + b, 0) - n;
  const adjustOrder = [5, 4, 3, 2, 1, 0];
  while (diff > 0) {
    let reduced = false;
    for (const idx of adjustOrder) {
      if (counts[idx] > 1) {
        counts[idx] -= 1;
        diff -= 1;
        reduced = true;
        if (diff === 0) break;
      }
    }
    if (!reduced) break;
  }
  while (diff < 0) {
    counts[5] += 1;
    diff += 1;
  }

  const slots = [];
  RARITY_ORDER.forEach((rarity, idx) => {
    for (let i = 0; i < counts[idx]; i++) slots.push(rarity);
  });
  return slots;
}

/**
 * 動画スコア計算（再生数を主軸にいいね数を加味）
 */
export function calcVideoScore(v) {
  const views = Math.max(0, Number(v.views) || 0);
  const likes = Math.max(0, Number(v.likes) || 0);
  return views + likes * 15;
}

/**
 * 動画の PeerTube カテゴリID からパックIDを決定
 */
export function resolveVideoPackId(v) {
  const id = v && v.categoryId != null ? Number(v.categoryId) : NaN;
  if (Number.isFinite(id) && id > 0) {
    return `cat_${id}`;
  }
  return 'cat_other';
}

/**
 * インスタンスに実在する PeerTube ジャンルから動画パック一覧を生成
 */
export function buildVideoPacks(videos, categoryMap = {}) {
  const packs = [{ id: 'all', name: '全動画', vol: 'ALL', sub: 'すべてのジャンル' }];
  if (!Array.isArray(videos) || !videos.length) return packs;

  const seenIds = new Set();
  const labelByCatId = new Map();

  for (const v of videos) {
    const pid = v.pack || resolveVideoPackId(v);
    seenIds.add(pid);
    if (v.categoryId != null && v.categoryLabel && !labelByCatId.has(Number(v.categoryId))) {
      labelByCatId.set(Number(v.categoryId), v.categoryLabel);
    }
  }

  const numericCatIds = [];
  for (const pid of seenIds) {
    if (pid.startsWith('cat_') && pid !== 'cat_other') {
      const n = Number(pid.slice(4));
      if (Number.isFinite(n)) numericCatIds.push(n);
    }
  }
  numericCatIds.sort((a, b) => a - b);

  for (const cid of numericCatIds) {
    const std = PEERTUBE_CATEGORIES[cid];
    const instLabel = categoryMap[cid] || labelByCatId.get(cid) || '';
    packs.push({
      id: `cat_${cid}`,
      categoryId: cid,
      name: std ? std.name : instLabel || `カテゴリ ${cid}`,
      vol: `CAT ${cid}`,
      sub: std ? instLabel || std.sub : 'PeerTubeジャンル'
    });
  }

  if (seenIds.has('cat_other')) {
    packs.push({
      id: 'cat_other',
      categoryId: null,
      name: 'その他',
      vol: 'OTHER',
      sub: 'カテゴリ未設定'
    });
  }

  return packs;
}

/**
 * 動画データのレアリティ付与＆PeerTubeジャンル別パック分類
 */
export function classifyVideos(rawVideos, categoryMap = {}) {
  if (!Array.isArray(rawVideos) || rawVideos.length === 0) {
    return {
      videos: [],
      videoPacks: [{ id: 'all', name: '全動画', vol: 'ALL', sub: 'すべてのジャンル' }],
      tierRanges: { all: '対象なし' }
    };
  }

  const scored = rawVideos
    .map((v) => ({ ...v, score: calcVideoScore(v) }))
    .sort((a, b) => b.score - a.score || (b.views || 0) - (a.views || 0) || String(a.id).localeCompare(String(b.id)));

  const n = scored.length;
  const slots = buildRaritySlots(n);

  const withRarity = scored.map((v, idx) => ({
    ...v,
    rarity: slots[idx] || 'N',
    no: idx + 1,
    pack: resolveVideoPackId(v)
  }));

  const videoPacks = buildVideoPacks(withRarity, categoryMap);
  const tierRanges = { all: 'すべてのジャンル' };
  for (const p of videoPacks) {
    if (p.id !== 'all') {
      tierRanges[p.id] = p.sub || p.name;
    }
  }

  return { videos: withRarity, videoPacks, tierRanges };
}

/** PeerTube 標準動画カテゴリID → 人物ジャンルへのマッピング */
const PEERTUBE_CATEGORY_MAP = {
  1: 'music', // Music
  2: 'ent',   // Films
  3: 'ent',   // Vehicles
  4: 'music', // Art
  5: 'ent',   // Sports
  6: 'ent',   // Travels
  7: 'game',  // Gaming
  8: 'ent',   // People
  9: 'ent',   // Comedy
  10: 'ent',  // Entertainment
  11: 'tech', // News & Politics
  12: 'tech', // How To
  13: 'tech', // Education
  14: 'ent',  // Activism
  15: 'tech', // Science & Technology
  16: 'ent',  // Animals
  17: 'ent',  // Kids
  18: 'ent'   // Food
};

/**
 * 人物（チャンネル）のジャンル推定
 */
export function guessPersonCategory(p, scoreRankPct) {
  if (p.category && ['tech', 'ent', 'game', 'music', 'rookie'].includes(p.category)) {
    return p.category;
  }

  // 下位25%の若手・少投稿チャンネルはルーキー枠へ優先分類（ただし明示カテゴリがなければ）
  const text = `${p.name || ''} ${p.handle || ''} ${p.description || ''} ${(p.sampleTitles || []).join(' ')}`.toLowerCase();

  if (/(linux|tech|code|dev|rust|python|oss|foss|math|science|fediverse|peertube|server|docker|security|hardware|electronics|解説|技術|科学|プログラミング|開発|数学|歴史|電子工作|マイコン|vim)/.test(text)) {
    return 'tech';
  }
  if (/(game|gaming|rta|play|stream|trpg|godot|minecraft|esports|speedrun|rpg|indie|ゲーム|実況|配信|対戦|ローグライク)/.test(text)) {
    return 'game';
  }
  if (/(music|synth|art|draw|pixel|lofi|piano|guitar|song|band|concert|photo|vinyl|jazz|ambient|audio|音楽|作曲|イラスト|アート|写真|シンセ|レコード|チップチューン)/.test(text)) {
    return 'music';
  }

  if (p.primaryCategoryId && PEERTUBE_CATEGORY_MAP[p.primaryCategoryId]) {
    if (scoreRankPct > 0.78) return 'rookie';
    return PEERTUBE_CATEGORY_MAP[p.primaryCategoryId];
  }

  if (scoreRankPct > 0.7) return 'rookie';
  return 'ent';
}

/**
 * 人物（チャンネル）のスコア計算＆動的レアリティ・ジャンル分類
 */
export function classifyPersons(rawPersons) {
  if (!Array.isArray(rawPersons) || rawPersons.length === 0) return [];

  const scored = rawPersons
    .map((p) => ({
      ...p,
      score:
        Math.max(0, Number(p.followers) || 0) * 10 +
        Math.sqrt(Math.max(0, Number(p.totalViews) || 0)) * 2 +
        Math.max(0, Number(p.videoCount) || 0) * 5
    }))
    .sort((a, b) => b.score - a.score || (b.followers || 0) - (a.followers || 0) || String(a.id).localeCompare(String(b.id)));

  const n = scored.length;
  const slots = buildRaritySlots(n);

  return scored.map((p, idx) => {
    const pct = (idx + 1) / Math.max(1, n);
    return {
      ...p,
      rarity: slots[idx] || 'N',
      pack: guessPersonCategory(p, pct),
      no: idx + 1
    };
  });
}

/**
 * ガチャ1枚抽選
 * - RARITY_META の重み（LR 0.5 / UR 1.5 / SSR 6 / SR 12 / R 30 / N 50）に従ってレアリティを決定
 * - サブパック内に存在しないレアリティは自動で除外して正規化
 * - onlyNew: 未所持カードから抽選（レアリティ重みは維持しつつ未所持のみ対象）
 * - minRarity: 指定レア以上確定
 */
export function drawOne(pool, ownedMap, opts = {}, rng = Math.random) {
  if (!pool || !pool.length) return null;

  let candidates = pool;
  if (opts.onlyNew) {
    const unowned = pool.filter((x) => !(ownedMap[x.id] > 0));
    if (unowned.length) candidates = unowned;
  }

  const minIdx = opts.minRarity ? RARITY_ORDER.indexOf(opts.minRarity) : RARITY_ORDER.length - 1;
  const grouped = {};
  RARITY_ORDER.forEach((r) => {
    grouped[r] = [];
  });
  candidates.forEach((x) => {
    if (grouped[x.rarity]) grouped[x.rarity].push(x);
  });

  let active = RARITY_ORDER.filter((r, i) => i <= minIdx && grouped[r].length > 0);
  if (!active.length) {
    active = RARITY_ORDER.filter((r) => grouped[r].length > 0);
  }
  if (!active.length) return candidates[Math.floor(rng() * candidates.length)];

  const totalWeight = active.reduce((sum, r) => sum + RARITY_META[r].weight, 0);
  let roll = rng() * totalWeight;
  let chosen = active[active.length - 1];
  for (const r of active) {
    roll -= RARITY_META[r].weight;
    if (roll <= 0) {
      chosen = r;
      break;
    }
  }
  const bucket = grouped[chosen];
  return bucket[Math.floor(rng() * bucket.length)];
}

export const RANK_UPDATE_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000; // 1週間

/**
 * ランク設定を1週間に1回チェックして更新する
 * - 初回または前回チェックから7日以上経過していれば最新データでランク表を更新
 * - 7日未満であれば保存済みのランク表（No / レアリティ / パック / 再生数帯）を維持
 */
export function reconcileWeeklyRankings(freshVideos, freshPersons, freshTierRanges, existingSnapshot, nowMs = Date.now()) {
  const checkedMs = existingSnapshot && existingSnapshot.checkedAt ? Date.parse(existingSnapshot.checkedAt) : NaN;
  const needsUpdate = !Number.isFinite(checkedMs) || nowMs - checkedMs >= RANK_UPDATE_INTERVAL_MS;

  if (needsUpdate) {
    const vMap = {};
    (freshVideos || []).forEach((v) => {
      vMap[v.id] = [v.no, v.rarity, v.pack];
    });
    const pMap = {};
    (freshPersons || []).forEach((p) => {
      pMap[p.id] = [p.no, p.rarity, p.pack];
    });
    const nextSnapshot = {
      checkedAt: new Date(nowMs).toISOString(),
      tierRanges: { ...(freshTierRanges || {}) },
      videos: vMap,
      persons: pMap
    };
    return {
      videos: freshVideos,
      persons: freshPersons,
      tierRanges: freshTierRanges,
      rankSnapshot: nextSnapshot,
      updated: true
    };
  }

  const lockedVideos = (freshVideos || []).map((v) => {
    const entry = existingSnapshot.videos && existingSnapshot.videos[v.id];
    if (!entry) return v;
    const savedPack = typeof entry[2] === 'string' && entry[2].startsWith('cat_') ? entry[2] : v.pack;
    return {
      ...v,
      no: Number(entry[0]) || v.no,
      rarity: entry[1] || v.rarity,
      pack: v.pack || savedPack
    };
  });
  lockedVideos.sort((a, b) => a.no - b.no || String(a.id).localeCompare(String(b.id)));

  const lockedPersons = (freshPersons || []).map((p) => {
    const entry = existingSnapshot.persons && existingSnapshot.persons[p.id];
    if (!entry) return p;
    return {
      ...p,
      no: Number(entry[0]) || p.no,
      rarity: entry[1] || p.rarity,
      pack: entry[2] || p.pack
    };
  });
  lockedPersons.sort((a, b) => a.no - b.no || String(a.id).localeCompare(String(b.id)));

  const lockedTierRanges = { ...(freshTierRanges || {}) };

  return {
    videos: lockedVideos,
    persons: lockedPersons,
    tierRanges: lockedTierRanges,
    rankSnapshot: existingSnapshot,
    updated: false
  };
}

