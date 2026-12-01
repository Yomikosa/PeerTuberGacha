/**
 * PeerTuberガチャ - 定数・レアリティ・パック・プライバシー・実績定義
 */

export const RARITY_ORDER = ['LR', 'UR', 'SSR', 'SR', 'R', 'N'];

export const RARITY_META = {
  LR: {
    label: 'LR',
    weight: 0.5,
    ptNew: 200,
    ptDup: 100,
    nomCost: 3500,
    badgeClass: 'badge-lr',
    beamClass: 'beam-lr',
    dividerColor: 'linear-gradient(90deg, #ff1b6b, #ff930f, #00d9f5, #9b51e0)',
    barColor: 'linear-gradient(90deg, #ff1b6b, #fbbf24, #06b6d4)',
    glowRgba: 'rgba(255, 65, 165, 0.92)'
  },
  UR: {
    label: 'UR',
    weight: 1.5,
    ptNew: 80,
    ptDup: 40,
    nomCost: 1600,
    badgeClass: 'badge-ur',
    beamClass: 'beam-ur',
    dividerColor: 'linear-gradient(90deg, #e11d48, #f59e0b)',
    barColor: '#e11d48',
    glowRgba: 'rgba(225, 29, 72, 0.92)'
  },
  SSR: {
    label: 'SSR',
    weight: 6.0,
    ptNew: 35,
    ptDup: 18,
    nomCost: 700,
    badgeClass: 'badge-ssr',
    beamClass: 'beam-ssr',
    dividerColor: 'linear-gradient(90deg, #d97706, #fbbf24)',
    barColor: '#d97706',
    glowRgba: 'rgba(245, 166, 20, 0.92)'
  },
  SR: {
    label: 'SR',
    weight: 12.0,
    ptNew: 16,
    ptDup: 8,
    nomCost: 300,
    badgeClass: 'badge-sr',
    beamClass: 'beam-sr',
    dividerColor: '#7c3aed',
    barColor: '#7c3aed',
    glowRgba: 'rgba(139, 92, 246, 0.92)'
  },
  R: {
    label: 'R',
    weight: 30.0,
    ptNew: 8,
    ptDup: 4,
    nomCost: 140,
    badgeClass: 'badge-r',
    beamClass: 'beam-r',
    dividerColor: '#2563eb',
    barColor: '#2563eb',
    glowRgba: 'rgba(59, 130, 246, 0.9)'
  },
  N: {
    label: 'N',
    weight: 50.0,
    ptNew: 4,
    ptDup: 2,
    nomCost: 60,
    badgeClass: 'badge-n',
    beamClass: 'beam-n',
    dividerColor: '#94a3b8',
    barColor: '#94a3b8',
    glowRgba: 'rgba(186, 198, 214, 0.85)'
  }
};

export const HIGH_RARITIES = ['SR', 'SSR', 'UR', 'LR'];
export const CONFETTI_RARITIES = ['SSR', 'UR', 'LR'];
export const PROMO_ELIGIBLE_RARITIES = ['SSR', 'UR', 'LR'];
export const PROMO_TRIGGER_RATE = 0.4; // 約40%で逆転昇格演出

export const PACK_UNLOCK_COST = 100;
export const MULTI_UNLOCK_COST = 150;

export const POINT_PULL_COSTS = {
  new: 40,
  SR: 80,
  SSR: 200,
  UR: 500
};

/** PeerTube 公式カテゴリ定義（ID 1〜18） */
export const PEERTUBE_CATEGORIES = {
  1: { name: '音楽', sub: 'Music' },
  2: { name: '映画', sub: 'Films' },
  3: { name: '乗り物', sub: 'Vehicles' },
  4: { name: 'アート', sub: 'Art' },
  5: { name: 'スポーツ', sub: 'Sports' },
  6: { name: '旅行', sub: 'Travels' },
  7: { name: 'ゲーム', sub: 'Gaming' },
  8: { name: '人物', sub: 'People' },
  9: { name: 'コメディ', sub: 'Comedy' },
  10: { name: 'エンタメ', sub: 'Entertainment' },
  11: { name: 'ニュース・政治', sub: 'News & Politics' },
  12: { name: 'ハウツー', sub: 'How To' },
  13: { name: '教育', sub: 'Education' },
  14: { name: '社会活動', sub: 'Activism' },
  15: { name: '科学・技術', sub: 'Science & Technology' },
  16: { name: '動物', sub: 'Animals' },
  17: { name: 'キッズ', sub: 'Kids' },
  18: { name: '料理', sub: 'Food' }
};

