/**
 * PeerTuberガチャ - UIレンダリング・TCGカード・図鑑・実績・3フェーズ開封シアター演出
 */

import {
  RARITY_ORDER,
  RARITY_META,
  VIDEO_PACKS,
  PERSON_PACKS,
  PRIVACY_BADGE,
  PACK_UNLOCK_COST,
  MULTI_UNLOCK_COST,
  ACHIEVEMENT_CATEGORIES,
  ACHIEVEMENTS,
  HIGH_RARITIES,
  CONFETTI_RARITIES
} from './constants.js';
import { escapeXml, makeThumbSvg, makeAvatarSvg, makeInstanceLogoSvg } from './mediaFallback.js';
import { formatCompactViews, formatCompactNum, formatDuration } from './classifier.js';
import { sfx } from './sfx.js';
import { GachaParticles } from './particles.js';

export const esc = escapeXml;
export const COLLECTION_PAGE_SIZE = 60;

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let particlesEngine = null;
function getParticles() {
  if (!particlesEngine) {
    const canvas = document.getElementById('overlay-particles');
    if (canvas) particlesEngine = new GachaParticles(canvas);
  }
  return particlesEngine;
}

export function clearOverlayParticles() {
  if (particlesEngine) particlesEngine.clear();
}

export function stopOverlayParticles() {
  if (particlesEngine) particlesEngine.stop();
}

let toastTimer = null;
export function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
}

export async function copyToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    document.execCommand('copy');
    return true;
  } catch {
    return false;
  } finally {
    document.body.removeChild(ta);
  }
}

export function openModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.remove('hidden');
}

export function closeModal(id) {
  const el = document.getElementById(id);
  if (el) el.classList.add('hidden');
  if (id === 'gacha-overlay') {
    cancelPointsAbsorption();
    stopOverlayParticles();
  }
}

export function setBannerStatus(elId, type, text) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (!text) {
    el.className = 'status-banner hidden';
    el.textContent = '';
    return;
  }
  el.className = `status-banner status-${type}`;
  el.textContent = text;
}

export function privacyBadgeHtml(privacy, small = false) {
  const badge = PRIVACY_BADGE[privacy];
  if (!badge) return '';
  return `<span class="pill-tag ${small ? 'pill-tag-sm' : ''} ${badge.cls}">${badge.label}</span>`;
}

export function getModeContext(state) {
  const isVideo = state.mode === 'video';
  const videoPackDefs = state.videoPacks && state.videoPacks.length ? state.videoPacks : [VIDEO_PACKS[0]];
  return {
    isVideo,
    list: isVideo ? state.videos : state.persons,
    ownedMap: isVideo ? state.save.ownedVideos : state.save.ownedPersons,
    favMap: isVideo ? state.save.favVideos : state.save.favPersons,
    packDefs: isVideo ? videoPackDefs : PERSON_PACKS,
    unlockedPacks: isVideo ? state.save.unlockedVideoPacks : state.save.unlockedPersonPacks,
    selectedPackId: isVideo ? state.selectedVideoPack : state.selectedPersonPack,
    unit: isVideo ? '本' : '人'
  };
}

export function getPackPool(state, packId, mode = state.mode) {
  const list = mode === 'video' ? state.videos : state.persons;
  if (packId === 'all') return list;
  return list.filter((item) => item.pack === packId);
}

/**
 * 数値＋単位フォーマッタ（例: 64.5 + 万人 / 12.4 + 万回）
 */
export function formatHeroMetric(num, isVideo) {
  const n = Math.max(0, Number(num) || 0);
  const baseUnit = isVideo ? '回' : '人';
  if (n >= 100000000) {
    const val = n / 100000000;
    return { numStr: val >= 100 ? Math.round(val).toString() : val.toFixed(1).replace(/\.0$/, ''), unit: `億${baseUnit}` };
  }
  if (n >= 10000) {
    const val = n / 10000;
    return { numStr: val >= 100 ? Math.round(val).toString() : val.toFixed(1).replace(/\.0$/, ''), unit: `万${baseUnit}` };
  }
  return { numStr: n.toLocaleString('ja-JP'), unit: baseUnit };
}

/**
 * 保護メディア・複数候補・no-referrer・キャッシュ再利用を一元付与する<img>属性ビルダー
 */
function mediaImgAttrs(state, { url, candidates = [], kind, title, tag = '', videoId = '' }) {
  const list = Array.isArray(candidates) && candidates.length ? candidates : url ? [url] : [];
  const primary = list[0] || url || '';
  const cached = state?.mediaLoader?.getCached?.(primary) || '';
  const src = cached || primary;
  const parts = [
    `src="${esc(src)}"`,
    `referrerpolicy="no-referrer"`,
    `data-orig-src="${esc(primary)}"`,
    `data-candidate-idx="0"`,
    `data-candidates="${esc(JSON.stringify(list))}"`,
    `data-protected-media="${esc(kind)}"`,
    `data-media-title="${esc(title)}"`
  ];
  if (tag) parts.push(`data-media-tag="${esc(tag)}"`);
  if (videoId) parts.push(`data-video-id="${esc(videoId)}"`);
  return parts.join(' ');
}

function applyInstanceLogoToImg(imgEl, instanceInfo, state = null) {
  if (!imgEl || !instanceInfo) return;
  const candidates = instanceInfo.logoCandidates || [];
  const firstUrl = candidates[0] || instanceInfo.logoUrl || makeInstanceLogoSvg(instanceInfo.name);
  const cached = state?.mediaLoader?.getCached?.(firstUrl) || '';
  imgEl.referrerPolicy = 'no-referrer';
  imgEl.dataset.triedAuth = '';
  imgEl.dataset.triedVideoToken = '';
  imgEl.dataset.fallbackDone = '';
  imgEl.dataset.candidateIdx = '0';
  imgEl.dataset.candidates = JSON.stringify(candidates);
  imgEl.dataset.origSrc = firstUrl;
  imgEl.dataset.mediaTitle = instanceInfo.name || instanceInfo.host || 'PeerTube';
  imgEl.alt = `${instanceInfo.name || 'PeerTube'} ロゴ`;
  imgEl.src = cached || firstUrl;
}

export function updateSoundIcon(enabled) {
  const onEl = document.getElementById('sound-icon-on');
  const offEl = document.getElementById('sound-icon-off');
  if (onEl) onEl.classList.toggle('hidden', !enabled);
  if (offEl) offEl.classList.toggle('hidden', enabled);
}

/**
 * ログアウト時にDOM内に残っている認証済みデータ（カード・画像・履歴・検索結果等）を完全消去
 */
export function wipeAuthenticatedDom() {
  lastWallKey = '';
  const clearHtmlIds = [
    'card-wall-backdrop',
    'pack-pills',
    'col-pack-pills',
    'collection-sections',
    'achievements-list',
    'single-card-slot',
    'multi-card-grid',
    'detail-card-slot',
    'nomination-list',
    'history-list',
    'who-search-results'
  ];
  clearHtmlIds.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = '';
  });

  ['header-instance-logo', 'pack-instance-logo', 'overlay-pack-logo', 'single-watch-logo', 'detail-watch-logo'].forEach((id) => {
    const img = document.getElementById(id);
    if (img) {
      img.removeAttribute('src');
      img.dataset.candidates = '[]';
      img.dataset.origSrc = '';
    }
  });
}

/**
 * 前回ログインしたインスタンス一覧をログインフォーム内のローカル絞り込み跡地へ描画
 * ※ ホスト名・インスタンス名・ユーザー名のみ（パスワード・トークン・プレイ記録は一切含まない）
 */
export function renderGateRecentLogins(recentLogins) {
  const wrap = document.getElementById('gate-recent-wrap');
  const list = document.getElementById('gate-recent-list');
  if (!wrap || !list) return;

  if (!Array.isArray(recentLogins) || !recentLogins.length) {
    wrap.classList.add('hidden');
    list.innerHTML = '';
    return;
  }

  wrap.classList.remove('hidden');
  list.innerHTML = recentLogins
    .map((item) => {
      const displayName = `${item.name || item.host}ガチャ`;
      const userSub = item.username ? `@${item.username}・${item.host}` : item.host;
      return `
        <button type="button" data-recent-host="${esc(item.host)}" data-recent-user="${esc(item.username || '')}" class="recent-login-btn">
          <div style="min-width:0;">
            <div class="recent-login-title truncate">${esc(displayName)}</div>
            <div class="recent-login-sub truncate">${esc(userSub)}</div>
          </div>
          <span class="recent-login-cta">選択 ›</span>
        </button>
      `;
    })
    .join('');
}

