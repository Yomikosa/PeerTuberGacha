/**
 * PeerTuberガチャ - ログイン認証連動 AES-256-GCM 暗号化ストレージ（改ざん検知付き・引き継ぎ機能なし）
 *
 * - 暗号化鍵はログイン後に /api/v1/users/me から取得した非公開プロフィール情報のみから PBKDF2-SHA256 で導出。
 * - localStorage には平文のタイトル・履歴・ユーザー名・所持カード・ポイント等を一切保存しない。
 * - AES-256-GCM + AAD（host & userId 紐付け）により、1ビットでも改ざん・別アカウントへの差し替えがあると復号失敗で拒否する。
 */

const VAULT_KEY_PREFIX = 'ptg_vault_v1_';
const VAULT_HEADER = 'PTGV1.';
const DEVICE_PREFS_KEY = 'ptg_device_prefs_v2';
const PBKDF2_ITERATIONS = 100000;

const LEGACY_PREFIXES = ['ptg_save_', 'ptg3_data_', 'ptg_enc_catalog_v1_'];
const LEGACY_EXACT_KEYS = ['ptg_instance_index_v1', 'ptg_device_prefs_v1'];

function getCrypto() {
  const c = globalThis.crypto;
  if (!c || !c.subtle) {
    throw new Error('このブラウザ環境は Web Crypto API に対応していません');
  }
  return c;
}

function bytesToBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(str) {
  const raw = String(str || '');
  const normalized = raw.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 ? '='.repeat(4 - (normalized.length % 4)) : '';
  const bin = atob(normalized + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  if (bytesToBase64Url(out) !== raw) {
    throw new Error('Non-canonical base64url payload');
  }
  return out;
}

async function computeVaultKey(host, authProfile) {
  const cryptoApi = getCrypto();
  const normHost = String(host || '').toLowerCase();
  const uid = String(authProfile?.userId || authProfile?.username || '');
  const digest = await cryptoApi.subtle.digest('SHA-256', new TextEncoder().encode(`ptg-vault-key::${normHost}::${uid}`));
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return VAULT_KEY_PREFIX + hex;
}

async function deriveAesKey(authProfile, salt) {
  const cryptoApi = getCrypto();
  const material = String(authProfile?.keyMaterial || '');
  if (!material) {
    throw new Error('認証済みキー素材が不足しています');
  }
  const baseKey = await cryptoApi.subtle.importKey('raw', new TextEncoder().encode(material), { name: 'PBKDF2' }, false, ['deriveKey']);
  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256'
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

function buildAad(host, authProfile) {
  const normHost = String(host || '').toLowerCase();
  const uid = String(authProfile?.userId || authProfile?.username || '');
  return new TextEncoder().encode(`ptg-vault-v1|${normHost}|${uid}`);
}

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
    achievements: {},
    activeTitle: '',
    bestTenTotalVideo: 0,
    bestTenTotalPerson: 0,
    history: [],
    promoSeen: false,
    nominationUsed: false,
    rankSnapshot: null,
    lastSavedAt: null
  };
}

function sanitizeRankSnapshot(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.checkedAt !== 'string') return null;
  return {
    checkedAt: raw.checkedAt,
    tierRanges: raw.tierRanges && typeof raw.tierRanges === 'object' ? { ...raw.tierRanges } : {},
    videos: raw.videos && typeof raw.videos === 'object' ? { ...raw.videos } : {},
    persons: raw.persons && typeof raw.persons === 'object' ? { ...raw.persons } : {}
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
    achievements: raw.achievements && typeof raw.achievements === 'object' ? { ...raw.achievements } : {},
    activeTitle: typeof raw.activeTitle === 'string' ? raw.activeTitle : '',
    bestTenTotalVideo: Math.max(0, Math.floor(Number(raw.bestTenTotalVideo) || 0)),
    bestTenTotalPerson: Math.max(0, Math.floor(Number(raw.bestTenTotalPerson) || 0)),
    history: Array.isArray(raw.history) ? raw.history.slice(0, 100) : [],
    promoSeen: Boolean(raw.promoSeen),
    nominationUsed: Boolean(raw.nominationUsed),
    rankSnapshot: sanitizeRankSnapshot(raw.rankSnapshot),
    lastSavedAt: typeof raw.lastSavedAt === 'string' ? raw.lastSavedAt : null
  };
}

/**
 * 旧バージョンで保存された平文キー（ptg_save_* / ptg3_data_* / ptg_instance_index_v1 / ptg_enc_catalog_v1_* 等）を完全消去
 */
export function purgeLegacyPlaintextStorage(storage = globalThis.localStorage) {
  if (!storage) return;
  try {
    const keysToRemove = [];
    if (typeof storage.length === 'number' && typeof storage.key === 'function') {
      for (let i = 0; i < storage.length; i++) {
        const k = storage.key(i);
        if (!k) continue;
        if (LEGACY_EXACT_KEYS.includes(k) || LEGACY_PREFIXES.some((p) => k.startsWith(p))) {
          keysToRemove.push(k);
        }
      }
    } else {
      LEGACY_EXACT_KEYS.forEach((k) => keysToRemove.push(k));
    }
    keysToRemove.forEach((k) => storage.removeItem(k));
  } catch {
    // Ignore storage iteration errors
  }
}

/**
 * ログイン認証済みプロフィールに紐づいた AES-256-GCM 暗号化セーブデータを復号＆改ざん検証して読み込む
 */
