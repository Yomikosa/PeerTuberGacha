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
    const res = await fetchImpl(`${origin}/api/v1/config`, { headers });
    if (res.ok) {
      const cfg = await res.json();
      const inst = cfg?.instance || {};
      if (inst.name && String(inst.name).trim()) {
        name = String(inst.name).trim();
      }
      if (inst.shortDescription) {
        shortDescription = String(inst.shortDescription).trim();
      }
      // PeerTube v5+ instance avatars (優先度高)
      if (Array.isArray(inst.avatars) && inst.avatars.length) {
        const sorted = [...inst.avatars]
          .filter((a) => a && a.path)
          .sort((a, b) => Math.abs((a.width || 128) - 128) - Math.abs((b.width || 128) - 128));
        sorted.forEach((a) => {
          const url = resolveMediaUrl(a.path, host);
          if (url && !logoCandidates.includes(url)) logoCandidates.push(url);
        });
      }
    }
  } catch {
    // /api/v1/config が取れなくても標準ロゴパスにフォールバック
  }

  // PeerTube 標準・カスタムブランディングロゴパス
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
    cRes = await fetchImpl(`${origin}/api/v1/oauth-clients/local`);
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
      body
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
 * トークン検証 & ログインユーザー情報取得（必須ログイン検証用）
 */
export async function verifyTokenAndFetchUser(host, token, fetchImpl = fetch) {
  if (!token || !String(token).trim()) {
    throw new Error('アクセストークンを入力してください');
  }
  const origin = buildOrigin(host);
  let res;
  try {
    res = await fetchImpl(`${origin}/api/v1/users/me`, {
      headers: { Authorization: `Bearer ${token}` }
    });
  } catch {
    throw new Error(`${host} への認証確認が失敗しました（CORS制限またはネットワークエラーの可能性があります）`);
  }
  if (!res.ok) {
    throw new Error(`認証に失敗しました (HTTP ${res.status})。トークンまたはログイン情報をご確認ください。`);
  }
  const data = await res.json();
  return data.username || data.account?.displayName || data.account?.name || 'ユーザー';
}

/**
 * PeerTubeインスタンスから動画＆チャンネルをマルチソース取得する（ログイン済みトークン必須）
 */