function formatSavedTime(iso) {
  if (!iso) return '未保存';
  try {
    const d = new Date(iso);
    return d.toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '--:--';
  }
}

let lastWallKey = '';

/**
 * 斜め3段スクロール・ぼかしカードウォール
 */
export function renderCardWall(state) {
  const container = document.getElementById('card-wall-backdrop');
  if (!container) return;

  const ctx = getModeContext(state);
  const key = `${state.host}::${state.mode}::${ctx.list.length}`;
  if (key === lastWallKey && container.children.length > 0) return;
  lastWallKey = key;

  const pool = ctx.list;
  if (!pool.length) {
    container.innerHTML = '';
    return;
  }

  const dirs = ['dir-left', 'dir-right', 'dir-left'];
  const tilesPerRow = 14;
  const rowsHtml = dirs
    .map((dir, rowIdx) => {
      const tiles = [];
      for (let i = 0; i < tilesPerRow; i++) {
        const item = pool[(rowIdx * 7 + i * 3) % pool.length];
        const imgAttrs = ctx.isVideo
          ? mediaImgAttrs(state, {
              url: item.thumbnailUrl,
              candidates: item.thumbnailCandidates,
              kind: 'video',
              title: item.title,
              tag: item.rarity,
              videoId: item.id
            })
          : mediaImgAttrs(state, {
              url: item.avatarUrl,
              candidates: item.avatarCandidates,
              kind: 'person',
              title: item.name
            });
        tiles.push(`
          <div class="wall-tile wt-${item.rarity}">
            <div class="wall-tile-inner">
              <img ${imgAttrs} alt="" class="wall-tile-img" />
            </div>
          </div>
        `);
      }
      const joined = tiles.join('');
      return `<div class="card-wall-row ${dir}">${joined}${joined}</div>`;
    })
    .join('');

  container.innerHTML = rowsHtml;
}

/**
 * フルサイズTCGカード（単発開封＆カード詳細モーダル）
 */
export function renderTcgCard(
  state,
  type,
  item,
  { isNew = false, showCount = false, isFav = false, flipAnim = false, tilt = false, clickable = true, lazy = false } = {}
) {
  const isVideo = type === 'video';
  const inst = state.instanceInfo || { host: state.host, name: state.host || 'PeerTube', logoUrl: '', logoCandidates: [] };
  const brandTitle = `${inst.name}ガチャ`;
  const logoSrc = inst.logoUrl || makeInstanceLogoSvg(inst.name);
  const meta = RARITY_META[item.rarity] || RARITY_META.N;
  const isHigh = HIGH_RARITIES.includes(item.rarity);
  const listTotal = isVideo ? state.videos.length : state.persons.length;
  const padDigits = Math.max(5, String(listTotal).length);
  const noStr = String(item.no || 0).padStart(padDigits, '0');
  const totalStr = String(listTotal);

  const ownedCnt = isVideo ? state.save.ownedVideos[item.id] || 0 : state.save.ownedPersons[item.id] || 0;

  let topRightBadge = '';
  if (isNew) {
    topRightBadge = '<span class="tcg-new-badge">NEW</span>';
  } else if (showCount && ownedCnt > 0) {
    topRightBadge = `<span class="tcg-dup-badge tabular">${isFav ? '<span style="color:#fb7185;">♥</span> ' : ''}×${ownedCnt}</span>`;
  }

  let title = '';
  let catLabel = '';
  let handle = '';
  let desc = '';
  let metric = { numStr: '0', unit: '' };
  let metricLabelHtml = '';
  let artImgAttrs = '';
  let privHtml = '';

  if (isVideo) {
    const dynamicPack = (state.videoPacks || []).find((p) => p.id === item.pack);
    const stdPack = VIDEO_PACKS.find((p) => p.id === item.pack);
    title = item.title;
    catLabel = dynamicPack?.name || stdPack?.name || item.categoryLabel || 'その他';
    handle = item.channelHandle || item.channelName || 'video';
    desc = item.description || `${item.channelName} による投稿動画。`;
    metric = formatHeroMetric(item.views, true);
    metricLabelHtml = '動画<br />再生回数';
    artImgAttrs = mediaImgAttrs(state, {
      url: item.thumbnailUrl,
      candidates: item.thumbnailCandidates,
      kind: 'video',
      title: item.title,
      tag: item.rarity,
      videoId: item.id
    });
    privHtml = privacyBadgeHtml(item.privacy, false);
  } else {
    const catDef = PERSON_PACKS.find((p) => p.id === item.pack) || PERSON_PACKS[0];
    title = item.name;
    catLabel = catDef.name;
    handle = item.handle || 'channel';
    desc = item.description || `${catDef.name}の動画を投稿しているチャンネル。`;
    metric = formatHeroMetric(item.followers, false);
    metricLabelHtml = 'チャンネル<br />フォロワー数';
    artImgAttrs = mediaImgAttrs(state, {
      url: item.avatarUrl,
      candidates: item.avatarCandidates,
      kind: 'person',
      title: item.name
    });
  }

  const footerLogoAttrs = mediaImgAttrs(state, {
    url: logoSrc,
    candidates: inst.logoCandidates,
    kind: 'logo',
    title: inst.name
  });

  const classes = [
    'tcg-card',
    isVideo ? 'tcg-card-video' : 'tcg-card-person',
    tilt ? 'holo-tilt-card' : '',
    clickable ? '' : 'tcg-card-static',
    `rarity-${item.rarity}`,
    isHigh ? 'card-shine' : ''
  ]
    .filter(Boolean)
    .join(' ');

  const detailAttrs = clickable ? `data-detail-type="${type}" data-detail-id="${esc(item.id)}"` : '';

  const cardHtml = `
    <div ${detailAttrs} class="${classes}">
      <div class="tcg-inner">
        <div class="tcg-head">
          <div class="tcg-title ${isVideo ? 'tcg-title-video line-clamp-2' : 'line-clamp-1'}">${esc(title)}</div>
          <span class="tcg-rarity-badge ${meta.badgeClass}">${item.rarity}</span>
        </div>

        <div class="tcg-art-wrap ${isVideo ? 'tcg-art-video' : 'tcg-art-person'}">
          <img ${artImgAttrs} alt="${esc(title)}" ${lazy ? 'loading="lazy"' : ''} class="tcg-art-img" />
          ${privHtml ? `<div class="tcg-privacy-tl">${privHtml}</div>` : ''}
          ${topRightBadge}
          ${isVideo ? `<span class="tcg-duration tabular">${formatDuration(item.duration)}</span>` : ''}
        </div>

        <div class="tcg-meta-bar">
          <span class="tcg-meta-cat">${esc(catLabel)}</span>
          <span class="tcg-meta-handle truncate">@${esc(handle)}</span>
        </div>

        <p class="tcg-desc line-clamp-2">${esc(desc)}</p>

        <div class="tcg-divider" style="background:${meta.dividerColor};"></div>

        <div class="tcg-metric-row">
          <div class="tcg-metric-label">${metricLabelHtml}</div>
          <div class="tcg-metric-val tabular">
            <span class="tcg-metric-num">${metric.numStr}</span>
            <span class="tcg-metric-unit">${metric.unit}</span>
          </div>
        </div>
      </div>

      <div class="tcg-footer-bar">
        <span class="tcg-footer-brand">
          <img ${footerLogoAttrs} alt="" class="tcg-footer-logo" />
          <span class="truncate">${esc(brandTitle)}</span>
        </span>
        <span class="tabular" style="flex-shrink:0;">${item.rarity} • No.${noStr} / ${totalStr}</span>
      </div>
    </div>
  `;

  return flipAnim ? `<div class="card-flip-wrap anim-flip">${cardHtml}</div>` : cardHtml;
}

