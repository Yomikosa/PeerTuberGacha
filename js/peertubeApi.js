/**
 * PeerTuberガチャ - PeerTube API インスタンス設定・OAuth認証・マルチソース取得・保護メディアキャッシュ
 */

import { makeThumbSvg, makeAvatarSvg, makeInstanceLogoSvg } from './mediaFallback.js';

export function normalizeHost(raw) {
  let h = String(raw || '').trim();
  h = h.replace(/^https?:\/\//i, '');
  h = h.replace(/\/.*$/, '');
  h = h.toLowerCase();
  return h;
}

export function isValidHost(host) {
  if (!host) return false;
  return /^[a-z0-9.-]+(?::\d{1,5})?$/.test(host) && (host.includes('.') || host.startsWith('localhost'));
}

export function buildOrigin(host) {
  const proto = host.startsWith('localhost') || host.startsWith('127.0.0.1') ? 'http' : 'https';
  return `${proto}://${host}`;
}

export function resolveMediaUrl(path, host) {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://') || path.startsWith('data:') || path.startsWith('blob:')) {
    return path;
  }
  return `${buildOrigin(host)}${path.startsWith('/') ? '' : '/'}${path}`;
}

/**
 * 動画サムネイル候補を PeerTube v3〜v9 全仕様（thumbnails[] / thumbnailPath / previewPath / 連合元host）から抽出
 */
export function extractVideoThumbCandidates(v, host, vHost = host) {
  const candidates = [];
  const pushUrl = (rawPath, targetHost = host) => {
    const resolved = resolveMediaUrl(rawPath, targetHost);
    if (resolved && !candidates.includes(resolved)) candidates.push(resolved);
  };

  // 1. PeerTube v7/v8/v9 thumbnails 配列（カード表示に最適な幅 ~560px 付近を優先）
  if (Array.isArray(v?.thumbnails) && v.thumbnails.length) {
    const sorted = [...v.thumbnails]
      .filter((t) => t && (t.url || t.path))
      .sort((a, b) => Math.abs((a.width || 560) - 560) - Math.abs((b.width || 560) - 560));
    sorted.forEach((t) => pushUrl(t.url || t.path, host));
  }

  // 2. 標準 thumbnailPath / previewPath / 絶対URLフィールド
  if (v?.thumbnailPath) pushUrl(v.thumbnailPath, host);
  if (v?.previewPath) pushUrl(v.previewPath, host);
  if (v?.thumbnailUrl) pushUrl(v.thumbnailUrl, host);
  if (v?.previewUrl) pushUrl(v.previewUrl, host);

  // 3. 連合動画の場合、元インスタンス側のパスもフォールバック候補に追加
  if (vHost && vHost !== host) {
    if (v?.thumbnailPath) pushUrl(v.thumbnailPath, vHost);
    if (v?.previewPath) pushUrl(v.previewPath, vHost);
  }

  return candidates;
}

/**
 * チャンネル／アカウントアバター候補を抽出
 */
