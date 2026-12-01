/**
 * PeerTuberガチャ - インスタンス共通ランクデータの暗号化・復号・共有モジュール
 * Web Crypto API (PBKDF2-SHA256 + AES-256-GCM) を使用し、
 * 同じインスタンスへ接続した全ユーザーが同一の図鑑No・レアリティ・パック配分を共有できるようにする。
 */

const CATALOG_KEY_PREFIX = 'ptg_enc_catalog_v1_';
const CRYPTO_SALT = 'PeerTuberGacha::InstanceCatalog::v1';
const PREFIX = 'PTGC1-';

function getCryptoSubtle() {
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
  const normalized = String(str || '').replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 ? '='.repeat(4 - (normalized.length % 4)) : '';
  const bin = atob(normalized + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function compressUtf8(text) {
  const raw = new TextEncoder().encode(text);
  if (typeof CompressionStream === 'undefined') {
    const out = new Uint8Array(raw.length + 1);
    out[0] = 0; // uncompressed flag
    out.set(raw, 1);
    return out;
  }
  const cs = new CompressionStream('deflate-raw');
  const writer = cs.writable.getWriter();
  writer.write(raw);
  writer.close();
  const chunks = [];
  const reader = cs.readable.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total + 1);
  out[0] = 1; // deflate-raw flag
  let offset = 1;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return out;
}

async function decompressUtf8(bytes) {
  if (!bytes || !bytes.length) throw new Error('暗号化データが空です');
  const flag = bytes[0];
  const body = bytes.slice(1);
  if (flag === 0) {
    return new TextDecoder().decode(body);
  }
  if (flag !== 1 || typeof DecompressionStream === 'undefined') {
    throw new Error('圧縮形式を展開できません');
  }
  const ds = new DecompressionStream('deflate-raw');
  const writer = ds.writable.getWriter();
  writer.write(body);
  writer.close();
  const chunks = [];
  const reader = ds.readable.getReader();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const total = chunks.reduce((s, c) => s + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return new TextDecoder().decode(out);
}

async function deriveInstanceKey(host) {
  const cryptoApi = getCryptoSubtle();
  const enc = new TextEncoder();
  const keyMaterial = await cryptoApi.subtle.importKey(
    'raw',
    enc.encode(`${CRYPTO_SALT}::${String(host || '').toLowerCase()}`),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );
  return cryptoApi.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode(`ptg-host-salt:${String(host || '').toLowerCase()}`),
      iterations: 60000,
      hash: 'SHA-256'
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * 現在の分類済み動画・人物ランク表からコンパクトな共通スナップショットを構築
 */
export function buildCatalogSnapshot(host, videos, persons, tierRanges) {
  const vMap = {};
  (videos || []).forEach((v) => {
    vMap[v.id] = [v.no, v.rarity, v.pack];
  });
  const pMap = {};
  (persons || []).forEach((p) => {
    pMap[p.id] = [p.no, p.rarity, p.pack];
  });
  return {
    v: 1,
    host: String(host || '').toLowerCase(),
    createdAt: new Date().toISOString(),
    tierRanges: { ...(tierRanges || {}) },
    videos: vMap,
    persons: pMap
  };
}

/**
 * インスタンス共通ランクデータを AES-256-GCM で暗号化して文字列化（PTGC1-...）
 */
export async function encryptCatalogSnapshot(host, snapshot) {
  const cryptoApi = getCryptoSubtle();
  const normHost = String(host || '').toLowerCase();
  const key = await deriveInstanceKey(normHost);
  const iv = cryptoApi.getRandomValues(new Uint8Array(12));
  const plain = await compressUtf8(JSON.stringify({ ...snapshot, host: normHost }));
  const cipherBuf = await cryptoApi.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
  const cipher = new Uint8Array(cipherBuf);
  const packed = new Uint8Array(iv.length + cipher.length);
  packed.set(iv, 0);
  packed.set(cipher, iv.length);
  return PREFIX + bytesToBase64Url(packed);
}

/**
 * 暗号化された共通ランクデータ（PTGC1-...）を復号・検証する
 * 別インスタンスのコードや改ざんデータは復号エラーとして拒否される
 */
export async function decryptCatalogSnapshot(host, rawCode) {
  const code = String(rawCode || '').trim();
  if (!code.startsWith(PREFIX)) {
    throw new Error('共通ランクコードの形式が正しくありません（PTGC1-...）');
  }
  const cryptoApi = getCryptoSubtle();
  const normHost = String(host || '').toLowerCase();
  const packed = base64UrlToBytes(code.slice(PREFIX.length));
  if (packed.length <= 16) {
    throw new Error('暗号化データが破損しています');
  }
  const iv = packed.slice(0, 12);
  const cipher = packed.slice(12);
  const key = await deriveInstanceKey(normHost);

  let plainBuf;
  try {
    plainBuf = await cryptoApi.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  } catch {
    throw new Error(`この暗号化ランクデータは「${normHost}」用ではないか、破損しています`);
  }

  const text = await decompressUtf8(new Uint8Array(plainBuf));
  const parsed = JSON.parse(text);
  if (!parsed || parsed.host !== normHost) {
    throw new Error('インスタンス名が一致しないため適用できません');
  }
  return parsed;
}

/**
 * 復号済みの共通ランクスナップショットを現在の動画・人物データへ適用
 * スナップショットに含まれるカードは全員完全に同じ No / レアリティ / パックになる
 */
export function applyCatalogSnapshot(videos, persons, tierRanges, snapshot) {
  if (!snapshot) return { videos, persons, tierRanges, applied: false };

  let nextVideos = videos.map((v) => {
    const entry = snapshot.videos && snapshot.videos[v.id];
    if (!entry) return v;
    return {
      ...v,
      no: Number(entry[0]) || v.no,
      rarity: entry[1] || v.rarity,
      pack: entry[2] || v.pack
    };
  });
  nextVideos.sort((a, b) => a.no - b.no || a.id.localeCompare(b.id));

  let nextPersons = persons.map((p) => {
    const entry = snapshot.persons && snapshot.persons[p.id];
    if (!entry) return p;
    return {
      ...p,
      no: Number(entry[0]) || p.no,
      rarity: entry[1] || p.rarity,
      pack: entry[2] || p.pack
    };
  });
  nextPersons.sort((a, b) => a.no - b.no || a.id.localeCompare(b.id));

  const nextTierRanges =
    snapshot.tierRanges && Object.keys(snapshot.tierRanges).length
      ? { ...tierRanges, ...snapshot.tierRanges }
      : tierRanges;

  return {
    videos: nextVideos,
    persons: nextPersons,
    tierRanges: nextTierRanges,
    applied: true
  };
}

export function saveEncryptedCatalog(host, encryptedCode, storage = globalThis.localStorage) {
  if (!storage || !host || !encryptedCode) return;
  try {
    storage.setItem(CATALOG_KEY_PREFIX + String(host).toLowerCase(), encryptedCode);
  } catch {
    // Ignore storage quota errors
  }
}

export function loadEncryptedCatalog(host, storage = globalThis.localStorage) {
  if (!storage || !host) return null;
  try {
    return storage.getItem(CATALOG_KEY_PREFIX + String(host).toLowerCase()) || null;
  } catch {
    return null;
  }
}

export function clearEncryptedCatalog(host, storage = globalThis.localStorage) {
  if (!storage || !host) return;
  try {
    storage.removeItem(CATALOG_KEY_PREFIX + String(host).toLowerCase());
  } catch {
    // Ignore
  }
}