/**
 * ミニTCGカード（図鑑6列＆10連5×2グリッド — スクリーンショット 18.34.43 & 18.40.11 準拠）
 */
export function renderMiniTcgCard(state, type, item, { isNew = false, isFav = false, lazy = false } = {}) {
  const isVideo = type === 'video';
  const inst = state.instanceInfo || { host: state.host, name: state.host || 'PeerTube', logoUrl: '', logoCandidates: [] };
  const logoSrc = inst.logoUrl || makeInstanceLogoSvg(inst.name);
  const meta = RARITY_META[item.rarity] || RARITY_META.N;
  const isHigh = ['SSR', 'UR', 'LR'].includes(item.rarity);
  const listTotal = isVideo ? state.videos.length : state.persons.length;
  const padDigits = Math.max(5, String(listTotal).length);
  const noStr = String(item.no || 0).padStart(padDigits, '0');

  const title = isVideo ? item.title : item.name;
  const metric = formatHeroMetric(isVideo ? item.views : item.followers, isVideo);

  const artImgAttrs = isVideo
    ? mediaImgAttrs(state, {
        url: item.thumbnailUrl,
        candidates: item.thumbnailCandidates,
        kind: 'video',
        title: item.title,
        tag: item.rarity,
        videoId: item.id
      })
    : mediaImgAttrs(state, {
        url: item.avatarUrl,
        candidates: item.avatarCandidates,
        kind: 'person',
        title: item.name
      });

  const footerLogoAttrs = mediaImgAttrs(state, {
    url: logoSrc,
    candidates: inst.logoCandidates,
    kind: 'logo',
    title: inst.name
  });

  return `
    <div data-detail-type="${type}" data-detail-id="${esc(item.id)}" class="mini-tcg rarity-${item.rarity} ${isHigh ? 'card-shine' : ''}" style="height:100%;">
      <div class="mini-tcg-inner">
        <div class="mini-tcg-title truncate">${esc(title)}</div>
        <div class="mini-tcg-art ${isVideo ? 'mini-tcg-art-video' : 'mini-tcg-art-person'}">
          <img ${artImgAttrs} alt="${esc(title)}" ${lazy ? 'loading="lazy"' : ''} class="tcg-art-img" />
          ${isNew ? '<span class="mini-tcg-new">NEW</span>' : ''}
          ${isFav ? '<span class="mini-tcg-fav" aria-label="お気に入り">♥</span>' : ''}
        </div>
        <div class="mini-tcg-stat-row">
          <span class="mini-tcg-badge ${meta.badgeClass}">${item.rarity}</span>
          <span class="mini-tcg-val tabular">${metric.numStr}${metric.unit}</span>
        </div>
      </div>
      <div class="mini-tcg-foot">
        <img ${footerLogoAttrs} alt="" class="mini-tcg-logo" />
        <span class="tabular">No.${noStr}</span>
      </div>
    </div>
  `;
}

/**
 * メインUI全体を再描画
 */
export function renderAllUI(state) {
  const ctx = getModeContext(state);
  const inst = state.instanceInfo || { host: state.host, name: state.host || 'PeerTube', logoCandidates: [] };
  const brandTitle = `${inst.name}ガチャ`;

  document.title = `${brandTitle}｜無料カードガチャ`;
  document.getElementById('header-brand-name').textContent = brandTitle;
  document.getElementById('pack-brand-title').textContent = brandTitle;
  document.getElementById('overlay-pack-brand').textContent = brandTitle;
  applyInstanceLogoToImg(document.getElementById('header-instance-logo'), inst, state);
  applyInstanceLogoToImg(document.getElementById('pack-instance-logo'), inst, state);
  applyInstanceLogoToImg(document.getElementById('overlay-pack-logo'), inst, state);
  applyInstanceLogoToImg(document.getElementById('single-watch-logo'), inst, state);
  applyInstanceLogoToImg(document.getElementById('detail-watch-logo'), inst, state);

  const userLabel = state.authUser ? `@${state.authUser}` : state.host;
  document.getElementById('header-instance-label').textContent = userLabel;
  document.getElementById('modal-current-conn').textContent = `${inst.name} (${state.host}) ／ ${userLabel}`;
  document.getElementById('header-points').textContent = state.save.points.toLocaleString('ja-JP');
  const affordable = state.save.points >= 40;
  document.getElementById('header-pt-dot').classList.toggle('hidden', !affordable);
  document.getElementById('btn-header-pt').classList.toggle('is-affordable', affordable);

  // Sync mode chips & swipe dots
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    const active = btn.dataset.mode === state.mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.getElementById('swipe-dot-video').classList.toggle('is-active', ctx.isVideo);
  document.getElementById('swipe-dot-person').classList.toggle('is-active', !ctx.isVideo);

  // Lead copy & search button label
  document.getElementById('gacha-lead-copy').innerHTML = ctx.isVideo
    ? `パックを開けると <strong>${esc(inst.name)}</strong> の実在動画がカードで出てくる。再生数が多いほどレア。何回引いても無料。`
    : `パックを開けると <strong>${esc(inst.name)}</strong> のチャンネルがカードで出てくる。人気チャンネルほどレア。何回引いても無料。`;
  document.getElementById('footer-btn-search').textContent = ctx.isVideo ? 'この動画いる？ 検索' : 'この人いる？ 検索';

  renderPackPills(state);
  renderCardWall(state);

  // Selected pack & inline progress pill
  const pDef = ctx.packDefs.find((p) => p.id === ctx.selectedPackId) || ctx.packDefs[0];
  const rawPool = getPackPool(state, pDef.id);
  const pool = rawPool.length ? rawPool : ctx.list;
  const ownedCnt = pool.filter((x) => (ctx.ownedMap[x.id] || 0) > 0).length;
  const pct = pool.length ? Math.round((ownedCnt / pool.length) * 100) : 0;

  const modePrefix = ctx.isVideo ? '動画ガチャ' : '人物ガチャ';
  document.getElementById('pack-subtag').textContent = `${modePrefix}・${pDef.name}`;

  document.getElementById('pack-progress-name').textContent = `${pDef.name}パック`;
  document.getElementById('pack-progress-count').textContent = `${ownedCnt} / ${pool.length}${ctx.unit}`;
  document.getElementById('pack-progress-bar').style.width = `${pct}%`;
  document.getElementById('pack-progress-track').setAttribute('aria-valuenow', String(pct));

  // Floating bottom dock 10-Pull button
  const btn10Label = document.getElementById('btn-pull-10-label');
  const btn10Sub = document.getElementById('btn-pull-10-sub');
  if (state.save.unlockedMulti) {
    btn10Label.textContent = '10連';
    btn10Sub.classList.add('hidden');
  } else {
    btn10Label.textContent = '🔒10連';
    btn10Sub.textContent = `${MULTI_UNLOCK_COST}pt`;
    btn10Sub.classList.remove('hidden');
  }

  // Save status
  const savedTime = formatSavedTime(state.save.lastSavedAt);
  document.getElementById('footer-save-status').textContent = `記録はこの端末のブラウザに自動保存済（${savedTime}）`;

  renderCollection(state);
  renderAchievements(state);
}

export function renderPackPills(state) {
  const ctx = getModeContext(state);
  const container = document.getElementById('pack-pills');

  container.innerHTML = ctx.packDefs
    .map((p) => {
      const isUnlocked = p.id === 'all' || ctx.unlockedPacks.includes(p.id);
      const active = ctx.selectedPackId === p.id;
      const pool = getPackPool(state, p.id);
      const isEmpty = p.id !== 'all' && pool.length === 0;
      const rem = pool.filter((x) => !(ctx.ownedMap[x.id] > 0)).length;

      if (isEmpty) {
        return `
          <button type="button" disabled class="pack-pill is-empty" title="対象データなし">
            <span class="pack-pill-name">${esc(p.name)}</span>
            <span class="pack-pill-sub">対象なし</span>
          </button>
        `;
      }

      if (!isUnlocked) {
        return `
          <button type="button" data-pack-unlock="${esc(p.id)}" class="pack-pill is-locked">
            <span class="pack-pill-name">${esc(p.name)}</span>
            <span class="pack-pill-lock">🔒${PACK_UNLOCK_COST}pt</span>
          </button>
        `;
      }

      const subText = `あと${rem}${ctx.unit}`;
      return `
        <button type="button" data-pack-select="${esc(p.id)}" class="pack-pill ${active ? 'is-active' : ''}">
          <span class="pack-pill-name">${esc(p.name)}</span>
          <span class="pack-pill-sub">${esc(subText)}</span>
        </button>
      `;
    })
    .join('');

  syncAllGenreScrollFades();
}