export async function fetchInstanceCatalog({
  host,
  localOnly = true,
  token,
  onProgress = () => {},
  fetchImpl = fetch,
  requestDelayMs = 120
}) {
  if (!token) {
    throw new Error('ログインが必要です');
  }

  const origin = buildOrigin(host);
  const hostNoPort = host.replace(/:\d+$/, '');
  const localParam = localOnly ? 'isLocal=true&' : '';
  const headers = { Authorization: `Bearer ${token}` };

  const videoMap = new Map();
  const personMap = new Map();

  const isHostMatch = (targetHost) => {
    const norm = normalizeHost(targetHost).replace(/:\d+$/, '');
    return !norm || norm === hostNoPort;
  };

  const upsertChannel = (ch, fallbackHost, videoMeta = null) => {
    if (!ch || !ch.name) return;
    const chHost = normalizeHost(ch.host || fallbackHost);
    if (localOnly && !isHostMatch(chHost)) return;

    const key = `${ch.name.toLowerCase()}@${chHost}`;
    const avatarPath =
      (Array.isArray(ch.avatars) && ch.avatars[0]?.path) ||
      (ch.avatar && ch.avatar.path) ||
      '';
    const resolvedAvatar = resolveMediaUrl(avatarPath, host);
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
        avatarUrl: resolvedAvatar || makeAvatarSvg(displayName, '#3f3f46', '#18181b'),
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
      if (resolvedAvatar && entry.avatarUrl.startsWith('data:')) entry.avatarUrl = resolvedAvatar;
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

  const upsertVideo = (v, forceLocal = false) => {
    const uuid = v?.uuid || (v?.id != null ? String(v.id) : '');
    if (!uuid) return;
    const ch = v.channel || v.account || {};
    const vHost = normalizeHost(ch.host || host);
    if (localOnly && !forceLocal && !isHostMatch(vHost)) return;

    const thumbPath = v.thumbnailPath || v.previewPath || '';
    const privacyId = v.privacy && typeof v.privacy.id === 'number' ? v.privacy.id : 1;
    const views = typeof v.views === 'number' ? v.views : 0;
    const likes = typeof v.likes === 'number' ? v.likes : 0;
    const categoryId = v.category && typeof v.category.id === 'number' ? v.category.id : null;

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
        description: v.description || '',
        thumbnailUrl: resolveMediaUrl(thumbPath, host) || makeThumbSvg(v.name || 'VIDEO', 'VIDEO', '#1e293b', '#475569'),
        url: v.url || `${origin}/w/${v.shortUUID || uuid}`
      });
    } else {
      const prev = videoMap.get(uuid);
      if (privacyId > prev.privacy) prev.privacy = privacyId;
      if (v.description && !prev.description) prev.description = v.description;
      if (likes > prev.likes) prev.likes = likes;
      if (views > prev.views) prev.views = views;
    }

    upsertChannel(ch, host, { uuid, views, title: v.name || '', categoryId });
  };

  // 1. 動画マルチソース取得（人気順・新着順・低再生順）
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
        const res = await fetchImpl(url, { headers });
        if (!res.ok) {
          if (videoMap.size === 0 && !firstRequestError) {
            firstRequestError = new Error(`HTTP ${res.status}`);
          }
          break;
        }
        const data = await res.json();
        const items = Array.isArray(data.data) ? data.data : [];
        items.forEach((v) => upsertVideo(v, false));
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

  // 2. 自分の限定公開・非公開・ログイン限定動画を合流
  for (let page = 0; page < 2; page++) {
    onProgress(`ログイン限定・自分の動画を取得中... (${page + 1}/2)`);
    try {
      const meRes = await fetchImpl(`${origin}/api/v1/users/me/videos?count=100&start=${page * 100}`, { headers });
      if (!meRes.ok) break;
      const meData = await meRes.json();
      const meItems = Array.isArray(meData.data) ? meData.data : [];
      meItems.forEach((v) => upsertVideo(v, true));
      if (meItems.length < 100) break;
      if (requestDelayMs > 0) await sleep(requestDelayMs);
    } catch {
      break;
    }
  }

  // 3. チャンネル一覧もページネーション取得
  for (let page = 0; page < 3; page++) {
    onProgress(`人物（チャンネル）取得中... (${page + 1}/3) / 現在 ${personMap.size}人`);
    try {
      const chRes = await fetchImpl(`${origin}/api/v1/video-channels?count=50&start=${page * 50}`, { headers });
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
      const err = new Error('ローカルデータが見つかりませんでした。「ローカルのみに絞る」をOFFにして再接続してみてください。');
      err.isLocalEmpty = true;
      throw err;
    }
    throw new Error('動画・チャンネルが見つかりませんでした。');
  }

  return { videos, persons };
}

/**
 * 保護サムネイル／アバター／インスタンスロゴ候補用の Blob ObjectURL キャッシュローダー
 */
export class ProtectedMediaLoader {
  constructor() {
    this.cache = new Map();
    this.inflight = new Map();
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
          headers: { Authorization: `Bearer ${authToken}` }
        });
        if (!res.ok) return null;
        const blob = await res.blob();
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

  async handleImageError(imgEl, authToken, fallbackBuilder) {
    if (!imgEl || imgEl.dataset.fallbackDone === '1') return;

    // 1. まず現在のURLに対して認証付き fetch を試す
    const origUrl = imgEl.dataset.origSrc || imgEl.getAttribute('src') || '';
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

    // 2. インスタンスロゴ等の複数候補 URL があれば順番に試行
    if (imgEl.dataset.candidates) {
      try {
        const list = JSON.parse(imgEl.dataset.candidates);
        const idx = Number(imgEl.dataset.candidateIdx || '0') + 1;
        if (Array.isArray(list) && idx < list.length) {
          imgEl.dataset.candidateIdx = String(idx);
          imgEl.dataset.origSrc = list[idx];
          imgEl.dataset.triedAuth = '';
          imgEl.src = list[idx];
          return;
        }
      } catch {
        // Ignore malformed candidates JSON
      }
    }

    // 3. 最終SVGフォールバック
    imgEl.dataset.fallbackDone = '1';
    imgEl.src = typeof fallbackBuilder === 'function' ? fallbackBuilder() : fallbackBuilder;
  }

  revokeAll() {
    for (const objectUrl of this.cache.values()) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore
      }
    }
    this.cache.clear();
    this.inflight.clear();
  }
}
