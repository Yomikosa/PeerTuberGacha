/**
 * PeerTuberガチャ - UIレンダリング・TCGカード・カードウォール・3フェーズ開封シアター演出
 */

import {
  RARITY_META,
  VIDEO_PACKS,
  PERSON_PACKS,
  PRIVACY_BADGE,
  PACK_UNLOCK_COST,
  MULTI_UNLOCK_COST,
  ACHIEVEMENTS,
  HIGH_RARITIES
} from './constants.js';
import { escapeXml, makeThumbSvg, makeAvatarSvg, makeInstanceLogoSvg } from './mediaFallback.js';
import { formatCompactViews, formatCompactNum, formatDuration } from './classifier.js';
import { sfx } from './sfx.js';
import { GachaParticles } from './particles.js';

export const esc = escapeXml;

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
  if (id === 'gacha-overlay') stopOverlayParticles();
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
  return {
    isVideo,
    list: isVideo ? state.videos : state.persons,
    ownedMap: isVideo ? state.save.ownedVideos : state.save.ownedPersons,
    favMap: isVideo ? state.save.favVideos : state.save.favPersons,
    packDefs: isVideo ? VIDEO_PACKS : PERSON_PACKS,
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
 * Screenshot 1 の下部ビッグ数値表示（例: 64.5 + 万人 / 12.4 + 万回）用フォーマッタ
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

/**
 * インスタンスロゴ<img>へ候補URLとフォールバック属性をセット
 */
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

/**
 * ログインゲートに端末保存済みのインスタンス記録一覧を表示
 */
export function renderGateSavedInstances(summaries) {
  const wrap = document.getElementById('gate-saved-wrap');
  const list = document.getElementById('gate-saved-list');
  if (!wrap || !list) return;

  if (!summaries || !summaries.length) {
    wrap.classList.add('hidden');
    list.innerHTML = '';
    return;
  }

  wrap.classList.remove('hidden');
  list.innerHTML = summaries
    .slice(0, 4)
    .map((s) => {
      const fallbackSvg = makeInstanceLogoSvg(s.name || s.host);
      const logoSrc = s.logoUrl || fallbackSvg;
      return `
        <button type="button" data-gate-preset="${esc(s.host)}" class="saved-inst-btn">
          <div class="saved-inst-left">
            <img src="${esc(logoSrc)}" referrerpolicy="no-referrer" data-orig-src="${esc(logoSrc)}" data-protected-media="logo" data-media-title="${esc(s.name || s.host)}" alt="" class="saved-inst-logo" />
            <div style="min-width:0;">
              <div class="list-row-title truncate">${esc(s.name || s.host)}ガチャ</div>
              <div class="list-row-sub truncate">${esc(s.host)}</div>
            </div>
          </div>
          <div style="text-align:right;flex-shrink:0;">
            <div class="list-row-title tabular" style="color:var(--accent-red);">${(s.points || 0).toLocaleString('ja-JP')}pt</div>
            <div class="list-row-sub tabular">${s.totalPulls || 0}回・🎬${s.ownedVideosCount || 0} / 👤${s.ownedPersonsCount || 0}</div>
          </div>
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
 * Screenshot 3 の斜め3段スクロール・ぼかしカードウォールを構築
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
 * Screenshot 1 忠実デザインのTCGカードレンダラー（フルサイズ＆コンパクト兼用）
 */
export function renderTcgCard(
  state,
  type,
  item,
  { compact = false, isNew = false, showCount = false, isFav = false, flipAnim = false, tilt = false, lazy = false } = {}
) {
  const isVideo = type === 'video';
  const inst = state.instanceInfo || { host: state.host, name: state.host || 'PeerTube', logoUrl: '', logoCandidates: [] };
  const brandTitle = `${inst.name}ガチャ`;
  const logoSrc = inst.logoUrl || makeInstanceLogoSvg(inst.name);
  const meta = RARITY_META[item.rarity] || RARITY_META.N;
  const isHigh = HIGH_RARITIES.includes(item.rarity);
  const listTotal = isVideo ? state.videos.length : state.persons.length;
  const padDigits = Math.max(3, String(listTotal).length);
  const noStr = String(item.no || 0).padStart(padDigits, '0');
  const totalStr = String(listTotal).padStart(padDigits, '0');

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
    const tierDef = VIDEO_PACKS.find((p) => p.id === item.pack) || VIDEO_PACKS[0];
    title = item.title;
    catLabel = tierDef.name;
    handle = item.channelHandle || item.channelName || 'video';
    desc = item.description || `${item.channelName} による投稿動画。`;
    metric = formatHeroMetric(item.views, true);
    metricLabelHtml = compact ? '再生回数' : '動画<br />再生回数';
    artImgAttrs = mediaImgAttrs(state, {
      url: item.thumbnailUrl,
      candidates: item.thumbnailCandidates,
      kind: 'video',
      title: item.title,
      tag: item.rarity,
      videoId: item.id
    });
    privHtml = privacyBadgeHtml(item.privacy, compact);
  } else {
    const catDef = PERSON_PACKS.find((p) => p.id === item.pack) || PERSON_PACKS[0];
    title = item.name;
    catLabel = catDef.name;
    handle = item.handle || 'channel';
    desc = item.description || `${catDef.name}の動画を投稿しているチャンネル。`;
    metric = formatHeroMetric(item.followers, false);
    metricLabelHtml = compact ? 'フォロワー' : 'チャンネル<br />フォロワー数';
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
    compact ? 'tcg-card-sm' : '',
    tilt ? 'holo-tilt-card' : '',
    flipAnim ? 'anim-flip' : '',
    `rarity-${item.rarity}`,
    isHigh ? 'card-shine' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return `
    <div data-detail-type="${type}" data-detail-id="${esc(item.id)}" class="${classes}">
      ${tilt ? '<div class="holo-glare"></div>' : ''}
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

        ${compact ? '' : `<p class="tcg-desc line-clamp-2">${esc(desc)}</p>`}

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
}

/**
 * メインUI全体を再描画
 */
export function renderAllUI(state) {
  const ctx = getModeContext(state);
  const inst = state.instanceInfo || { host: state.host, name: state.host || 'PeerTube', logoCandidates: [] };
  const brandTitle = `${inst.name}ガチャ`;

  // 左上ブランド＆パックを「[インスタンスロゴ](インスタンス名)ガチャ」に反映
  document.title = `${brandTitle}｜無料カードガチャ`;
  document.getElementById('header-brand-name').textContent = brandTitle;
  document.getElementById('pack-brand-title').textContent = brandTitle;
  document.getElementById('overlay-pack-brand').textContent = brandTitle;
  applyInstanceLogoToImg(document.getElementById('header-instance-logo'), inst, state);
  applyInstanceLogoToImg(document.getElementById('pack-instance-logo'), inst, state);
  applyInstanceLogoToImg(document.getElementById('overlay-pack-logo'), inst, state);

  const userLabel = state.authUser ? `@${state.authUser}` : state.host;
  document.getElementById('header-instance-label').textContent = userLabel;
  document.getElementById('modal-current-conn').textContent = `${inst.name} (${state.host}) ／ ${userLabel}`;
  document.getElementById('header-points').textContent = state.save.points.toLocaleString('ja-JP');
  document.getElementById('header-pt-dot').classList.toggle('hidden', state.save.points < 40);

  // Mode buttons (gacha & collection tabs)
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    const active = btn.dataset.mode === state.mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  // Lead copy
  document.getElementById('gacha-lead-copy').innerHTML = ctx.isVideo
    ? `パックを開けると <strong>${esc(inst.name)}</strong> の実在動画がカードで出てくる。再生数が多いほどレア。何回引いても無料。`
    : `パックを開けると <strong>${esc(inst.name)}</strong> のチャンネルがカードで出てくる。人気チャンネルほどレア。何回引いても無料。`;

  renderPackPills(state);
  renderCardWall(state);

  // Selected pack & inline progress pill
  const pDef = ctx.packDefs.find((p) => p.id === ctx.selectedPackId) || ctx.packDefs[0];
  const rawPool = getPackPool(state, pDef.id);
  const pool = rawPool.length ? rawPool : ctx.list;
  const ownedCnt = pool.filter((x) => (ctx.ownedMap[x.id] || 0) > 0).length;
  const pct = pool.length ? Math.round((ownedCnt / pool.length) * 100) : 0;

  const packSubLabel = ctx.isVideo && pDef.id !== 'all' ? `${pDef.name}・${state.tierRanges[pDef.id] || ''}` : pDef.name;
  document.getElementById('pack-subtag').textContent = packSubLabel;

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

  // Save & encrypted catalog status badge
  const savedTime = formatSavedTime(state.save.lastSavedAt);
  document.getElementById('footer-save-status').textContent = `💾 端末に自動保存済 (${savedTime})`;
  const catStatusEl = document.getElementById('footer-catalog-status');
  if (catStatusEl) {
    catStatusEl.textContent = state.catalogSource === 'shared' ? '・🔐 共有暗号化ランク適用中' : '・🔐 インスタンス共通ランク';
  }

  // Showcase badge & collection filters
  document.getElementById('showcase-count-badge').textContent = `${state.save.showcase.length}/9`;

  const pf = document.getElementById('col-pack-filter');
  const curPack = state.colPack;
  pf.innerHTML =
    '<option value="ALL">全パック</option>' +
    ctx.packDefs
      .filter((p) => p.id !== 'all')
      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`)
      .join('');
  pf.value = Array.from(pf.options).some((o) => o.value === curPack) ? curPack : 'ALL';
  state.colPack = pf.value;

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
      const rangeStr = ctx.isVideo && p.id !== 'all' ? state.tierRanges[p.id] || '' : '';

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
            <span class="pack-pill-lock">🔒${PACK_UNLOCK_COST}pt${rangeStr ? `・${esc(rangeStr)}` : ''}</span>
          </button>
        `;
      }

      const subText = rangeStr ? `あと${rem}${ctx.unit}・${rangeStr}` : `あと${rem}${ctx.unit}`;
      return `
        <button type="button" data-pack-select="${esc(p.id)}" class="pack-pill ${active ? 'is-active' : ''}">
          <span class="pack-pill-name">${esc(p.name)}</span>
          <span class="pack-pill-sub">${esc(subText)}</span>
        </button>
      `;
    })
    .join('');
}