export function updateScrollFadeMask(el) {
  if (!el) return;
  const maxScroll = el.scrollWidth - el.clientWidth;
  if (maxScroll <= 2) {
    el.dataset.scrollFade = 'none';
    return;
  }
  const hasLeft = el.scrollLeft > 2;
  const hasRight = el.scrollLeft < maxScroll - 2;
  if (hasLeft && hasRight) el.dataset.scrollFade = 'both';
  else if (hasLeft) el.dataset.scrollFade = 'left';
  else if (hasRight) el.dataset.scrollFade = 'right';
  else el.dataset.scrollFade = 'none';
}

export function syncAllGenreScrollFades() {
  const run = () => {
    ['pack-pills', 'col-pack-pills'].forEach((id) => {
      updateScrollFadeMask(document.getElementById(id));
    });
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(run);
  } else {
    run();
  }
}

function renderFlipGridCard(state, res, idx, instantReveal) {
  const inst = state.instanceInfo || { name: state.host, logoUrl: '', logoCandidates: [] };
  const logoSrc = inst.logoUrl || makeInstanceLogoSvg(inst.name);
  const item = res.item;
  const backRarityClass = ['SR', 'SSR', 'UR', 'LR'].includes(item.rarity) ? `rarity-${item.rarity}` : 'rarity-N';

  const frontHtml = renderMiniTcgCard(state, res.type, item, {
    isNew: res.isNew,
    isFav: false,
    lazy: false
  });

  return `
    <div class="flip-slot ${instantReveal ? 'is-revealed' : ''}" data-flip-idx="${idx}" data-flip-rarity="${item.rarity}">
      <div class="flip-slot-inner">
        <div class="flip-face-front">${frontHtml}</div>
        <div class="flip-face-back ${backRarityClass}">
          <div class="flip-back-inner">
            <img ${mediaImgAttrs(state, { url: logoSrc, candidates: inst.logoCandidates, kind: 'logo', title: inst.name })} alt="" class="flip-back-logo" />
            <span class="flip-back-hint">TAP TO OPEN</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

let activePtCleanup = null;

export function cancelPointsAbsorption() {
  if (typeof activePtCleanup === 'function') {
    const fn = activePtCleanup;
    activePtCleanup = null;
    fn();
  }
}

export function updateOverlayTopBar(state, overridePoints = null) {
  const ctx = getModeContext(state);
  const ownedTotal = ctx.list.filter((x) => (ctx.ownedMap[x.id] || 0) > 0).length;
  const ptVal = overridePoints != null ? overridePoints : state.save.points;
  document.getElementById('overlay-top-col').textContent = ownedTotal.toLocaleString('ja-JP');
  document.getElementById('overlay-top-pt').textContent = ptVal.toLocaleString('ja-JP');
}

/**
 * 獲得ポイントを「図鑑 (数字)」の左へ表示し、総ptピルへ吸い込むスキップ可能演出
 */
function playPointsAbsorption({ totalPts, startPoints, endPoints }) {
  cancelPointsAbsorption();

  const overlay = document.getElementById('gacha-overlay');
  const gainEl = document.getElementById('overlay-pt-gain');
  const ptPillEl = document.getElementById('overlay-pt-pill');
  const ptNumEl = document.getElementById('overlay-top-pt');
  if (!gainEl || !ptPillEl || !ptNumEl) return;

  const finalPts = Math.max(0, Number(endPoints) || 0);
  const gained = Math.max(0, Number(totalPts) || 0);
  if (gained <= 0) {
    gainEl.classList.add('hidden');
    ptNumEl.textContent = finalPts.toLocaleString('ja-JP');
    return;
  }

  const initialPts = Math.max(0, Number(startPoints) || 0);
  let finished = false;
  let holdTimer = null;
  let pulseTimer = null;
  let countRaf = null;
  let flightAnim = null;

  const finishImmediately = () => {
    if (finished) return;
    finished = true;
    clearTimeout(holdTimer);
    clearTimeout(pulseTimer);
    if (countRaf) cancelAnimationFrame(countRaf);
    if (flightAnim) {
      try {
        flightAnim.cancel();
      } catch {
        // Ignore
      }
    }
    if (overlay) overlay.removeEventListener('click', onSkipClick, true);
    gainEl.classList.add('hidden');
    gainEl.classList.remove('is-entering');
    gainEl.style.transform = '';
    gainEl.style.opacity = '';
    ptPillEl.classList.remove('is-absorbing');
    ptNumEl.textContent = finalPts.toLocaleString('ja-JP');
    if (activePtCleanup === finishImmediately) activePtCleanup = null;
  };

  const onSkipClick = (e) => {
    if (e.target.closest('#btn-multi-skip-flip') || e.target.closest('.flip-face-back')) return;
    finishImmediately();
  };

  activePtCleanup = finishImmediately;

  ptNumEl.textContent = initialPts.toLocaleString('ja-JP');
  gainEl.textContent = `+${gained.toLocaleString('ja-JP')}pt`;
  gainEl.style.transform = '';
  gainEl.style.opacity = '';
  gainEl.classList.remove('hidden', 'is-entering');
  void gainEl.offsetWidth;
  gainEl.classList.add('is-entering');

  if (overlay) overlay.addEventListener('click', onSkipClick, true);

  holdTimer = setTimeout(() => {
    if (finished) return;

    const gainRect = gainEl.getBoundingClientRect();
    const ptRect = ptPillEl.getBoundingClientRect();
    const dx = ptRect.left + ptRect.width / 2 - (gainRect.left + gainRect.width / 2);
    const dy = ptRect.top + ptRect.height / 2 - (gainRect.top + gainRect.height / 2);

    const onAbsorbImpact = () => {
      if (finished) return;
      gainEl.classList.add('hidden');
      gainEl.classList.remove('is-entering');
      sfx.playPointAbsorb();
      ptPillEl.classList.add('is-absorbing');

      const countStart = performance.now();
      const countDur = 240;
      const stepCount = (now) => {
        if (finished) return;
        const p = Math.min(1, (now - countStart) / countDur);
        const eased = 1 - Math.pow(1 - p, 3);
        const curVal = Math.round(initialPts + (finalPts - initialPts) * eased);
        ptNumEl.textContent = curVal.toLocaleString('ja-JP');
        if (p < 1) {
          countRaf = requestAnimationFrame(stepCount);
        } else {
          ptNumEl.textContent = finalPts.toLocaleString('ja-JP');
        }
      };
      countRaf = requestAnimationFrame(stepCount);

      pulseTimer = setTimeout(() => {
        finishImmediately();
      }, 280);
    };

    if (typeof gainEl.animate === 'function') {
      flightAnim = gainEl.animate(
        [
          { transform: 'translate(0px, 0px) scale(1)', opacity: 1, offset: 0 },
          { transform: `translate(${(dx * 0.45).toFixed(1)}px, ${(dy - 10).toFixed(1)}px) scale(0.92)`, opacity: 0.96, offset: 0.45 },
          { transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(0.32)`, opacity: 0, offset: 1 }
        ],
        {
          duration: 420,
          easing: 'cubic-bezier(0.55, 0.05, 0.78, 0.25)',
          fill: 'forwards'
        }
      );
      flightAnim.onfinish = onAbsorbImpact;
    } else {
      onAbsorbImpact();
    }
  }, 460);
}

export function updateSingleRevealFavButton(state) {
  const res = state.lastReveal && state.lastReveal.results.length === 1 ? state.lastReveal.results[0] : null;
  if (!res) return;
  const favMap = res.type === 'video' ? state.save.favVideos : state.save.favPersons;
  const isFav = Boolean(favMap[res.item.id]);
  const btn = document.getElementById('btn-single-fav');
  btn.classList.toggle('is-fav', isFav);
  document.getElementById('single-heart-outline').classList.toggle('hidden', isFav);
  document.getElementById('single-heart-filled').classList.toggle('hidden', !isFav);
}

