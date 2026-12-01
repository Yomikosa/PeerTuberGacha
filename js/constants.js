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
    beamClass: 'beam-lr'
  },
  UR: {
    label: 'UR',
    weight: 1.5,
    ptNew: 80,
    ptDup: 40,
    nomCost: 1600,
    badgeClass: 'badge-ur',
    beamClass: 'beam-ur'
  },
  SSR: {
    label: 'SSR',
    weight: 6.0,
    ptNew: 35,
    ptDup: 18,
    nomCost: 700,
    badgeClass: 'badge-ssr',
    beamClass: 'beam-ssr'
  },
  SR: {
    label: 'SR',
    weight: 12.0,
    ptNew: 16,
    ptDup: 8,
    nomCost: 300,
    badgeClass: 'badge-sr',
    beamClass: 'beam-sr'
  },
  R: {
    label: 'R',
    weight: 30.0,
    ptNew: 8,
    ptDup: 4,
    nomCost: 140,
    badgeClass: 'badge-r',
    beamClass: 'beam-r'
  },
  N: {
    label: 'N',
    weight: 50.0,
    ptNew: 4,
    ptDup: 2,
    nomCost: 60,
    badgeClass: 'badge-n',
    beamClass: 'beam-n'
  }
};

export const HIGH_RARITIES = ['SR', 'SSR', 'UR', 'LR'];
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

/** 動画モード用パック（全動画＋再生回数帯別5パック） */
export const VIDEO_PACKS = [
  {
    id: 'all',
    name: '全動画',
    vol: 'ALL',
    grad: 'linear-gradient(155deg, #18181b 0%, #3f1d2e 50%, #9f1239 100%)',
    edge: '#271a22'
  },
  {
    id: 't0',
    name: '発掘',
    vol: 'TIER 1',
    grad: 'linear-gradient(155deg, #064e3b 0%, #059669 55%, #10b981 100%)',
    edge: '#065f46'
  },
  {
    id: 't1',
    name: '隠れ名作',
    vol: 'TIER 2',
    grad: 'linear-gradient(155deg, #1e3a8a 0%, #2563eb 55%, #0ea5e9 100%)',
    edge: '#1e40af'
  },
  {
    id: 't2',
    name: '注目',
    vol: 'TIER 3',
    grad: 'linear-gradient(155deg, #4c1d95 0%, #7c3aed 55%, #a855f7 100%)',
    edge: '#5b21b6'
  },
  {
    id: 't3',
    name: '人気',
    vol: 'TIER 4',
    grad: 'linear-gradient(155deg, #9a3412 0%, #ea580c 55%, #f59e0b 100%)',
    edge: '#c2410c'
  },
  {
    id: 't4',
    name: '殿堂',
    vol: 'TIER 5',
    grad: 'linear-gradient(155deg, #881337 0%, #e11d48 50%, #f59e0b 100%)',
    edge: '#9f1239'
  }
];

/** 人物モード用パック（全ジャンル＋カテゴリ別5パック） */
export const PERSON_PACKS = [
  {
    id: 'all',
    name: '全ジャンル',
    vol: 'ALL',
    sub: 'すべてのチャンネル',
    grad: 'linear-gradient(155deg, #18181b 0%, #312e81 50%, #be123c 100%)',
    edge: '#27272a'
  },
  {
    id: 'tech',
    name: 'テック・解説',
    vol: 'TECH',
    sub: 'IT・OSS・科学・教養',
    grad: 'linear-gradient(155deg, #0f172a 0%, #1d4ed8 55%, #06b6d4 100%)',
    edge: '#1e3a8a'
  },
  {
    id: 'ent',
    name: 'エンタメ・創作',
    vol: 'ENT',
    sub: '映画・Vlog・ものづくり',
    grad: 'linear-gradient(155deg, #7c2d12 0%, #ea580c 55%, #f59e0b 100%)',
    edge: '#9a3412'
  },
  {
    id: 'game',
    name: 'ゲーム・配信',
    vol: 'GAME',
    sub: '実況・RTA・TRPG',
    grad: 'linear-gradient(155deg, #4c1d95 0%, #7c3aed 55%, #ec4899 100%)',
    edge: '#5b21b6'
  },
  {
    id: 'music',
    name: '音楽・アート',
    vol: 'ART',
    sub: 'シンセ・イラスト・写真',
    grad: 'linear-gradient(155deg, #831843 0%, #e11d48 55%, #fb7185 100%)',
    edge: '#9d174d'
  },
  {
    id: 'rookie',
    name: 'ルーキー・発掘',
    vol: 'NEW',
    sub: '新進・インディーズch',
    grad: 'linear-gradient(155deg, #064e3b 0%, #059669 55%, #34d399 100%)',
    edge: '#065f46'
  }
];

/**
 * PeerTube Privacy IDs:
 * 1 = Public, 2 = Unlisted, 3 = Private, 4 = Internal (Login required), 5 = Password protected
 */
export const PRIVACY_BADGE = {
  2: { label: '🔑 限定公開', cls: 'privacy-unlisted' },
  3: { label: '🔒 非公開', cls: 'privacy-private' },
  4: { label: '🔒 ログイン限定', cls: 'privacy-internal' },
  5: { label: '🔐 パスワード保護', cls: 'privacy-password' }
};