/** 動画モード用パック（全動画＋PeerTubeジャンル準拠カテゴリ＋その他） */
export const VIDEO_PACKS = [
  { id: 'all', name: '全動画', vol: 'ALL', sub: 'すべてのジャンル' },
  ...Object.entries(PEERTUBE_CATEGORIES).map(([id, meta]) => ({
    id: `cat_${id}`,
    categoryId: Number(id),
    name: meta.name,
    vol: `CAT ${id}`,
    sub: meta.sub
  })),
  { id: 'cat_other', categoryId: null, name: 'その他', vol: 'OTHER', sub: 'カテゴリ未設定' }
];

/** 人物モード用パック（全ジャンル＋カテゴリ別5パック） */
export const PERSON_PACKS = [
  { id: 'all', name: '全ジャンル', vol: 'ALL', sub: 'すべてのチャンネル' },
  { id: 'tech', name: 'テック・解説', vol: 'TECH', sub: 'IT・OSS・科学・教養' },
  { id: 'ent', name: 'エンタメ・創作', vol: 'ENT', sub: '映画・Vlog・ものづくり' },
  { id: 'game', name: 'ゲーム・配信', vol: 'GAME', sub: '実況・RTA・TRPG' },
  { id: 'music', name: '音楽・アート', vol: 'ART', sub: 'シンセ・イラスト・写真' },
  { id: 'rookie', name: 'ルーキー・発掘', vol: 'NEW', sub: '新進・インディーズch' }
];

/**
 * インスタンス共通公開範囲のみ対象（1=公開, 4=ログイン限定(Internal)）
 */
export const PRIVACY_BADGE = {
  4: { label: 'ログイン限定', cls: 'privacy-internal' }
};

export const ANIM_MODES = [
  { id: 'all', label: '演出：全部見る ▸' },
  { id: 'sr_plus', label: '演出：SR以上だけ ▸' },
  { id: 'skip', label: '演出：とばす ▸' }
];

export const PRESET_INSTANCES = [
  { host: 'tilvids.com', note: 'Edutainment / Tech' },
  { host: 'makertube.net', note: 'DIY / Making' },
  { host: 'peertube.tv', note: 'General' },
  { host: 'framatube.org', note: 'Framasoft / FOSS' }
];

export const ACHIEVEMENT_CATEGORIES = [
  { id: 'all', label: 'すべて' },
  { id: 'core', label: '王道' },
  { id: 'rarity', label: '引き運' },
  { id: 'collection', label: '図鑑' },
  { id: 'play', label: '開拓・行動' }
];

function hasAnyRarity(save, videos, persons, targets) {
  return (
    videos.some((v) => (save.ownedVideos[v.id] || 0) > 0 && targets.includes(v.rarity)) ||
    persons.some((p) => (save.ownedPersons[p.id] || 0) > 0 && targets.includes(p.rarity))
  );
}

function countTotalOwned(save) {
  const v = Object.values(save.ownedVideos || {}).filter((n) => n > 0).length;
  const p = Object.values(save.ownedPersons || {}).filter((n) => n > 0).length;
  return v + p;
}

function calcPct(ownedMap, list) {
  if (!list.length) return 0;
  const cnt = list.filter((item) => (ownedMap[item.id] || 0) > 0).length;
  return Math.floor((cnt / list.length) * 100);
}