/**
 * Discord 共有用のリッチMarkdownテキスト生成（装備中の称号があれば先頭に付与）
 */
export function buildDiscordShareText(state, { type, item, results, totalMetric, newCount }) {
  const inst = state.instanceInfo || { name: state.host || 'PeerTube' };
  const brand = `${inst.name}ガチャ`;
  const titleObj = state.save.activeTitle ? ACHIEVEMENTS.find((a) => a.id === state.save.activeTitle) : null;
  const titlePrefix = titleObj ? `【${titleObj.title}】 ` : '';

  if (results && results.length > 1) {
    const isVideo = results[0].type === 'video';
    const sumFmt = formatHeroMetric(totalMetric || 0, isVideo);
    const highList = results
      .filter((r) => ['SR', 'SSR', 'UR', 'LR'].includes(r.item.rarity))
      .slice(0, 5)
      .map((r) => `・[${r.item.rarity}] ${r.type === 'video' ? r.item.title : r.item.name}`)
      .join('\n');
    const lines = [
      `${titlePrefix}**${brand} 10連結果**`,
      `${isVideo ? '合計再生数' : '合計フォロワー'}: **${sumFmt.numStr}${sumFmt.unit}**（NEW ${newCount || 0}枚）`
    ];
    if (highList) lines.push(highList);
    return lines.join('\n');
  }

  if (item) {
    const isVideo = type === 'video';
    const metric = formatHeroMetric(isVideo ? item.views : item.followers, isVideo);
    const name = isVideo ? item.title : item.name;
    const sub = isVideo ? `投稿: ${item.channelName}` : `@${item.handle}`;
    return [
      `${titlePrefix}**${brand}** で **[${item.rarity}] ${name}** を引き当てた！`,
      `${sub} ／ ${isVideo ? '再生回数' : 'フォロワー'}: **${metric.numStr}${metric.unit}**`,
      item.url || ''
    ]
      .filter(Boolean)
      .join('\n');
  }

  return `${titlePrefix}${brand} をプレイ中！`;
}

/**
 * 3フェーズ開封シアター演出
 * - 開封前 (phase-pre): 黒背景 + 白パック + レア度色の縁取りブラー（クリックで即スキップ可能）
 * - 開封中 (phase-opening): 昇格時は効果音とともに後ろのブラー色が変化 → 縁取りブラー拡大＆白ブラー開始
 * - 開封後 (phase-revealed): 白背景 + 上部中央からレア度色のブラー + +pt吸収演出 + SSR以上は花吹雪
 */
