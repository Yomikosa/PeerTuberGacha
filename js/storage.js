/**
 * PeerTuberガチャ - 端末ストレージ（localStorage）永続化 & 圧縮引き継ぎコード
 */

const STORAGE_KEY_PREFIX = 'ptg_save_';
const LEGACY_STORAGE_KEY_PREFIX = 'ptg3_data_';
const DEVICE_PREFS_KEY = 'ptg_device_prefs_v1';
const INSTANCE_INDEX_KEY = 'ptg_instance_index_v1';

export function createEmptySave() {
  return {
    points: 0,
    totalPulls: 0,
    unlockedMulti: false,
    unlockedVideoPacks: [],
    unlockedPersonPacks: [],
    ownedVideos: {},
    ownedPersons: {},
    favVideos: {},
    favPersons: {},
    showcase: [], // legacy compatibility
    achievements: {},
    activeTitle: '',
    bestTenTotalVideo: 0,
    bestTenTotalPerson: 0,
    history: [], // [{ type, id, title, rarity, time }]
    promoSeen: false,
    nominationUsed: false,
    lastSavedAt: null
  };
}

export function sanitizeSave(raw) {
  const base = createEmptySave();
  if (!raw || typeof raw !== 'object') return base;

  return {
    points: Math.max(0, Math.floor(Number(raw.points) || 0)),
    totalPulls: Math.max(0, Math.floor(Number(raw.totalPulls) || 0)),
    unlockedMulti: Boolean(raw.unlockedMulti),
    unlockedVideoPacks: Array.isArray(raw.unlockedVideoPacks) ? [...new Set(raw.unlockedVideoPacks.map(String))] : [],
    unlockedPersonPacks: Array.isArray(raw.unlockedPersonPacks) ? [...new Set(raw.unlockedPersonPacks.map(String))] : [],
    ownedVideos: raw.ownedVideos && typeof raw.ownedVideos === 'object' ? { ...raw.ownedVideos } : {},
    ownedPersons: raw.ownedPersons && typeof raw.ownedPersons === 'object' ? { ...raw.ownedPersons } : {},
    favVideos: raw.favVideos && typeof raw.favVideos === 'object' ? { ...raw.favVideos } : {},
    favPersons: raw.favPersons && typeof raw.favPersons === 'object' ? { ...raw.favPersons } : {},
    showcase: Array.isArray(raw.showcase)
      ? raw.showcase
          .filter((x) => x && (x.type === 'video' || x.type === 'person') && typeof x.id === 'string')
          .slice(0, 9)
      : [],
    achievements: raw.achievements && typeof raw.achievements === 'object' ? { ...raw.achievements } : {},
    activeTitle: typeof raw.activeTitle === 'string' ? raw.activeTitle : '',
    bestTenTotalVideo: Math.max(0, Math.floor(Number(raw.bestTenTotalVideo) || 0)),
    bestTenTotalPerson: Math.max(0, Math.floor(Number(raw.bestTenTotalPerson) || 0)),
    history: Array.isArray(raw.history) ? raw.history.slice(0, 100) : [],
    promoSeen: Boolean(raw.promoSeen),
    nominationUsed: Boolean(raw.nominationUsed),
    lastSavedAt: typeof raw.lastSavedAt === 'string' ? raw.lastSavedAt : null
  };
}

export function loadSave(host, storage = globalThis.localStorage) {
  if (!storage || !host) return createEmptySave();
  try {
    const current = storage.getItem(STORAGE_KEY_PREFIX + host);
    if (current) return sanitizeSave(JSON.parse(current));

    // 旧フォーマットキーからの自動マイグレーション
    const legacy = storage.getItem(LEGACY_STORAGE_KEY_PREFIX + host);
    if (legacy) {
      const migrated = sanitizeSave(JSON.parse(legacy));
      storage.setItem(STORAGE_KEY_PREFIX + host, JSON.stringify(migrated));
      return migrated;
    }
  } catch {
    // Fallback to empty save
  }
  return createEmptySave();
}

export function persistSave(host, save, instanceMeta = null, storage = globalThis.localStorage) {
  if (!storage || !host) return null;
  const nowIso = new Date().toISOString();
  save.lastSavedAt = nowIso;
  try {
    storage.setItem(STORAGE_KEY_PREFIX + host, JSON.stringify(save));
    updateInstanceIndex(host, save, instanceMeta, storage);
    return nowIso;
  } catch {
    return null;
  }
}