export function extractChannelAvatarCandidates(ch, host, chHost = host) {
  const candidates = [];
  const pushUrl = (rawPath, targetHost = host) => {
    const resolved = resolveMediaUrl(rawPath, targetHost);
    if (resolved && !candidates.includes(resolved)) candidates.push(resolved);
  };

  if (Array.isArray(ch?.avatars) && ch.avatars.length) {
    const sorted = [...ch.avatars]
      .filter((a) => a && (a.url || a.path))
      .sort((a, b) => Math.abs((a.width || 120) - 120) - Math.abs((b.width || 120) - 120));
    sorted.forEach((a) => pushUrl(a.url || a.path, host));
  }
  if (ch?.avatar?.url || ch?.avatar?.path) {
    pushUrl(ch.avatar.url || ch.avatar.path, host);
  }
  if (chHost && chHost !== host && ch?.avatar?.path) {
    pushUrl(ch.avatar.path, chHost);
  }

  return candidates;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * インスタンス名・ロゴ候補を GET /api/v1/config から取得
 */
export async function fetchInstanceConfig(host, token = null, fetchImpl = fetch) {
  const origin = buildOrigin(host);
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  let name = host;
  let shortDescription = '';
  const logoCandidates = [];

  try {
    const res = await fetchImpl(`${origin}/api/v1/config`, { headers, referrerPolicy: 'no-referrer' });
    if (res.ok) {
      const cfg = await res.json();
      const inst = cfg?.instance || {};
      if (inst.name && String(inst.name).trim()) {
        name = String(inst.name).trim();
      }
      if (inst.shortDescription) {
        shortDescription = String(inst.shortDescription).trim();
      }
      if (Array.isArray(inst.avatars) && inst.avatars.length) {
        const sorted = [...inst.avatars]
          .filter((a) => a && (a.url || a.path))
          .sort((a, b) => Math.abs((a.width || 128) - 128) - Math.abs((b.width || 128) - 128));
        sorted.forEach((a) => {
          const url = resolveMediaUrl(a.url || a.path, host);
          if (url && !logoCandidates.includes(url)) logoCandidates.push(url);
        });
      }
    }
  } catch {
    // /api/v1/config 取得失敗時は標準ロゴパスへフォールバック
  }

  const defaults = [
    `${origin}/client/assets/images/favicon.png`,
    `${origin}/client/assets/images/logo.svg`,
    `${origin}/favicon.ico`
  ];
  defaults.forEach((url) => {
    if (!logoCandidates.includes(url)) logoCandidates.push(url);
  });

  return {
    host,
    name,
    shortDescription,
    logoUrl: logoCandidates[0] || makeInstanceLogoSvg(name),
    logoCandidates
  };
}

/**
 * PeerTube標準OAuthログイン（パスワードはメモリ上でのみ使用し保存しない）
 */
export async function performOAuthLogin(host, username, password, otpToken = '', fetchImpl = fetch) {
  if (!username || !password) {
    throw new Error('ユーザー名（またはメール）とパスワードの両方を入力してください');
  }

  const origin = buildOrigin(host);
  let cRes;
  try {
    cRes = await fetchImpl(`${origin}/api/v1/oauth-clients/local`, { referrerPolicy: 'no-referrer' });
  } catch {
    throw new Error(
      `${host} のOAuthクライアント取得がブロックされました（CORS制限・HTTPS未対応・ドメイン誤りの可能性があります）`
    );
  }
  if (!cRes.ok) {
    throw new Error(`OAuthクライアント取得失敗 (HTTP ${cRes.status})`);
  }
  const cData = await cRes.json();
  if (!cData.client_id || !cData.client_secret) {
    throw new Error('インスタンスからOAuthクライアント情報が返却されませんでした');
  }

  const body = new URLSearchParams({
    client_id: cData.client_id,
    client_secret: cData.client_secret,
    grant_type: 'password',
    response_type: 'code',
    username,
    password
  });

  const headers = { 'Content-Type': 'application/x-www-form-urlencoded' };
  if (otpToken && otpToken.trim()) {
    headers['x-peertube-otp'] = otpToken.trim();
  }

  let tRes;
  try {
    tRes = await fetchImpl(`${origin}/api/v1/users/token`, {
      method: 'POST',
      headers,
      body,
      referrerPolicy: 'no-referrer'
    });
  } catch {
    throw new Error('ログインリクエストがブロックされました（CORS制限の可能性があります。トークン直接入力をお試しください）');
  }

  if (!tRes.ok) {
    let detail = `HTTP ${tRes.status}`;
    let needsOtp = false;
    try {
      const errJson = await tRes.json();
      const rawDesc = errJson.error_description || errJson.detail || errJson.error || '';
      if (rawDesc) detail = rawDesc;
      if (
        tRes.headers?.get?.('x-peertube-otp') === 'required; app' ||
        errJson.code === 'missing_two_factor' ||
        /two.?factor|otp/i.test(String(rawDesc))
      ) {
        needsOtp = true;
      }
    } catch {
      // Ignore parse error
    }
    const err = new Error(
      needsOtp
        ? '2段階認証（2FA）が有効です。ワンタイムパスワード（6桁コード）を入力するか、トークン直接入力をご利用ください。'
        : `ログイン失敗: ${detail}`
    );
    err.needsOtp = needsOtp;
    throw err;
  }

  const tData = await tRes.json();
  if (!tData.access_token) {
    throw new Error('アクセストークンが返却されませんでした');
  }
  return tData.access_token;
}

/**
 * トークン検証 & ログインユーザー情報取得（必須ログイン検証 + 暗号化鍵素材取得用）
 * /api/v1/users/me の非公開フィールド（id, email, createdAt 等）はログイン成功時のみ取得可能
 */
export async function verifyTokenAndFetchUser(host, token, fetchImpl = fetch) {
  if (!token || !String(token).trim()) {
    throw new Error('アクセストークンを入力してください');
  }
  const origin = buildOrigin(host);
  let res;
  try {
    res = await fetchImpl(`${origin}/api/v1/users/me`, {
      headers: { Authorization: `Bearer ${token}` },
      referrerPolicy: 'no-referrer'
    });
  } catch {
    throw new Error(`${host} への認証確認が失敗しました（CORS制限またはネットワークエラーの可能性があります）`);
  }
  if (!res.ok) {
    throw new Error(`認証に失敗しました (HTTP ${res.status})。トークンまたはログイン情報をご確認ください。`);
  }
  const data = await res.json();
  const username = String(data.username || data.account?.name || data.account?.displayName || '').trim();
  const userId = String(data.id ?? data.account?.id ?? username);
  const email = String(data.email || '').trim().toLowerCase();
  const createdAt = String(data.createdAt || '');
  const accountId = String(data.account?.id ?? '');
  if (!username && !userId) {
    throw new Error('認証済みアカウント情報を取得できませんでした');
  }
  return {
    username: username || 'ユーザー',
    userId,
    email,
    createdAt,
    accountId,
    keyMaterial: `${String(host).toLowerCase()}|${userId}|${username}|${email}|${createdAt}|${accountId}`
  };
}

/**
 * PeerTubeインスタンスから動画＆チャンネルをマルチソース取得する（ログイン済みトークン必須）
 */
export async function fetchInstanceCatalog({
  host,
  token,
  onProgress = () => {},
  fetchImpl = fetch,
  requestDelayMs = 120
}) {
  if (!token) {
    throw new Error('ログインが必要です');
  }

  // ローカルのみに絞る設定は常時ON固定
  const localOnly = true;
  const origin = buildOrigin(host);
  const hostNoPort = host.replace(/:\d+$/, '');
  const localParam = 'isLocal=true&';
  const headers = { Authorization: `Bearer ${token}` };

  const videoMap = new Map();
  const personMap = new Map();

  const isHostMatch = (targetHost) => {
    const norm = normalizeHost(targetHost).replace(/:\d+$/, '');
    return !norm || norm === hostNoPort;
  };

  const upsertChannel = (ch, fallbackHost, videoMeta = null, fallbackAccount = null) => {
    if (!ch || !ch.name) return;
    const chHost = normalizeHost(ch.host || fallbackHost);
    if (localOnly && !isHostMatch(chHost)) return;

    const key = `${ch.name.toLowerCase()}@${chHost}`;
    const avatarCandidates = extractChannelAvatarCandidates(ch, host, chHost);
    if (!avatarCandidates.length && fallbackAccount) {
      avatarCandidates.push(...extractChannelAvatarCandidates(fallbackAccount, host, chHost));
    }
    const displayName = ch.displayName || ch.name;

    let entry = personMap.get(key);
    if (!entry) {
      entry = {
        id: key,
        name: displayName,
        handle: ch.name,
        host: chHost,
        followers: typeof ch.followersCount === 'number' ? ch.followersCount : 0,
        totalViews: 0,
        videoCount: typeof ch.videosCount === 'number' ? ch.videosCount : 0,
        _seenVideoIds: new Set(),
        _catCounts: {},
        sampleTitles: [],
        primaryCategoryId: null,
        description: ch.description || '',
        avatarUrl: avatarCandidates[0] || makeAvatarSvg(displayName, '#3f3f46', '#18181b'),
        avatarCandidates,
        url: ch.url || `${origin}/c/${encodeURIComponent(ch.name)}/videos`
      };
      personMap.set(key, entry);
    } else {
      if (typeof ch.followersCount === 'number' && ch.followersCount > entry.followers) {
        entry.followers = ch.followersCount;
      }
      if (typeof ch.videosCount === 'number' && ch.videosCount > entry.videoCount) {
        entry.videoCount = ch.videosCount;
      }
      if (ch.description && !entry.description) entry.description = ch.description;
      avatarCandidates.forEach((u) => {
        if (!entry.avatarCandidates.includes(u)) entry.avatarCandidates.push(u);
      });
      if (entry.avatarUrl.startsWith('data:') && entry.avatarCandidates.length) {
        entry.avatarUrl = entry.avatarCandidates[0];
      }
    }

    if (videoMeta && !entry._seenVideoIds.has(videoMeta.uuid)) {
      entry._seenVideoIds.add(videoMeta.uuid);
      entry.totalViews += videoMeta.views;
      if (entry._seenVideoIds.size > entry.videoCount) {
        entry.videoCount = entry._seenVideoIds.size;
      }
      if (videoMeta.title && entry.sampleTitles.length < 5) {
        entry.sampleTitles.push(videoMeta.title);
      }
      if (videoMeta.categoryId) {
        entry._catCounts[videoMeta.categoryId] = (entry._catCounts[videoMeta.categoryId] || 0) + 1;
        let bestCat = entry.primaryCategoryId;
        let bestCnt = bestCat ? entry._catCounts[bestCat] || 0 : 0;
        for (const [cid, cnt] of Object.entries(entry._catCounts)) {
          if (cnt > bestCnt) {
            bestCnt = cnt;
            bestCat = Number(cid);
          }
        }
        entry.primaryCategoryId = bestCat;
      }
    }
  };

  const upsertVideo = (v) => {
    const uuid = v?.uuid || (v?.id != null ? String(v.id) : '');
    if (!uuid) return;
    const privacyId = v.privacy && typeof v.privacy.id === 'number' ? v.privacy.id : 1;
    // 誰がログインしても同じインスタンスなら同じ結果になるよう、限定公開(2)・非公開(3)・パスワード保護(5)は除外
    // インスタンス共通で閲覧可能な公開(1)およびログイン限定(4)のみ対象
    if (privacyId !== 1 && privacyId !== 4) return;

    const ch = v.channel || v.account || {};
    const vHost = normalizeHost(ch.host || host);
    if (localOnly && !isHostMatch(vHost)) return;

    const thumbCandidates = extractVideoThumbCandidates(v, host, vHost);
    const views = typeof v.views === 'number' ? v.views : 0;
    const likes = typeof v.likes === 'number' ? v.likes : 0;
    const rawCatId = v.category && v.category.id != null ? Number(v.category.id) : null;
    const categoryId = Number.isFinite(rawCatId) ? rawCatId : null;
    const categoryLabel = v.category && typeof v.category.label === 'string' ? v.category.label.trim() : '';

    if (!videoMap.has(uuid)) {
      videoMap.set(uuid, {
        id: uuid,
        title: v.name || '無題の動画',
        channelName: ch.displayName || ch.name || '不明なチャンネル',
        channelHandle: ch.name || 'unknown',
        host: vHost,
        views,
        likes,
        duration: typeof v.duration === 'number' ? v.duration : 0,
        privacy: privacyId,
        categoryId,
        categoryLabel,
        description: v.description || '',
        thumbnailUrl: thumbCandidates[0] || makeThumbSvg(v.name || 'VIDEO', 'VIDEO', '#1e293b', '#475569'),
        thumbnailCandidates: thumbCandidates,
        url: v.url || `${origin}/w/${v.shortUUID || uuid}`
      });
    } else {
      const prev = videoMap.get(uuid);
      if (privacyId > prev.privacy) prev.privacy = privacyId;
      if (v.description && !prev.description) prev.description = v.description;
      if (categoryId != null && prev.categoryId == null) prev.categoryId = categoryId;
      if (categoryLabel && !prev.categoryLabel) prev.categoryLabel = categoryLabel;
      if (likes > prev.likes) prev.likes = likes;
      if (views > prev.views) prev.views = views;
      thumbCandidates.forEach((u) => {
        if (!prev.thumbnailCandidates.includes(u)) prev.thumbnailCandidates.push(u);
      });
      if (prev.thumbnailUrl.startsWith('data:') && prev.thumbnailCandidates.length) {
        prev.thumbnailUrl = prev.thumbnailCandidates[0];
      }
    }

    upsertChannel(ch, host, { uuid, views, title: v.name || '', categoryId }, v.account);
  };

  // 0. インスタンスの動画カテゴリ定義を取得（カスタムカテゴリ対応・失敗時は標準定義を使用）
  const categories = {};
  try {
    const catRes = await fetchImpl(`${origin}/api/v1/videos/categories`, {
      headers,
      referrerPolicy: 'no-referrer'
    });
    if (catRes.ok) {
      const catJson = await catRes.json();
      if (catJson && typeof catJson === 'object' && !Array.isArray(catJson)) {
        Object.entries(catJson).forEach(([k, val]) => {
          const id = Number(k);
          if (Number.isFinite(id) && typeof val === 'string' && val.trim()) {
            categories[id] = val.trim();
          }
        });
      }
    }
  } catch {
    // Fallback to built-in PeerTube standard categories
  }

  // 1. インスタンス共通の動画マルチソース取得（人気順・新着順・低再生順、限定公開/非公開は除外）
  const videoPlans = [
    { label: '人気動画', sort: '-views', pages: 2 },
    { label: '新着動画', sort: '-publishedAt', pages: 2 },
    { label: '低再生動画', sort: 'views', pages: 1 }
  ];

  let firstRequestError = null;
  for (const plan of videoPlans) {
    for (let page = 0; page < plan.pages; page++) {
      onProgress(`取得中... ${plan.label} (${page + 1}/${plan.pages}) / 動画 ${videoMap.size}本`);
      try {
        const url = `${origin}/api/v1/videos?${localParam}count=50&sort=${plan.sort}&start=${page * 50}`;
        const res = await fetchImpl(url, { headers, referrerPolicy: 'no-referrer' });
        if (!res.ok) {
          if (videoMap.size === 0 && !firstRequestError) {
            firstRequestError = new Error(`HTTP ${res.status}`);
          }
          break;
        }
        const data = await res.json();
        const items = Array.isArray(data.data) ? data.data : [];
        items.forEach((v) => upsertVideo(v));
        if (items.length < 50) break;
        if (requestDelayMs > 0) await sleep(requestDelayMs);
      } catch (err) {
        if (videoMap.size === 0 && !firstRequestError) {
          firstRequestError = err;
        }
        break;
      }
    }
  }

  // 2. チャンネル一覧もページネーション取得（ソート順固定で共通化）
  for (let page = 0; page < 3; page++) {
    onProgress(`人物（チャンネル）取得中... (${page + 1}/3) / 現在 ${personMap.size}人`);
    try {
      const chRes = await fetchImpl(`${origin}/api/v1/video-channels?count=50&start=${page * 50}`, {
        headers,
        referrerPolicy: 'no-referrer'
      });
      if (!chRes.ok) break;
      const chData = await chRes.json();
      const chItems = Array.isArray(chData.data) ? chData.data : [];
      chItems.forEach((ch) => upsertChannel(ch, host, null));
      if (chItems.length < 50) break;
      if (requestDelayMs > 0) await sleep(requestDelayMs);
    } catch {
      break;
    }
  }

  const videos = Array.from(videoMap.values());
  const persons = Array.from(personMap.values()).map(({ _seenVideoIds, _catCounts, ...clean }) => clean);

  if (videos.length === 0 && persons.length === 0) {
    if (firstRequestError) {
      const isNetworkOrCors =
        firstRequestError instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(firstRequestError.message || '');
      if (isNetworkOrCors) {
        throw new Error(
          `${host} へ接続できませんでした。CORS設定によるブロック、HTTPS未対応、またはドメイン誤りの可能性があります。`
        );
      }
      throw new Error(`データ取得に失敗しました (${firstRequestError.message})`);
    }
    if (localOnly) {
      const err = new Error('このインスタンスのローカル動画・チャンネルが見つかりませんでした。');
      err.isLocalEmpty = true;
      throw err;
    }
    throw new Error('動画・チャンネルが見つかりませんでした。');
  }

  return { videos, persons, categories };
}

/**
 * 保護サムネイル／アバター／インスタンスロゴ用の多段フォールバック＆Blobキャッシュローダー
 * 1. Authorization: Bearer 付き fetch() → Blob ObjectURL
 * 2. PeerTube 公式 POST /api/v1/videos/{id}/token → ?videoFileToken=...（CORSプリフライト不要）
 * 3. 複数候補 URL（thumbnails[] / thumbnailPath / previewPath / 連合元ホスト）を順次試行
 * 4. すべて失敗した場合のみ SVG フォールバック
 */
export class ProtectedMediaLoader {
  constructor() {
    this.cache = new Map(); // originalUrl -> blobObjectUrl or tokenizedUrl
    this.inflight = new Map();
    this.videoFileTokens = new Map(); // videoId -> { token, expiresAt }
    this.tokenInflight = new Map();
  }

  getCached(url) {
    if (!url) return null;
    return this.cache.get(url) || null;
  }

  async resolve(originalUrl, authToken, fetchImpl = fetch) {
    if (!originalUrl || !authToken || !/^https?:\/\//i.test(originalUrl)) {
      return null;
    }
    if (this.cache.has(originalUrl)) {
      return this.cache.get(originalUrl);
    }
    if (this.inflight.has(originalUrl)) {
      return this.inflight.get(originalUrl);
    }

    const promise = (async () => {
      try {
        const res = await fetchImpl(originalUrl, {
          headers: { Authorization: `Bearer ${authToken}` },
          referrerPolicy: 'no-referrer'
        });
        if (!res.ok) return null;
        const ct = (res.headers?.get?.('content-type') || '').toLowerCase();
        // ログインページ等のHTML誤キャッシュを防止
        if (ct && !ct.startsWith('image/') && ct !== 'application/octet-stream') {
          return null;
        }
        const blob = await res.blob();
        if (!blob || blob.size === 0) return null;
        const objectUrl = URL.createObjectURL(blob);
        this.cache.set(originalUrl, objectUrl);
        return objectUrl;
      } catch {
        return null;
      } finally {
        this.inflight.delete(originalUrl);
      }
    })();

    this.inflight.set(originalUrl, promise);
    return promise;
  }

  async fetchVideoFileToken(host, videoId, authToken, fetchImpl = fetch) {
    if (!host || !videoId || !authToken) return null;
    const cached = this.videoFileTokens.get(videoId);
    if (cached && cached.expiresAt > Date.now() + 15_000) {
      return cached.token;
    }
    if (this.tokenInflight.has(videoId)) {
      return this.tokenInflight.get(videoId);
    }

    const origin = buildOrigin(host);
    const promise = (async () => {
      try {
        const res = await fetchImpl(`${origin}/api/v1/videos/${encodeURIComponent(videoId)}/token`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
          referrerPolicy: 'no-referrer'
        });
        if (!res.ok) return null;
        const data = await res.json();
        const fileToken = data?.files?.token;
        if (!fileToken) return null;
        const expiresAt = data?.files?.expires ? Date.parse(data.files.expires) || Date.now() + 1800_000 : Date.now() + 1800_000;
        this.videoFileTokens.set(videoId, { token: fileToken, expiresAt });
        return fileToken;
      } catch {
        return null;
      } finally {
        this.tokenInflight.delete(videoId);
      }
    })();

    this.tokenInflight.set(videoId, promise);
    return promise;
  }

  async handleImageError(imgEl, authToken, fallbackBuilder, host = '') {
    if (!imgEl || imgEl.dataset.fallbackDone === '1') return;

    const origUrl = imgEl.dataset.origSrc || imgEl.getAttribute('src') || '';

    // 1. Authorization: Bearer 付き fetch() で保護メディアを取得
    if (imgEl.dataset.triedAuth !== '1') {
      imgEl.dataset.triedAuth = '1';
      if (authToken && /^https?:\/\//i.test(origUrl)) {
        const objectUrl = await this.resolve(origUrl, authToken);
        if (objectUrl) {
          imgEl.src = objectUrl;
          return;
        }
      }
    }

    // 2. PeerTube 公式 videoFileToken クエリパラメータで認証（CORSプリフライト不要）
    if (imgEl.dataset.triedVideoToken !== '1' && imgEl.dataset.videoId && authToken && host && /^https?:\/\//i.test(origUrl)) {
      imgEl.dataset.triedVideoToken = '1';
      const fileToken = await this.fetchVideoFileToken(host, imgEl.dataset.videoId, authToken);
      if (fileToken) {
        const sep = origUrl.includes('?') ? '&' : '?';
        const tokenizedUrl = `${origUrl}${sep}videoFileToken=${encodeURIComponent(fileToken)}`;
        if (typeof imgEl.addEventListener === 'function') {
          imgEl.addEventListener('load', () => this.cache.set(origUrl, tokenizedUrl), { once: true });
        }
        imgEl.src = tokenizedUrl;
        return;
      }
    }

    // 3. 複数候補 URL（thumbnails[] / previewPath / thumbnailPath / ロゴ候補等）を順番に試行
    if (imgEl.dataset.candidates) {
      try {
        const list = JSON.parse(imgEl.dataset.candidates);
        const idx = Number(imgEl.dataset.candidateIdx || '0') + 1;
        if (Array.isArray(list) && idx < list.length) {
          imgEl.dataset.candidateIdx = String(idx);
          imgEl.dataset.origSrc = list[idx];
          imgEl.dataset.triedAuth = '';
          imgEl.dataset.triedVideoToken = '';
          imgEl.src = this.getCached(list[idx]) || list[idx];
          return;
        }
      } catch {
        // Ignore malformed candidates JSON
      }
    }

    // 4. 最終SVGフォールバック
    imgEl.dataset.fallbackDone = '1';
    imgEl.src = typeof fallbackBuilder === 'function' ? fallbackBuilder() : fallbackBuilder;
  }

  revokeAll() {
    for (const val of this.cache.values()) {
      if (typeof val === 'string' && val.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(val);
        } catch {
          // Ignore
        }
      }
    }
    this.cache.clear();
    this.inflight.clear();
    this.videoFileTokens.clear();
    this.tokenInflight.clear();
  }
}