export async function playGachaTheater(
  state,
  { results, totalPts = 0, pointsBeforeGain = null, bestRarity, animMode, triggerPromo, totalMetric, isNewBest }
) {
  const overlay = document.getElementById('gacha-overlay');
  const topBar = document.getElementById('overlay-top-bar');
  const topBlur = document.getElementById('top-rarity-blur');
  const whiteBloom = document.getElementById('center-white-bloom');
  const edgeGlow = document.getElementById('pack-edge-glow');
  const edgeGlowNext = document.getElementById('pack-edge-glow-next');
  const packStage = document.getElementById('overlay-pack-stage');
  const singleStage = document.getElementById('overlay-single-stage');
  const multiStage = document.getElementById('overlay-multi-stage');
  const packBox = document.getElementById('overlay-pack-box');
  const packTop = document.getElementById('overlay-pack-top');
  const tearLine = document.getElementById('overlay-tear-line');
  const statusText = document.getElementById('overlay-status-text');
  const skipFlipBtn = document.getElementById('btn-multi-skip-flip');
  const btnAgain1 = document.getElementById('btn-overlay-again-1');
  const btnAgain10 = document.getElementById('btn-overlay-again-10');

  cancelPointsAbsorption();

  const setAgainLocked = (btn, locked) => {
    if (!btn) return;
    btn.disabled = locked;
    btn.classList.toggle('is-cooldown', locked);
  };

  setAgainLocked(btnAgain1, true);
  setAgainLocked(btnAgain10, true);

  const particles = getParticles();
  if (particles) {
    particles.clear();
    particles.start();
  }

  // Reset all overlay classes cleanly
  overlay.className = 'gacha-overlay phase-pre';
  topBar.classList.add('hidden');
  topBlur.className = 'top-rarity-blur';
  whiteBloom.className = 'center-white-bloom';
  edgeGlow.className = 'pack-edge-glow edge-glow-N';
  edgeGlowNext.className = 'pack-edge-glow pack-edge-glow-next';
  singleStage.classList.add('hidden');
  multiStage.classList.add('hidden');
  packBox.classList.remove('anim-shake');
  packTop.classList.remove('anim-top-fly');
  tearLine.classList.remove('anim-tear');
  tearLine.style.width = '0%';

  const isSrPlus = HIGH_RARITIES.includes(bestRarity);
  // 演出設定: all (全部見る) / sr_plus (SR以上だけ) / skip (とばす)
  const shouldPlayTheater = animMode === 'all' || (animMode === 'sr_plus' && isSrPlus);
  const fakeRarity = triggerPromo ? (Math.random() < 0.5 ? 'R' : 'SR') : bestRarity;

  if (shouldPlayTheater) {
    let packSkipped = false;
    let cancelPackWait = null;
    let skipArmTimer = null;
    let skipListenerAttached = false;

    const onSkipPackClick = (e) => {
      if (e.target.closest('#btn-overlay-close-top') || e.target.closest('.reveal-bottom-dock')) return;
      packSkipped = true;
      if (cancelPackWait) cancelPackWait();
    };

    const waitPack = (ms) =>
      new Promise((resolve) => {
        if (packSkipped || overlay.classList.contains('hidden')) {
          resolve();
          return;
        }
        const timer = setTimeout(() => {
          cancelPackWait = null;
          resolve();
        }, ms);
        cancelPackWait = () => {
          clearTimeout(timer);
          cancelPackWait = null;
          resolve();
        };
      });

    overlay.classList.add('is-pack-skippable');
    // 「もう1回」「もう10連」のクリックイベント伝播で即スキップされないよう次ティックで登録
    skipArmTimer = setTimeout(() => {
      skipArmTimer = null;
      if (!overlay.classList.contains('hidden') && !packStage.classList.contains('hidden')) {
        overlay.addEventListener('click', onSkipPackClick);
        skipListenerAttached = true;
      }
    }, 0);

    try {
      // Phase 1 (開封前): 黒背景に白いパック＋レア度色の縁取りブラー
      packStage.classList.remove('hidden');
      statusText.textContent = 'クリックでスキップ';
      edgeGlow.className = `pack-edge-glow edge-glow-${fakeRarity}`;
      packBox.style.setProperty('--pack-glow-color', RARITY_META[fakeRarity].glowRgba);

      void packBox.offsetWidth;
      await waitPack(220);

      if (!packSkipped && !overlay.classList.contains('hidden')) {
        // Phase 2 (開封中): 振動 → カット → (昇格時は後ろのブラー色が効果音とともに変化) → 拡大＆白ブラー
        overlay.classList.remove('phase-pre');
        overlay.classList.add('phase-opening');

        sfx.playCharge();
        if (particles) particles.emitChargeMotes(fakeRarity, 22);
        packBox.classList.add('anim-shake');
        await waitPack(460);
      }

      if (!packSkipped && !overlay.classList.contains('hidden')) {
        sfx.playTear();
        tearLine.classList.add('anim-tear');
        await waitPack(180);
      }

      if (!packSkipped && !overlay.classList.contains('hidden')) {
        packTop.classList.add('anim-top-fly');
        if (particles) particles.emitBurst(fakeRarity, 0.55);
        await waitPack(220);
      }

      if (triggerPromo && !packSkipped && !overlay.classList.contains('hidden')) {
        // 雷や文字は出さず、効果音とともに後ろのブラーの色が上位レア度カラーへ変化
        await waitPack(160);
        if (!packSkipped && !overlay.classList.contains('hidden')) {
          sfx.playPromotion();
          edgeGlowNext.className = `pack-edge-glow pack-edge-glow-next edge-glow-${bestRarity} is-active is-promoting`;
          packBox.style.setProperty('--pack-glow-color', RARITY_META[bestRarity].glowRgba);
          if (particles) particles.emitBurst(bestRarity, 0.9);
          await waitPack(560);
        }
      }

      if (!packSkipped && !overlay.classList.contains('hidden')) {
        // 縁取りブラーの範囲を大きくすると同時に、中心から白のブラーをスタート
        if (triggerPromo) {
          edgeGlow.className = `pack-edge-glow edge-glow-${bestRarity}`;
          edgeGlowNext.className = `pack-edge-glow pack-edge-glow-next edge-glow-${bestRarity} is-active`;
          void edgeGlowNext.offsetWidth;
        }
        edgeGlow.classList.add('is-expanding');
        edgeGlowNext.classList.add('is-expanding');
        whiteBloom.classList.add('is-blooming');
        await waitPack(520);
      }
    } finally {
      if (skipArmTimer) clearTimeout(skipArmTimer);
      if (skipListenerAttached) overlay.removeEventListener('click', onSkipPackClick);
      overlay.classList.remove('is-pack-skippable');
    }

    if (overlay.classList.contains('hidden')) {
      setAgainLocked(btnAgain1, false);
      setAgainLocked(btnAgain10, false);
      return;
    }

    // Phase 3 (開封後): 白背景に切り替え + 上部中央からレア度色のブラー
    packStage.classList.add('hidden');
    overlay.classList.remove('phase-pre', 'phase-opening');
    overlay.classList.add('phase-revealed');
    topBlur.className = `top-rarity-blur top-blur-${bestRarity}`;
    if (packSkipped) {
      whiteBloom.className = 'center-white-bloom';
      if (particles) particles.clear();
    } else {
      whiteBloom.classList.add('is-fading');
    }
  } else {
    packStage.classList.add('hidden');
    overlay.classList.remove('phase-pre');
    overlay.classList.add('phase-revealed');
    topBlur.className = `top-rarity-blur top-blur-${bestRarity}`;
  }

  const startPts = pointsBeforeGain != null ? pointsBeforeGain : Math.max(0, state.save.points - totalPts);
  updateOverlayTopBar(state, totalPts > 0 ? startPts : state.save.points);
  topBar.classList.remove('hidden');

  if (totalPts > 0) {
    playPointsAbsorption({ totalPts, startPoints: startPts, endPoints: state.save.points });
  }

  const waitEffectOrCooldown = async (minMs = 540, maxMs = 800) => {
    const start = Date.now();
    while (Date.now() - start < maxMs) {
      if (overlay.classList.contains('hidden')) break;
      const elapsed = Date.now() - start;
      if (elapsed >= minMs && (!particles || particles.particles.length === 0)) {
        break;
      }
      await sleep(35);
    }
  };

  setAgainLocked(btnAgain1, true);
  setAgainLocked(btnAgain10, true);

  if (results.length === 1) {
    const res = results[0];
    sfx.playReveal(bestRarity);
    const hasHighEffect = HIGH_RARITIES.includes(bestRarity);
    if (particles) {
      particles.clear();
      if (CONFETTI_RARITIES.includes(bestRarity)) {
        particles.startPetalShower(bestRarity);
      } else if (bestRarity === 'SR') {
        particles.emitBurst(bestRarity, 0.55);
      }
    }

    document.getElementById('single-card-slot').innerHTML = renderTcgCard(state, res.type, res.item, {
      isNew: res.isNew,
      showCount: !res.isNew,
      flipAnim: true,
      tilt: true,
      clickable: false,
      lazy: false
    });

    const watchBtn = document.getElementById('btn-single-watch');
    watchBtn.href = res.item.url || '#';
    document.getElementById('single-watch-label').textContent = res.type === 'video' ? '動画を見る' : 'チャンネルを見る';
    updateSingleRevealFavButton(state);
    singleStage.classList.remove('hidden');

    // R以下（N / R）はNEW演出があっても即座に「もう1回」を押せる
    // SR以上の演出がある場合は演出終了または0.8秒経過するまで「もう1回」を押せない
    if (hasHighEffect) {
      await waitEffectOrCooldown(540, 800);
    }
    setAgainLocked(btnAgain1, false);
  } else {
    const instant = !shouldPlayTheater;
    const isVideo = results[0]?.type === 'video';
    const sumFmt = formatHeroMetric(totalMetric || 0, isVideo);
    const newCount = results.filter((r) => r.isNew).length;

    document.getElementById('multi-sum-label').textContent = isVideo ? '合計再生数' : '合計フォロワー';
    document.getElementById('multi-sum-value').textContent = `${sumFmt.numStr}${sumFmt.unit}`;
    document.getElementById('multi-best-badge').classList.toggle('hidden', !isNewBest);
    document.getElementById('multi-new-count').textContent = `${newCount} 枚`;

    const grid = document.getElementById('multi-card-grid');
    grid.innerHTML = results.map((res, idx) => renderFlipGridCard(state, res, idx, instant)).join('');
    multiStage.classList.remove('hidden');

    if (instant) {
      skipFlipBtn.classList.add('hidden');
      sfx.playReveal(bestRarity);
      if (particles) {
        particles.clear();
        if (CONFETTI_RARITIES.includes(bestRarity)) {
          particles.startPetalShower(bestRarity);
          await waitEffectOrCooldown(500, 800);
        }
      }
      setAgainLocked(btnAgain10, false);
      return;
    }

    let skipRequested = false;
    skipFlipBtn.classList.remove('hidden');
    const onSkip = () => {
      skipRequested = true;
    };
    skipFlipBtn.addEventListener('click', onSkip, { once: true });

    const slots = Array.from(grid.querySelectorAll('.flip-slot'));
    const stepMs = 145;

    for (let i = 0; i < slots.length; i++) {
      if (overlay.classList.contains('hidden')) break;
      const slot = slots[i];
      if (skipRequested) {
        slots.forEach((s) => s.classList.add('is-revealed'));
        break;
      }
      if (!slot.classList.contains('is-revealed')) {
        slot.classList.add('is-revealed');
        const r = slot.dataset.flipRarity;
        const isBig = CONFETTI_RARITIES.includes(r);
        sfx.playCardFlip(isBig);
        if (isBig && particles) particles.emitBurst(r, 0.7);
        await sleep(isBig ? stepMs * 1.8 : stepMs);
      }
    }

    skipFlipBtn.removeEventListener('click', onSkip);
    skipFlipBtn.classList.add('hidden');

    if (!overlay.classList.contains('hidden')) {
      sfx.playReveal(bestRarity);
      if (particles && CONFETTI_RARITIES.includes(bestRarity)) {
        particles.startPetalShower(bestRarity);
        // 花吹雪が終わるまでもしくは0.8秒経つまで「もう10連」を押せない
        await waitEffectOrCooldown(500, 800);
      } else if (skipRequested) {
        // スキップ直後のカードフリップ完了待ち
        await waitEffectOrCooldown(460, 800);
      } else if (bestRarity === 'SR') {
        await waitEffectOrCooldown(Math.max(320, 480 - stepMs), 800);
      }
    }
    setAgainLocked(btnAgain10, false);
  }
}

/**
 * 図鑑タブ描画（スクリーンショット 18.34.43 準拠：レアリティ別セクション＋6列グリッド＋ページング）
 */