export async function loadEncryptedSave(host, authProfile, storage = globalThis.localStorage) {
  if (!storage || !host || !authProfile?.keyMaterial) {
    return { save: createEmptySave(), tampered: false };
  }
  const vaultKey = await computeVaultKey(host, authProfile);
  const raw = storage.getItem(vaultKey);
  if (!raw) {
    return { save: createEmptySave(), tampered: false };
  }

  try {
    if (!String(raw).startsWith(VAULT_HEADER)) {
      throw new Error('Invalid vault header');
    }
    const packed = base64UrlToBytes(String(raw).slice(VAULT_HEADER.length));
    // salt(16) + iv(12) + gcmTag(16) = minimum 44 bytes
    if (packed.length <= 44) {
      throw new Error('Truncated vault payload');
    }
    const salt = packed.slice(0, 16);
    const iv = packed.slice(16, 28);
    const cipher = packed.slice(28);
    const key = await deriveAesKey(authProfile, salt);
    const aad = buildAad(host, authProfile);

    const plainBuf = await getCrypto().subtle.decrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, cipher);
    const parsed = JSON.parse(new TextDecoder().decode(new Uint8Array(plainBuf)));
    if (!parsed || parsed.v !== 1 || parsed.host !== String(host).toLowerCase() || parsed.uid !== String(authProfile.userId)) {
      throw new Error('Vault envelope mismatch');
    }
    return { save: sanitizeSave(parsed.data), tampered: false };
  } catch {
    // 改ざん・破損・鍵不一致を検出 → 絶対に平文や改ざんデータを採用せず初期化
    try {
      storage.removeItem(vaultKey);
    } catch {
      // Ignore
    }
    return { save: createEmptySave(), tampered: true };
  }
}

/**
 * セーブデータを AES-256-GCM（ランダムソルト＋ランダムIV＋AAD認証タグ）で暗号化して保存
 */
export async function persistEncryptedSave(host, authProfile, save, storage = globalThis.localStorage) {
  if (!storage || !host || !authProfile?.keyMaterial) return null;
  const nowIso = new Date().toISOString();
  save.lastSavedAt = nowIso;

  try {
    const cryptoApi = getCrypto();
    const vaultKey = await computeVaultKey(host, authProfile);
    const salt = cryptoApi.getRandomValues(new Uint8Array(16));
    const iv = cryptoApi.getRandomValues(new Uint8Array(12));
    const key = await deriveAesKey(authProfile, salt);
    const aad = buildAad(host, authProfile);

    const envelope = {
      v: 1,
      host: String(host).toLowerCase(),
      uid: String(authProfile.userId),
      data: sanitizeSave(save)
    };
    const plainBytes = new TextEncoder().encode(JSON.stringify(envelope));
    const cipherBuf = await cryptoApi.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad }, key, plainBytes);
    const cipher = new Uint8Array(cipherBuf);

    const packed = new Uint8Array(salt.length + iv.length + cipher.length);
    packed.set(salt, 0);
    packed.set(iv, salt.length);
    packed.set(cipher, salt.length + iv.length);

    storage.setItem(vaultKey, VAULT_HEADER + bytesToBase64Url(packed));
    return nowIso;
  } catch {
    return null;
  }
}

export async function clearEncryptedSave(host, authProfile, storage = globalThis.localStorage) {
  if (!storage || !host || !authProfile?.keyMaterial) return;
  try {
    const vaultKey = await computeVaultKey(host, authProfile);
    storage.removeItem(vaultKey);
  } catch {
    // Ignore
  }
}

function sanitizeRecentLogins(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const host = String(item.host || '').trim().toLowerCase();
    const name = String(item.name || host).trim();
    const username = String(item.username || '').trim();
    if (!host) continue;
    const key = `${host}::${username.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ host, name: name || host, username });
    if (out.length >= 3) break;
  }
  return out;
}

/**
 * 端末UI設定 & 前回ログインしたインスタンス候補（パスワード・トークン・プレイ記録は一切含まない）
 */
export function loadDevicePrefs(storage = globalThis.localStorage) {
  const defaults = {
    animModeIdx: 0,
    lastMode: 'video',
    recentLogins: []
  };
  if (!storage) return defaults;
  try {
    const raw = storage.getItem(DEVICE_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    return {
      animModeIdx: Number.isInteger(parsed.animModeIdx) ? parsed.animModeIdx : 0,
      lastMode: parsed.lastMode === 'person' ? 'person' : 'video',
      recentLogins: sanitizeRecentLogins(parsed.recentLogins)
    };
  } catch {
    return defaults;
  }
}

export function saveDevicePrefs(patch, storage = globalThis.localStorage) {
  if (!storage) return;
  try {
    const cur = loadDevicePrefs(storage);
    const next = {
      animModeIdx: Number.isInteger(patch.animModeIdx) ? patch.animModeIdx : cur.animModeIdx,
      lastMode: patch.lastMode === 'person' ? 'person' : patch.lastMode === 'video' ? 'video' : cur.lastMode,
      recentLogins: Array.isArray(patch.recentLogins) ? sanitizeRecentLogins(patch.recentLogins) : cur.recentLogins
    };
    storage.setItem(DEVICE_PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

/**
 * 前回ログインしたインスタンス（host / インスタンス名 / ユーザー名）を先頭に保存
 * ※ パスワード・トークン・ポイント・所持カード等の機密情報は保存しない
 */
export function recordRecentLogin({ host, name, username }, storage = globalThis.localStorage) {
  if (!storage || !host) return;
  const cur = loadDevicePrefs(storage);
  const entry = {
    host: String(host).trim().toLowerCase(),
    name: String(name || host).trim(),
    username: String(username || '').trim()
  };
  saveDevicePrefs({ recentLogins: [entry, ...cur.recentLogins] }, storage);
}