export const ANIM_MODES = [
  { id: 'all', label: '演出：全部見る ▸' },
  { id: 'short', label: '演出：短縮 ▸' },
  { id: 'skip', label: '演出：スキップ ▸' }
];

export const PRESET_INSTANCES = [
  { host: 'tilvids.com', note: 'Edutainment / Tech' },
  { host: 'makertube.net', note: 'DIY / Making' },
  { host: 'peertube.tv', note: 'General' },
  { host: 'framatube.org', note: 'Framasoft / FOSS' }
];

function hasAnyRarity(save, videos, persons, targets) {
  return (
    videos.some((v) => (save.ownedVideos[v.id] || 0) > 0 && targets.includes(v.rarity)) ||
    persons.some((p) => (save.ownedPersons[p.id] || 0) > 0 && targets.includes(p.rarity))
  );
}

function calcPct(ownedMap, list) {
  if (!list.length) return 0;
  const cnt = list.filter((item) => (ownedMap[item.id] || 0) > 0).length;
  return Math.floor((cnt / list.length) * 100);
}

/** 18種の実績ミッション（動画・人物モード統合管理） */
export const ACHIEVEMENTS = [
  { id: 'first_pull', title: 'はじめての開封', desc: 'ガチャを1回引く', reward: 20, max: 1, prog: (s) => s.totalPulls },
  { id: 'pull_10', title: 'パック開封の虜', desc: '累計10回ガチャを引く', reward: 30, max: 10, prog: (s) => s.totalPulls },
  { id: 'pull_50', title: 'フェディバース探検家', desc: '累計50回ガチャを引く', reward: 50, max: 50, prog: (s) => s.totalPulls },
  { id: 'pull_100', title: '百戦錬磨のコレクター', desc: '累計100回ガチャを引く', reward: 80, max: 100, prog: (s) => s.totalPulls },
  { id: 'unlock_10', title: '10連解禁！', desc: '10連ガチャを解放する', reward: 30, max: 1, prog: (s) => (s.unlockedMulti ? 1 : 0) },
  { id: 'unlock_vpack', title: '再生数帯パック開拓', desc: '動画パックを1つ解放する', reward: 30, max: 1, prog: (s) => s.unlockedVideoPacks.length },
  { id: 'unlock_ppack', title: '人物ジャンル開拓', desc: '人物パックを1つ解放する', reward: 30, max: 1, prog: (s) => s.unlockedPersonPacks.length },
  { id: 'get_sr', title: '紫の輝き', desc: 'SR以上のカードを獲得する', reward: 20, max: 1, prog: (s, v, p) => (hasAnyRarity(s, v, p, ['SR', 'SSR', 'UR', 'LR']) ? 1 : 0) },
  { id: 'get_ssr', title: '黄金の輝き', desc: 'SSR以上のカードを獲得する', reward: 40, max: 1, prog: (s, v, p) => (hasAnyRarity(s, v, p, ['SSR', 'UR', 'LR']) ? 1 : 0) },
  { id: 'get_ur', title: '深紅のカリスマ', desc: 'UR以上のカードを獲得する', reward: 70, max: 1, prog: (s, v, p) => (hasAnyRarity(s, v, p, ['UR', 'LR']) ? 1 : 0) },
  { id: 'get_lr', title: 'インスタンスの伝説', desc: 'LRカードを獲得する', reward: 150, max: 1, prog: (s, v, p) => (hasAnyRarity(s, v, p, ['LR']) ? 1 : 0) },
  {
    id: 'get_priv',
    title: '秘密の扉を開けた',
    desc: 'ログイン限定・限定公開・非公開動画を獲得',
    reward: 60,
    max: 1,
    prog: (s, v) => (v.some((x) => x.privacy > 1 && (s.ownedVideos[x.id] || 0) > 0) ? 1 : 0)
  },
  { id: 'see_promo', title: '奇跡の逆転劇', desc: '昇格演出を目撃する', reward: 40, max: 1, prog: (s) => (s.promoSeen ? 1 : 0) },
  { id: 'showcase_9', title: 'こだわりの飾り棚', desc: '飾り棚の9枠をすべて埋める', reward: 60, max: 9, prog: (s) => s.showcase.length },
  { id: 'use_nom', title: '推しを指名交換', desc: '指名交換でカードを獲得する', reward: 30, max: 1, prog: (s) => (s.nominationUsed ? 1 : 0) },
  { id: 'v_col_50', title: '動画図鑑50%達成', desc: '動画図鑑を50%以上埋める', reward: 80, max: 50, prog: (s, v) => calcPct(s.ownedVideos, v) },
  { id: 'p_col_50', title: '人物図鑑50%達成', desc: '人物図鑑を50%以上埋める', reward: 80, max: 50, prog: (s, v, p) => calcPct(s.ownedPersons, p) },
  {
    id: 'all_100',
    title: '完全コンプリート',
    desc: '動画・人物図鑑をどちらも100%にする',
    reward: 200,
    max: 100,
    prog: (s, v, p) => {
      if (!v.length && !p.length) return 0;
      if (!v.length) return calcPct(s.ownedPersons, p);
      if (!p.length) return calcPct(s.ownedVideos, v);
      return Math.min(calcPct(s.ownedVideos, v), calcPct(s.ownedPersons, p));
    }
  }
];