/** 18種の実績ミッション（カテゴリ分類＆称号対応） */
export const ACHIEVEMENTS = [
  { id: 'first_pull', cat: 'core', title: 'はじめの一歩', desc: 'ガチャを1回引く', reward: 20, max: 1, prog: (s) => s.totalPulls },
  { id: 'pull_10', cat: 'core', title: 'パック開封の虜', desc: '合計10回ガチャを引く', reward: 30, max: 10, prog: (s) => s.totalPulls },
  { id: 'pull_50', cat: 'core', title: 'フェディバース探検家', desc: '合計50回ガチャを引く', reward: 50, max: 50, prog: (s) => s.totalPulls },
  { id: 'pull_100', cat: 'core', title: '常連コレクター', desc: '合計100回ガチャを引く', reward: 80, max: 100, prog: (s) => s.totalPulls },

  { id: 'get_sr', cat: 'rarity', title: 'キラキラ', desc: '初めてSR以上のカードを手に入れる', reward: 20, max: 1, prog: (s, v, p) => (hasAnyRarity(s, v, p, ['SR', 'SSR', 'UR', 'LR']) ? 1 : 0) },
  { id: 'get_ssr', cat: 'rarity', title: '金色の衝撃', desc: '初めてSSR以上のカードを手に入れる', reward: 40, max: 1, prog: (s, v, p) => (hasAnyRarity(s, v, p, ['SSR', 'UR', 'LR']) ? 1 : 0) },
  { id: 'get_ur', cat: 'rarity', title: '真紅の衝撃', desc: '初めてUR以上のカードを手に入れる', reward: 70, max: 1, prog: (s, v, p) => (hasAnyRarity(s, v, p, ['UR', 'LR']) ? 1 : 0) },
  { id: 'get_lr', cat: 'rarity', title: '伝説との遭遇', desc: '初めてLRカードを手に入れる', reward: 150, max: 1, prog: (s, v, p) => (hasAnyRarity(s, v, p, ['LR']) ? 1 : 0) },
  { id: 'see_promo', cat: 'rarity', title: '奇跡の逆転劇', desc: '昇格演出を目撃する', reward: 40, max: 1, prog: (s) => (s.promoSeen ? 1 : 0) },

  { id: 'col_20', cat: 'collection', title: 'コレクター見習い', desc: '動画・人物あわせて20種集める', reward: 40, max: 20, prog: (s) => countTotalOwned(s) },
  { id: 'v_col_50', cat: 'collection', title: '動画図鑑50%達成', desc: '動画図鑑を50%以上埋める', reward: 80, max: 50, prog: (s, v) => calcPct(s.ownedVideos, v) },
  { id: 'p_col_50', cat: 'collection', title: '人物図鑑50%達成', desc: '人物図鑑を50%以上埋める', reward: 80, max: 50, prog: (s, v, p) => calcPct(s.ownedPersons, p) },
  {
    id: 'all_100',
    cat: 'collection',
    title: '全員集合',
    desc: '動画・人物図鑑をどちらも100%にする',
    reward: 200,
    max: 100,
    prog: (s, v, p) => {
      if (!v.length && !p.length) return 0;
      if (!v.length) return calcPct(s.ownedPersons, p);
      if (!p.length) return calcPct(s.ownedVideos, v);
      return Math.min(calcPct(s.ownedVideos, v), calcPct(s.ownedPersons, p));
    }
  },

  { id: 'unlock_10', cat: 'play', title: '10連解禁', desc: '10連ガチャを解放する', reward: 30, max: 1, prog: (s) => (s.unlockedMulti ? 1 : 0) },
  { id: 'unlock_vpack', cat: 'play', title: '動画ジャンル開拓', desc: '動画パックを1つ解放する', reward: 30, max: 1, prog: (s) => s.unlockedVideoPacks.length },
  { id: 'unlock_ppack', cat: 'play', title: 'ジャンル開拓', desc: '人物パックを1つ解放する', reward: 30, max: 1, prog: (s) => s.unlockedPersonPacks.length },
  {
    id: 'fav_5',
    cat: 'play',
    title: '推しコレクター',
    desc: 'お気に入りを合計5枚登録する',
    reward: 40,
    max: 5,
    prog: (s) => Object.keys(s.favVideos || {}).length + Object.keys(s.favPersons || {}).length
  },
  { id: 'use_nom', cat: 'play', title: '推しを指名交換', desc: '指名交換でカードを獲得する', reward: 30, max: 1, prog: (s) => (s.nominationUsed ? 1 : 0) }
];
