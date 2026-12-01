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
    glowRgba: 'rgba(186, 198, 214, 0.85)'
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
  { id: 'all', name: '全動画', vol: 'ALL', sub: 'すべての再生数帯' },
  { id: 't0', name: '発掘', vol: 'TIER 1', sub: '再生数帯 1' },
  { id: 't1', name: '隠れ名作', vol: 'TIER 2', sub: '再生数帯 2' },
  { id: 't2', name: '注目', vol: 'TIER 3', sub: '再生数帯 3' },
  { id: 't3', name: '人気', vol: 'TIER 4', sub: '再生数帯 4' },
  { id: 't4', name: '殿堂', vol: 'TIER 5', sub: '再生数帯 5' }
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
 * 限定公開(2)・非公開(3)・パスワード保護(5)は全員同一結果を保つため除外
 */
export const PRIVACY_BADGE = {
  4: { label: '🔒 ログイン限定', cls: 'privacy-internal' }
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
    id: 'fav_5',
    title: '推しコレクター',
    desc: 'お気に入りカードを合計5枚登録する',
    reward: 40,
    max: 5,
    prog: (s) => Object.keys(s.favVideos || {}).length + Object.keys(s.favPersons || {}).length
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