export function loadDevicePrefs(storage = globalThis.localStorage) {
  const defaults = {
    lastHost: '',
    lastUsername: '',
    localOnly: true,
    animModeIdx: 0,
    lastMode: 'video'
  };
  if (!storage) return defaults;
  try {
    const raw = storage.getItem(DEVICE_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      lastHost: typeof parsed.lastHost === 'string' ? parsed.lastHost : '',
      lastUsername: typeof parsed.lastUsername === 'string' ? parsed.lastUsername : '',
      localOnly: typeof parsed.localOnly === 'boolean' ? parsed.localOnly : true,
      animModeIdx: Number.isInteger(parsed.animModeIdx) ? parsed.animModeIdx : 0,
      lastMode: parsed.lastMode === 'person' ? 'person' : 'video'
    };
  } catch {
    return defaults;
  }
}

export function saveDevicePrefs(patch, storage = globalThis.localStorage) {
  if (!storage) return;
  try {
    const next = { ...loadDevicePrefs(storage), ...patch };
    storage.setItem(DEVICE_PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

function updateInstanceIndex(host, save, instanceMeta, storage = globalThis.localStorage) {
  if (!storage) return;
  try {
    const map = readInstanceIndexMap(storage);
    const prev = map[host] || {};
    const ownedVideosCount = Object.values(save.ownedVideos || {}).filter((n) => n > 0).length;
    const ownedPersonsCount = Object.values(save.ownedPersons || {}).filter((n) => n > 0).length;
    map[host] = {
      host,
      name: (instanceMeta && instanceMeta.name) || prev.name || host,
      logoUrl: (instanceMeta && instanceMeta.logoUrl) || prev.logoUrl || '',
      points: save.points || 0,
      totalPulls: save.totalPulls || 0,
      ownedVideosCount,
      ownedPersonsCount,
      updatedAt: save.lastSavedAt || new Date().toISOString()
    };
    storage.setItem(INSTANCE_INDEX_KEY, JSON.stringify(map));
  } catch {
    // Ignore
  }
}

function readInstanceIndexMap(storage = globalThis.localStorage) {
  if (!storage) return {};
  try {
    const raw = storage.getItem(INSTANCE_INDEX_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

/** 端末に記録が残っているインスタンス一覧を新しい順で取得 */
export function getSavedInstanceSummaries(storage = globalThis.localStorage) {
  const map = readInstanceIndexMap(storage);
  return Object.values(map)
    .filter((x) => x && typeof x.host === 'string' && x.host !== 'demo.peertube.local')
    .sort((a, b) => String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
}

function bytesToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(str) {
  const normalized = str.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 ? '='.repeat(4 - (normalized.length % 4)) : '';
  const bin = atob(normalized + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deflateBytes(inputBytes) {
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  writer.write(inputBytes);
  writer.close();
  const chunks = [];
  const reader = cs.readable.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

async function inflateBytes(inputBytes) {
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(inputBytes);
  writer.close();
  const chunks = [];
  const reader = ds.readable.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const totalLen = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

export async function encodeTransferCode(saveObj) {
  const payload = new TextEncoder().encode(JSON.stringify(sanitizeSave(saveObj)));
  if (typeof CompressionStream !== 'undefined') {
    try {
      const compressed = await deflateBytes(payload);
      return 'PTG4Z-' + bytesToBase64Url(compressed);
    } catch {
      // Fall through to plain encoding
    }
  }
  return 'PTG4-' + bytesToBase64Url(payload);
}

export async function decodeTransferCode(rawCode) {
  const code = String(rawCode || '').trim();
  if (code.startsWith('PTG4Z-')) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('このブラウザは圧縮コードの展開に対応していません');
    }
    const bytes = base64UrlToBytes(code.slice(6));
    const inflated = await inflateBytes(bytes);
    return sanitizeSave(JSON.parse(new TextDecoder().decode(inflated)));
  }
  if (code.startsWith('PTG4-')) {
    const bytes = base64UrlToBytes(code.slice(5));
    return sanitizeSave(JSON.parse(new TextDecoder().decode(bytes)));
  }
  if (code.startsWith('PTG3-')) {
    const bin = atob(code.slice(5).trim());
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return sanitizeSave(JSON.parse(new TextDecoder().decode(bytes)));
  }
  throw new Error('引き継ぎコードの形式が正しくありません（PTG4Z- / PTG4- / PTG3-）');
}