export function renderCollection(state) {
  const sectionsEl = document.getElementById('collection-sections');
  const emptyEl = document.getElementById('collection-empty');
  const ctx = getModeContext(state);

  // Search placeholder
  const searchInput = document.getElementById('col-search-input');
  if (searchInput) {
    searchInput.placeholder = ctx.isVideo ? '集めた動画を検索' : '集めたチャンネルを検索';
  }

  // Pack/Genre Pills row
  const packPillsEl = document.getElementById('col-pack-pills');
  packPillsEl.innerHTML = ctx.packDefs
    .map((p) => {
      const val = p.id === 'all' ? 'ALL' : p.id;
      const active = state.colPack === val;
      return `<button type="button" data-col-pack="${esc(val)}" class="col-genre-pill ${active ? 'is-active' : ''}">${esc(p.name)}</button>`;
    })
    .join('');
  syncAllGenreScrollFades();

  // Scope list for selected pack (for accurate section owned/total progress)
  const scopedList = state.colPack === 'ALL' ? ctx.list : ctx.list.filter((item) => item.pack === state.colPack);
  const scopedOwned = scopedList.filter((item) => (ctx.ownedMap[item.id] || 0) > 0).length;
  const scopedPct = scopedList.length ? Math.round((scopedOwned / scopedList.length) * 100) : 0;

  document.getElementById('col-prog-owned').textContent = scopedOwned.toLocaleString('ja-JP');
  document.getElementById('col-prog-total').textContent = `${scopedList.length.toLocaleString('ja-JP')} ${ctx.unit}`;
  document.getElementById('col-prog-bar').style.width = `${scopedPct}%`;
  document.getElementById('col-prog-pct').textContent = `${scopedPct}%`;

  // Precompute per-rarity totals inside current pack scope
  const rarityStats = {};
  for (const r of RARITY_ORDER) {
    const inR = scopedList.filter((x) => x.rarity === r);
    const ownedR = inR.filter((x) => (ctx.ownedMap[x.id] || 0) > 0).length;
    rarityStats[r] = { total: inR.length, owned: ownedR, missing: Math.max(0, inR.length - ownedR) };
  }

  // Filter items
  const q = state.colSearch.trim().toLowerCase();
  let filtered = scopedList.filter((item) => {
    const owned = (ctx.ownedMap[item.id] || 0) > 0;
    if (state.colOwn === 'owned' && !owned) return false;
    if (state.colFavOnly && !ctx.favMap[item.id]) return false;
    if (state.colRarity !== 'ALL' && item.rarity !== state.colRarity) return false;
    if (ctx.isVideo) {
      if (q && !item.title.toLowerCase().includes(q) && !item.channelName.toLowerCase().includes(q)) return false;
    } else {
      if (q && !item.name.toLowerCase().includes(q) && !item.handle.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  // Sort within rarity order first so pagination splits cleanly across rarity sections
  filtered.sort((a, b) => {
    const rDiff = RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity);
    if (rDiff !== 0) return rDiff;
    if (state.colSort === 'count') return (ctx.ownedMap[b.id] || 0) - (ctx.ownedMap[a.id] || 0);
    if (state.colSort === 'no') return a.no - b.no;
    return ctx.isVideo ? (b.views || 0) - (a.views || 0) : (b.score || 0) - (a.score || 0);
  });

  // Pagination
  const totalCount = filtered.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / COLLECTION_PAGE_SIZE));
  state.colPage = Math.min(Math.max(1, state.colPage || 1), totalPages);
  const startIdx = (state.colPage - 1) * COLLECTION_PAGE_SIZE;
  const pageItems = filtered.slice(startIdx, startIdx + COLLECTION_PAGE_SIZE);

  document.getElementById('btn-page-first').disabled = state.colPage <= 1;
  document.getElementById('btn-page-prev').disabled = state.colPage <= 1;
  document.getElementById('btn-page-next').disabled = state.colPage >= totalPages;
  document.getElementById('btn-page-last').disabled = state.colPage >= totalPages;
  document.getElementById('col-page-label').innerHTML = `<strong>${state.colPage}</strong> / ${totalPages}<br /><span style="font-size:9px;">ページ</span>`;
  document.getElementById('col-page-sub').textContent =
    totalCount > 0
      ? `${startIdx + 1}〜${startIdx + pageItems.length} 枚目 (全 ${totalCount.toLocaleString('ja-JP')} 枚)`
      : '0 枚';
  document.getElementById('col-pagination').classList.toggle('hidden', totalCount === 0);

  if (!pageItems.length) {
    sectionsEl.innerHTML = '';
    emptyEl.classList.remove('hidden');
    return;
  }
  emptyEl.classList.add('hidden');

  const padDigits = Math.max(5, String(ctx.list.length).length);

  // Render rarity-grouped sections
  const htmlParts = [];
  for (const r of RARITY_ORDER) {
    const group = pageItems.filter((x) => x.rarity === r);
    if (!group.length) continue;

    const st = rarityStats[r];
    const rMeta = RARITY_META[r];
    const rPct = st.total ? Math.round((st.owned / st.total) * 100) : 0;

    const cardsHtml = group
      .map((item) => {
        const cnt = ctx.ownedMap[item.id] || 0;
        if (cnt === 0) {
          return `
            <div class="mini-tcg-unowned">
              <span class="card-unowned-rarity">${item.rarity}</span>
              <div class="card-unowned-q">?</div>
              <div class="card-unowned-no tabular">No.${String(item.no).padStart(padDigits, '0')}</div>
            </div>
          `;
        }
        return renderMiniTcgCard(state, ctx.isVideo ? 'video' : 'person', item, {
          isNew: false,
          isFav: Boolean(ctx.favMap[item.id]),
          lazy: true
        });
      })
      .join('');

    htmlParts.push(`
      <section class="col-rarity-section">
        <div class="col-rarity-head">
          <div class="col-rarity-head-left">
            <span class="col-rarity-chip ${rMeta.badgeClass}">${r}</span>
            <span class="col-rarity-count tabular">${st.owned} / ${st.total}</span>
            <span class="col-rarity-bar">
              <span class="col-rarity-bar-fill" style="display:block;width:${rPct}%;background:${rMeta.barColor};"></span>
            </span>
          </div>
          <span class="col-rarity-missing tabular">未入手 ${st.missing}</span>
        </div>
        <div class="col-rarity-grid">${cardsHtml}</div>
      </section>
    `);
  }

  sectionsEl.innerHTML = htmlParts.join('');
}

/**
 * 実績タブ描画（スクリーンショット 18.34.58 準拠：カテゴリタブ＋3列カード＋「称号にする」）
 */
export function renderAchievements(state) {
  const listEl = document.getElementById('achievements-list');
  const tabsEl = document.getElementById('ach-cat-tabs');

  const doneCount = ACHIEVEMENTS.filter((a) => Boolean(state.save.achievements[a.id])).length;
  const totalCount = ACHIEVEMENTS.length;
  const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

  document.getElementById('ach-summary-done').textContent = String(doneCount);
  document.getElementById('ach-summary-total').textContent = String(totalCount);
  document.getElementById('ach-summary-bar').style.width = `${pct}%`;
  document.getElementById('ach-summary-pct').textContent = `${pct}%`;

  const activeTitleObj = state.save.activeTitle ? ACHIEVEMENTS.find((a) => a.id === state.save.activeTitle) : null;
  document.getElementById('ach-active-title').textContent = activeTitleObj ? `「${activeTitleObj.title}」` : 'なし';

  // Category Tabs
  tabsEl.innerHTML = ACHIEVEMENT_CATEGORIES.map((c) => {
    const items = c.id === 'all' ? ACHIEVEMENTS : ACHIEVEMENTS.filter((a) => a.cat === c.id);
    const cDone = items.filter((a) => Boolean(state.save.achievements[a.id])).length;
    const active = state.achCat === c.id;
    return `
      <button type="button" data-ach-cat="${esc(c.id)}" class="ach-cat-btn ${active ? 'is-active' : ''}">
        <span>${esc(c.label)}</span>
        <span class="cat-cnt tabular">${cDone}/${items.length}</span>
      </button>
    `;
  }).join('');

  const visible = state.achCat === 'all' ? ACHIEVEMENTS : ACHIEVEMENTS.filter((a) => a.cat === state.achCat);

  const checkSvg =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12" /></svg>';

  listEl.innerHTML = visible
    .map((a) => {
      const unlocked = Boolean(state.save.achievements[a.id]);
      const equipped = state.save.activeTitle === a.id;
      const cur = Math.min(a.max, a.prog(state.save, state.videos, state.persons));
      const p = Math.round((cur / a.max) * 100);

      const footHtml = unlocked
        ? `
          <div class="ach-item-foot is-done-foot">
            <button type="button" data-equip-title="${esc(a.id)}" class="ach-title-btn ${equipped ? 'is-equipped' : ''}">
              ${equipped ? '称号中 ✓' : '称号にする'}
            </button>
          </div>
        `
        : `
          <div class="ach-item-foot">
            <div class="ach-mini-track"><div class="ach-mini-fill" style="width:${p}%;"></div></div>
            <span class="ach-mini-num tabular">${cur.toLocaleString('ja-JP')} / ${a.max.toLocaleString('ja-JP')}</span>
          </div>
        `;

      return `
        <div class="ach-item-card ${unlocked ? 'is-done' : ''}">
          <span class="ach-circle" aria-hidden="true">${unlocked ? checkSvg : ''}</span>
          <div class="ach-item-body">
            <div class="ach-item-top">
              <div>
                <div class="ach-item-title">${esc(a.title)}</div>
                <div class="ach-item-desc">${esc(a.desc)}</div>
              </div>
              <span class="ach-pt-badge tabular">+${a.reward}pt</span>
            </div>
            ${footHtml}
          </div>
        </div>
      `;
    })
    .join('');
}

export function openDetailModal(state, type, id) {
  const isVideo = type === 'video';
  const list = isVideo ? state.videos : state.persons;
  const ownedMap = isVideo ? state.save.ownedVideos : state.save.ownedPersons;
  const favMap = isVideo ? state.save.favVideos : state.save.favPersons;
  const item = list.find((x) => x.id === id);
  if (!item || !(ownedMap[id] > 0)) return;

  state.detailItem = { type, id };
  const detailBlur = document.getElementById('detail-top-blur');
  if (detailBlur) {
    detailBlur.className = `top-rarity-blur top-blur-${item.rarity}`;
  }

  document.getElementById('detail-card-slot').innerHTML = renderTcgCard(state, type, item, {
    isNew: false,
    showCount: true,
    isFav: Boolean(favMap[id]),
    flipAnim: true,
    tilt: true,
    clickable: false,
    lazy: false
  });
  document.getElementById('btn-detail-link').href = item.url || '#';
  document.getElementById('detail-link-label').textContent = isVideo ? '動画を見る' : 'チャンネルを見る';

  const inst = state.instanceInfo || { host: state.host, name: state.host || 'PeerTube', logoCandidates: [] };
  applyInstanceLogoToImg(document.getElementById('detail-watch-logo'), inst, state);

  updateDetailActionButtons(state);
  openModal('detail-modal');
}

export function updateDetailActionButtons(state) {
  if (!state.detailItem) return;
  const { type, id } = state.detailItem;
  const favMap = type === 'video' ? state.save.favVideos : state.save.favPersons;
  const isFav = Boolean(favMap[id]);
  const btn = document.getElementById('btn-detail-fav');
  if (btn) btn.classList.toggle('is-fav', isFav);
  document.getElementById('detail-heart-outline').classList.toggle('hidden', isFav);
  document.getElementById('detail-heart-filled').classList.toggle('hidden', !isFav);
}

export function renderNominationList(state, query) {
  const s = query.trim().toLowerCase();
  const ctx = getModeContext(state);
  const filtered = ctx.list.filter((item) => {
    if (!s) return true;
    return ctx.isVideo
      ? item.title.toLowerCase().includes(s) || item.channelName.toLowerCase().includes(s)
      : item.name.toLowerCase().includes(s) || item.handle.toLowerCase().includes(s);
  });

  const container = document.getElementById('nomination-list');
  if (!filtered.length) {
    container.innerHTML = '<div class="empty-state" style="padding:20px 8px;">一致するカードが見つかりません</div>';
    return;
  }

  container.innerHTML = filtered
    .map((item) => {
      const cost = RARITY_META[item.rarity].nomCost;
      const owned = (ctx.ownedMap[item.id] || 0) > 0;
      const title = ctx.isVideo ? item.title : item.name;
      const sub = ctx.isVideo
        ? `${item.channelName}・${formatCompactViews(item.views)}`
        : `@${item.handle}・フォロワー${formatCompactNum(item.followers)}`;
      return `
        <div class="list-row">
          <div class="list-row-left">
            <span class="pill-tag pill-tag-sm ${RARITY_META[item.rarity].badgeClass}" style="flex-shrink:0;">${item.rarity}</span>
            <div style="min-width:0;">
              <div class="list-row-title truncate">${esc(title)}</div>
              <div class="list-row-sub truncate">${esc(sub)} (${owned ? '所持済' : '未所持'})</div>
            </div>
          </div>
          <button type="button" data-nominate-id="${esc(item.id)}" class="btn-nom-buy tabular">${cost}pt</button>
        </div>
      `;
    })
    .join('');
}

export function renderHistoryModal(state) {
  document.getElementById('history-total-label').textContent = `累計 ${state.save.totalPulls.toLocaleString('ja-JP')} 回`;
  const listEl = document.getElementById('history-list');
  if (!state.save.history.length) {
    listEl.innerHTML = '<div class="empty-state">まだ履歴がありません</div>';
  } else {
    listEl.innerHTML = state.save.history
      .map(
        (h) => `
          <div data-detail-type="${esc(h.type)}" data-detail-id="${esc(h.id)}" class="history-row">
            <div class="list-row-left">
              <span class="pill-tag pill-tag-sm ${RARITY_META[h.rarity]?.badgeClass || 'badge-n'}" style="flex-shrink:0;">${esc(h.rarity)}</span>
              <span class="list-row-title truncate">${esc(h.title)}</span>
            </div>
            <span class="list-row-sub tabular" style="flex-shrink:0;">${esc(h.time)}</span>
          </div>
        `
      )
      .join('');
  }
  openModal('history-modal');
}

export function renderWhoSearchResults(state, query) {
  const box = document.getElementById('who-search-results');
  const s = query.trim().toLowerCase();
  if (!s) {
    box.innerHTML = '<div class="empty-state" style="padding:24px 8px;">動画タイトルやチャンネル名で収録を検索できます</div>';
    return;
  }
  const vHits = state.videos.filter((v) => v.title.toLowerCase().includes(s) || v.channelName.toLowerCase().includes(s)).slice(0, 15);
  const pHits = state.persons.filter((p) => p.name.toLowerCase().includes(s) || p.handle.toLowerCase().includes(s)).slice(0, 15);
  if (!vHits.length && !pHits.length) {
    box.innerHTML = '<div class="empty-state" style="padding:24px 8px;">このインスタンスには収録されていません</div>';
    return;
  }

  const rows = [
    ...vHits.map((v) => ({
      tag: '動画',
      type: 'video',
      id: v.id,
      title: v.title,
      sub: `${v.channelName} ／ ${v.rarity} ／ ${formatCompactViews(v.views)}`,
      owned: (state.save.ownedVideos[v.id] || 0) > 0
    })),
    ...pHits.map((p) => ({
      tag: '人物',
      type: 'person',
      id: p.id,
      title: p.name,
      sub: `@${p.handle} ／ ${p.rarity} ／ フォロワー${formatCompactNum(p.followers)}`,
      owned: (state.save.ownedPersons[p.id] || 0) > 0
    }))
  ];

  box.innerHTML = rows
    .map(
      (r) => `
        <div ${r.owned ? `data-detail-type="${r.type}" data-detail-id="${esc(r.id)}"` : ''} class="list-row" style="${r.owned ? 'cursor:pointer;' : ''}">
          <div style="min-width:0;">
            <div class="list-row-title truncate">[${r.tag}] ${esc(r.title)}</div>
            <div class="list-row-sub truncate">${esc(r.sub)}</div>
          </div>
          <span class="status-chip ${r.owned ? 'status-owned' : 'status-unowned'}">${r.owned ? '所持済み' : '未所持'}</span>
        </div>
      `
    )
    .join('');
}

export function buildFallbackForImg(imgEl) {
  const kind = imgEl.dataset.protectedMedia;
  const title = imgEl.dataset.mediaTitle || 'PeerTube';
  const tag = imgEl.dataset.mediaTag || 'VIDEO';
  if (kind === 'logo') {
    return makeInstanceLogoSvg(title);
  }
  if (kind === 'person') {
    return makeAvatarSvg(title, '#3f3f46', '#18181b');
  }
  return makeThumbSvg(title, tag, '#1e293b', '#475569');
}