function renderFlipGridCard(state, res, idx, instantReveal) {
  const inst = state.instanceInfo || { name: state.host, logoUrl: '', logoCandidates: [] };
  const logoSrc = inst.logoUrl || makeInstanceLogoSvg(inst.name);
  const item = res.item;
  const backRarityClass = ['SR', 'SSR', 'UR', 'LR'].includes(item.rarity) ? `rarity-${item.rarity}` : 'rarity-N';

  const frontHtml = renderTcgCard(state, res.type, item, {
    compact: true,
    isNew: res.isNew,
    showCount: !res.isNew,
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

/**
 * 3フェーズ開封シアター演出
 * - 開封前 (phase-pre): 黒背景 + 白パック + レア度色の縁取りブラー
 * - 開封中 (phase-opening): 縁取りブラーを大きく拡大すると同時に中心から白のブラーをスタート
 * - 開封後 (phase-revealed): 白背景 + 上部中央からレア度色のブラー + TCGカード表示
 */
export async function playGachaTheater(state, { results, totalPts, bestRarity, animMode, triggerPromo }) {
  const overlay = document.getElementById('gacha-overlay');
  const topBlur = document.getElementById('top-rarity-blur');
  const whiteBloom = document.getElementById('center-white-bloom');
  const edgeGlow = document.getElementById('pack-edge-glow');
  const packStage = document.getElementById('overlay-pack-stage');
  const singleStage = document.getElementById('overlay-single-stage');
  const multiStage = document.getElementById('overlay-multi-stage');
  const packBox = document.getElementById('overlay-pack-box');
  const packTop = document.getElementById('overlay-pack-top');
  const tearLine = document.getElementById('overlay-tear-line');
  const promoBadge = document.getElementById('overlay-promo-badge');
  const lightning = document.getElementById('promo-lightning');
  const statusText = document.getElementById('overlay-status-text');
  const skipFlipBtn = document.getElementById('btn-multi-skip-flip');

  const particles = getParticles();
  if (particles) particles.start();

  // Reset all overlay classes cleanly
  overlay.className = 'gacha-overlay phase-pre';
  topBlur.className = 'top-rarity-blur';
  whiteBloom.className = 'center-white-bloom';
  singleStage.classList.add('hidden');
  multiStage.classList.add('hidden');
  promoBadge.classList.add('hidden');
  promoBadge.classList.remove('anim-promo');
  lightning.classList.add('hidden');
  lightning.classList.remove('anim-lightning');
  packBox.classList.remove('anim-shake');
  packTop.classList.remove('anim-top-fly');
  tearLine.classList.remove('anim-tear');
  tearLine.style.width = '0%';

  const fakeRarity = triggerPromo ? (Math.random() < 0.5 ? 'R' : 'SR') : bestRarity;

  if (animMode !== 'skip') {
    const spd = animMode === 'short' ? 0.5 : 1;

    // -----------------------------------------------------------------
    // Phase 1 (開封前): 黒背景に白いパック＋レア度色の縁取りブラー
    // -----------------------------------------------------------------
    packStage.classList.remove('hidden');
    statusText.textContent = 'パック開封中...';
    edgeGlow.className = `pack-edge-glow edge-glow-${fakeRarity}`;
    packBox.style.setProperty('--pack-glow-color', RARITY_META[fakeRarity].glowRgba);

    // Force layout flush so CSS transitions fire smoothly from initial state
    void packBox.offsetWidth;
    await sleep(220 * spd);

    // -----------------------------------------------------------------
    // Phase 2 (開封中): 振動 → カット → (昇格時は稲妻) → 縁取りブラー拡大 & 中心から白ブラー同時拡大
    // -----------------------------------------------------------------
    overlay.classList.remove('phase-pre');
    overlay.classList.add('phase-opening');

    sfx.playCharge();
    if (particles) particles.emitChargeMotes(fakeRarity, 24);
    packBox.classList.add('anim-shake');
    await sleep(460 * spd);

    sfx.playTear();
    tearLine.classList.add('anim-tear');
    await sleep(180 * spd);
    packTop.classList.add('anim-top-fly');
    if (particles) particles.emitBurst(fakeRarity, 0.55);
    await sleep(220 * spd);

    if (triggerPromo) {
      statusText.textContent = '……！？';
      sfx.playHeartbeat();
      await sleep(400 * spd);

      sfx.playPromotion();
      overlay.classList.add('is-screen-shaking');
      lightning.classList.remove('hidden');
      lightning.classList.add('anim-lightning');

      edgeGlow.className = `pack-edge-glow edge-glow-${bestRarity}`;
      packBox.style.setProperty('--pack-glow-color', RARITY_META[bestRarity].glowRgba);
      promoBadge.textContent = `⚡ ${fakeRarity} → ${bestRarity} 昇格!! ⚡`;
      promoBadge.classList.remove('hidden');
      promoBadge.classList.add('anim-promo');
      statusText.textContent = `${bestRarity} に逆転昇格!!`;
      if (particles) particles.emitBurst(bestRarity, 1.1);

      await sleep(540 * spd);
      lightning.classList.add('hidden');
      overlay.classList.remove('is-screen-shaking');
    }

    // 縁取りブラーの範囲を大きくすると同時に、中心から白のブラーをスタート
    edgeGlow.classList.add('is-expanding');
    whiteBloom.classList.add('is-blooming');
    await sleep(520 * spd);

    // -----------------------------------------------------------------
    // Phase 3 (開封後): 白背景に切り替え + 上部中央からレア度色のブラー
    // -----------------------------------------------------------------
    packStage.classList.add('hidden');
    overlay.classList.remove('phase-opening');
    overlay.classList.add('phase-revealed');
    topBlur.className = `top-rarity-blur top-blur-${bestRarity}`;
    whiteBloom.classList.add('is-fading');
  } else {
    packStage.classList.add('hidden');
    overlay.classList.remove('phase-pre');
    overlay.classList.add('phase-revealed');
    topBlur.className = `top-rarity-blur top-blur-${bestRarity}`;
  }

  if (results.length === 1) {
    const res = results[0];
    sfx.playReveal(bestRarity);
    if (particles) particles.emitBurst(bestRarity, ['SSR', 'UR', 'LR'].includes(bestRarity) ? 1.15 : 0.65);
    const promoTag = document.getElementById('single-promo-tag');
    promoTag.textContent = `✨ ${fakeRarity} → ${bestRarity} 逆転昇格で獲得！`;
    promoTag.classList.toggle('hidden', !triggerPromo);
    document.getElementById('single-card-slot').innerHTML = renderTcgCard(state, res.type, res.item, {
      compact: false,
      isNew: res.isNew,
      showCount: !res.isNew,
      flipAnim: true,
      tilt: true,
      lazy: false
    });
    document.getElementById('single-pts-earned').textContent = `+${totalPts}pt 獲得`;
    singleStage.classList.remove('hidden');
  } else {
    const instant = animMode === 'skip';
    document.getElementById('multi-title').textContent = triggerPromo ? `⚡ 10連ガチャ結果（${bestRarity} 昇格！）` : '10連ガチャ結果';
    document.getElementById('multi-pts-earned').textContent = `合計 +${totalPts}pt 獲得`;
    const grid = document.getElementById('multi-card-grid');
    grid.innerHTML = results.map((res, idx) => renderFlipGridCard(state, res, idx, instant)).join('');
    multiStage.classList.remove('hidden');

    if (instant) {
      skipFlipBtn.classList.add('hidden');
      sfx.playReveal(bestRarity);
      if (particles) particles.emitBurst(bestRarity, 1.0);
      return;
    }

    let skipRequested = false;
    skipFlipBtn.classList.remove('hidden');
    const onSkip = () => {
      skipRequested = true;
    };
    skipFlipBtn.addEventListener('click', onSkip, { once: true });

    const slots = Array.from(grid.querySelectorAll('.flip-slot'));
    const stepMs = animMode === 'short' ? 75 : 150;

    for (let i = 0; i < slots.length; i++) {
      const slot = slots[i];
      if (skipRequested) {
        slots.forEach((s) => s.classList.add('is-revealed'));
        break;
      }
      if (!slot.classList.contains('is-revealed')) {
        slot.classList.add('is-revealed');
        const r = slot.dataset.flipRarity;
        const isBig = ['SSR', 'UR', 'LR'].includes(r);
        sfx.playCardFlip(isBig);
        if (isBig && particles) particles.emitBurst(r, 0.8);
        await sleep(isBig ? stepMs * 1.85 : stepMs);
      }
    }

    skipFlipBtn.removeEventListener('click', onSkip);
    skipFlipBtn.classList.add('hidden');
    sfx.playReveal(bestRarity);
    if (particles && ['SSR', 'UR', 'LR'].includes(bestRarity)) {
      particles.emitBurst(bestRarity, 1.1);
    }
  }
}

export function renderCollection(state) {
  const grid = document.getElementById('collection-grid');
  const empty = document.getElementById('collection-empty');
  const ctx = getModeContext(state);
  const q = state.colSearch.trim().toLowerCase();

  let list = ctx.list.filter((item) => {
    const owned = (ctx.ownedMap[item.id] || 0) > 0;
    if (state.colOwn === 'owned' && !owned) return false;
    if (state.colFavOnly && !ctx.favMap[item.id]) return false;
    if (state.colRarity !== 'ALL' && item.rarity !== state.colRarity) return false;
    if (state.colPack !== 'ALL' && item.pack !== state.colPack) return false;
    if (ctx.isVideo) {
      if (q && !item.title.toLowerCase().includes(q) && !item.channelName.toLowerCase().includes(q)) return false;
    } else {
      if (q && !item.name.toLowerCase().includes(q) && !item.handle.toLowerCase().includes(q)) return false;
    }
    return true;
  });

  list.sort((a, b) => {
    if (state.colSort === 'count') return (ctx.ownedMap[b.id] || 0) - (ctx.ownedMap[a.id] || 0);
    if (state.colSort === 'no') return a.no - b.no;
    return ctx.isVideo ? (b.views || 0) - (a.views || 0) : (b.score || 0) - (a.score || 0);
  });

  if (!list.length) {
    grid.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }
  empty.classList.add('hidden');

  const padDigits = Math.max(3, String(ctx.list.length).length);
  grid.innerHTML = list
    .map((item) => {
      const cnt = ctx.ownedMap[item.id] || 0;
      if (cnt === 0) {
        return `
          <div class="card-unowned">
            <span class="card-unowned-rarity">${item.rarity}</span>
            <div class="card-unowned-q">?</div>
            <div class="card-unowned-no tabular">No.${String(item.no).padStart(padDigits, '0')}</div>
          </div>
        `;
      }
      const isFav = Boolean(ctx.favMap[item.id]);
      return renderTcgCard(state, ctx.isVideo ? 'video' : 'person', item, {
        compact: true,
        isNew: false,
        showCount: true,
        isFav,
        lazy: true
      });
    })
    .join('');
}

export function renderAchievements(state) {
  const listEl = document.getElementById('achievements-list');
  let doneCnt = 0;

  listEl.innerHTML = ACHIEVEMENTS.map((a) => {
    const unlockedDate = state.save.achievements[a.id];
    if (unlockedDate) doneCnt += 1;
    const cur = Math.min(a.max, a.prog(state.save, state.videos, state.persons));
    const pct = Math.round((cur / a.max) * 100);
    return `
      <div class="ach-card ${unlockedDate ? 'is-done' : ''}">
        <div class="ach-head">
          <div>
            <div class="ach-title">${esc(a.title)}</div>
            <div class="ach-desc">${esc(a.desc)}</div>
          </div>
          <span class="ach-reward ${unlockedDate ? 'is-done' : ''}">
            ${unlockedDate ? `済 (${esc(unlockedDate)})` : `+${a.reward}pt`}
          </span>
        </div>
        <div class="ach-bar-track">
          <div class="ach-bar-fill" style="width:${pct}%"></div>
        </div>
      </div>
    `;
  }).join('');

  document.getElementById('ach-summary-count').textContent = `${doneCnt} / ${ACHIEVEMENTS.length}`;
}

export function openDetailModal(state, type, id) {
  const isVideo = type === 'video';
  const list = isVideo ? state.videos : state.persons;
  const ownedMap = isVideo ? state.save.ownedVideos : state.save.ownedPersons;
  const favMap = isVideo ? state.save.favVideos : state.save.favPersons;
  const item = list.find((x) => x.id === id);
  if (!item || !(ownedMap[id] > 0)) return;

  state.detailItem = { type, id };
  document.getElementById('detail-card-slot').innerHTML = renderTcgCard(state, type, item, {
    compact: false,
    isNew: false,
    showCount: true,
    isFav: Boolean(favMap[id]),
    flipAnim: true,
    tilt: true,
    lazy: false
  });
  document.getElementById('btn-detail-link').href = item.url;
  document.getElementById('detail-link-label').textContent = isVideo ? '▶ PeerTubeで動画を見る ↗' : '👤 PeerTubeチャンネルを開く ↗';

  updateDetailActionButtons(state);
  openModal('detail-modal');
}

export function updateDetailActionButtons(state) {
  if (!state.detailItem) return;
  const { type, id } = state.detailItem;
  const favMap = type === 'video' ? state.save.favVideos : state.save.favPersons;
  const inShowcase = state.save.showcase.some((s) => s.type === type && s.id === id);
  document.getElementById('detail-fav-label').textContent = favMap[id] ? '♥ お気に入り済' : '♡ お気に入り';
  document.getElementById('detail-showcase-label').textContent = inShowcase ? '🏆 飾り棚から外す' : '🏆 飾り棚に飾る';
}

export function renderCatalogModal(state) {
  const inst = state.instanceInfo || { host: state.host, name: state.host };
  document.getElementById('catalog-modal-sub').textContent = `${inst.name} (${state.host}) 用 AES-256-GCM 暗号化データ`;
  const box = document.getElementById('catalog-status-box');
  if (state.catalogSource === 'shared') {
    box.className = 'status-banner status-success';
    box.textContent = `🔐 共有された暗号化共通ランクデータを適用中です（動画 ${state.videos.length}本・人物 ${state.persons.length}人）`;
  } else {
    box.className = 'status-banner status-loading';
    box.textContent = `🔐 ${state.host} の最新公開データから共通ランクを暗号化生成・端末保存しました（動画 ${state.videos.length}本・人物 ${state.persons.length}人）`;
  }
  document.getElementById('catalog-input').value = '';
  openModal('catalog-modal');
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

export function renderShowcaseModal(state) {
  const grid = document.getElementById('showcase-grid');
  let html = '';
  for (let i = 0; i < 9; i++) {
    const entry = state.save.showcase[i];
    const item = entry ? (entry.type === 'video' ? state.videos : state.persons).find((x) => x.id === entry.id) : null;
    if (item && entry.type === 'video') {
      html += `
        <div data-detail-type="video" data-detail-id="${esc(item.id)}" class="showcase-slot rarity-${item.rarity}">
          <div class="showcase-slot-inner">
            <div style="position:relative;flex:1;background:#27272a;overflow:hidden;">
              <img ${mediaImgAttrs(state, { url: item.thumbnailUrl, candidates: item.thumbnailCandidates, kind: 'video', title: item.title, tag: item.rarity, videoId: item.id })} alt="" class="tcg-art-img" />
              <span class="pill-tag pill-tag-sm ${RARITY_META[item.rarity].badgeClass}" style="position:absolute;top:4px;left:4px;font-size:7px;">${item.rarity}</span>
            </div>
            <div class="showcase-caption truncate">${esc(item.title)}</div>
          </div>
        </div>
      `;
    } else if (item && entry.type === 'person') {
      html += `
        <div data-detail-type="person" data-detail-id="${esc(item.id)}" class="showcase-slot rarity-${item.rarity}">
          <div class="showcase-person-inner">
            <span class="pill-tag pill-tag-sm ${RARITY_META[item.rarity].badgeClass}" style="position:absolute;top:4px;left:4px;font-size:7px;">${item.rarity}</span>
            <img ${mediaImgAttrs(state, { url: item.avatarUrl, candidates: item.avatarCandidates, kind: 'person', title: item.name })} alt="" class="showcase-avatar" />
            <div class="showcase-caption truncate" style="width:100%;text-align:center;">${esc(item.name)}</div>
          </div>
        </div>
      `;
    } else {
      html += '<div class="showcase-empty">空き枠</div>';
    }
  }
  grid.innerHTML = html;
  openModal('showcase-modal');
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
              <span style="font-size:11px;flex-shrink:0;">${h.type === 'video' ? '🎬' : '👤'}</span>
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
      icon: '🎬',
      type: 'video',
      id: v.id,
      title: v.title,
      sub: `${v.channelName} ／ ${v.rarity} ／ ${formatCompactViews(v.views)}`,
      owned: (state.save.ownedVideos[v.id] || 0) > 0
    })),
    ...pHits.map((p) => ({
      icon: '👤',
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
            <div class="list-row-title truncate">${r.icon} ${esc(r.title)}</div>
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
