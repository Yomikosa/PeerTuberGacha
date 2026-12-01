/**
 * PeerTuberガチャ - UIレンダリング・PCサイドバー・yt-gacha風シアター演出・モーダル表示制御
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
            <div class="list-row-title tabular" style="color:var(--accent-amber-text);">${(s.points || 0).toLocaleString('ja-JP')}pt</div>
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

/**
 * メインUI全体を再描画（モバイル＆PC両対応）
 */
export function renderAllUI(state) {
  const ctx = getModeContext(state);
  const inst = state.instanceInfo || { host: state.host, name: state.host || 'PeerTube', logoCandidates: [] };
  const brandTitle = `${inst.name}ガチャ`;

  // 左上ブランドを「[インスタンスのロゴ](インスタンス名)ガチャ」に反映
  document.title = `${brandTitle}｜無料カードガチャ`;
  document.getElementById('header-brand-name').textContent = brandTitle;
  applyInstanceLogoToImg(document.getElementById('header-instance-logo'), inst, state);
  applyInstanceLogoToImg(document.getElementById('pack-instance-logo'), inst, state);
  applyInstanceLogoToImg(document.getElementById('overlay-pack-logo'), inst, state);
  document.getElementById('overlay-pack-brand').textContent = brandTitle;

  const userLabel = state.authUser ? `@${state.authUser}` : state.host;
  document.getElementById('header-instance-label').textContent = userLabel;
  document.getElementById('modal-current-conn').textContent = `${inst.name} (${state.host}) ／ ${userLabel}`;
  document.getElementById('header-points').textContent = state.save.points.toLocaleString('ja-JP');

  // Mode buttons (both mobile & PC header)
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    const active = btn.dataset.mode === state.mode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  // Lead copy
  document.getElementById('gacha-lead-copy').innerHTML = ctx.isVideo
    ? `パックを開けると <strong>${esc(inst.name)}</strong> の実在動画がカードで出てくる。<br />再生数が多いほどレア。何回引いても無料。`
    : `パックを開けると <strong>${esc(inst.name)}</strong> のチャンネル（投稿者）がカードで出てくる。<br />人気チャンネルほどレア。何回引いても無料。`;

  renderPackPills(state);

  // 3D Booster Pack
  const pDef = ctx.packDefs.find((p) => p.id === ctx.selectedPackId) || ctx.packDefs[0];
  const rawPool = getPackPool(state, pDef.id);
  const pool = rawPool.length ? rawPool : ctx.list;
  const ownedCnt = pool.filter((x) => (ctx.ownedMap[x.id] || 0) > 0).length;
  const pct = pool.length ? Math.round((ownedCnt / pool.length) * 100) : 0;

  document.getElementById('pack-body-visual').style.background = pDef.grad;
  document.getElementById('pack-zigzag-top').setAttribute('fill', pDef.edge);
  document.getElementById('pack-zigzag-bot').setAttribute('fill', pDef.edge);
  document.getElementById('pack-mode-tag').textContent = ctx.isVideo ? 'VIDEO' : 'CREATOR';
  document.getElementById('pack-vol-tag').textContent = pDef.vol;
  document.getElementById('pack-title-main').textContent = `${pDef.name} PACK`;
  document.getElementById('pack-inst-sub').textContent = inst.name;
  document.getElementById('pack-range-pill').textContent = ctx.isVideo
    ? state.tierRanges[pDef.id] || 'すべての再生数帯'
    : pDef.sub;

  document.getElementById('pack-progress-text').textContent = `${pDef.name}パック ${ownedCnt} / ${pool.length}${ctx.unit}`;
  document.getElementById('pack-progress-bar').style.width = `${pct}%`;
  document.getElementById('pack-progress-track').setAttribute('aria-valuenow', String(pct));

  // 10-Pull Button
  const btn10 = document.getElementById('btn-pull-10');
  const btn10Label = document.getElementById('btn-pull-10-label');
  const btn10Sub = document.getElementById('btn-pull-10-sub');
  if (state.save.unlockedMulti) {
    btn10.classList.add('is-unlocked');
    btn10Label.textContent = '10連引く';
    btn10Sub.textContent = '無料';
  } else {
    btn10.classList.remove('is-unlocked');
    btn10Label.textContent = `🔒10連 ${MULTI_UNLOCK_COST}pt`;
    btn10Sub.textContent = '解放でずっと無料';
  }

  // Save status
  const savedTime = formatSavedTime(state.save.lastSavedAt);
  document.getElementById('footer-save-status').textContent = `💾 端末に自動保存済 (${savedTime})`;
  document.getElementById('pc-save-time').textContent = savedTime;

  // PC Sidebar
  renderDesktopSidebar(state, inst);

  // Showcase badge & collection filters
  document.getElementById('showcase-count-badge').textContent = `${state.save.showcase.length}/9`;
  document.getElementById('col-privacy-wrap').classList.toggle('hidden', !ctx.isVideo);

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

function renderDesktopSidebar(state, inst) {
  const vOwned = state.videos.filter((v) => (state.save.ownedVideos[v.id] || 0) > 0).length;
  const pOwned = state.persons.filter((p) => (state.save.ownedPersons[p.id] || 0) > 0).length;
  document.getElementById('pc-side-inst-title').textContent = `${inst.name} の記録`;
  document.getElementById('pc-stat-videos').textContent = `${vOwned}/${state.videos.length}`;
  document.getElementById('pc-stat-persons').textContent = `${pOwned}/${state.persons.length}`;
  document.getElementById('pc-stat-pulls').textContent = state.save.totalPulls.toLocaleString('ja-JP');

  // Mini 3x3 Showcase
  const miniGrid = document.getElementById('pc-mini-showcase');
  let scHtml = '';
  for (let i = 0; i < 9; i++) {
    const entry = state.save.showcase[i];
    const item = entry ? (entry.type === 'video' ? state.videos : state.persons).find((x) => x.id === entry.id) : null;
    if (item && entry.type === 'video') {
      scHtml += `
        <div data-detail-type="video" data-detail-id="${esc(item.id)}" class="showcase-slot rarity-${item.rarity}" title="${esc(item.title)}">
          <div class="showcase-slot-inner">
            <img ${mediaImgAttrs(state, { url: item.thumbnailUrl, candidates: item.thumbnailCandidates, kind: 'video', title: item.title, tag: item.rarity, videoId: item.id })} alt="" class="card-thumb" />
          </div>
        </div>
      `;
    } else if (item && entry.type === 'person') {
      scHtml += `
        <div data-detail-type="person" data-detail-id="${esc(item.id)}" class="showcase-slot rarity-${item.rarity}" title="${esc(item.name)}">
          <div class="showcase-person-inner">
            <img ${mediaImgAttrs(state, { url: item.avatarUrl, candidates: item.avatarCandidates, kind: 'person', title: item.name })} alt="" style="width:28px;height:28px;border-radius:50%;object-fit:cover;" />
          </div>
        </div>
      `;
    } else {
      scHtml += '<div class="mini-showcase-empty">＋</div>';
    }
  }
  miniGrid.innerHTML = scHtml;

  // Recent History (Top 6)
  const histBox = document.getElementById('pc-recent-history');
  const recent = state.save.history.slice(0, 6);
  if (!recent.length) {
    histBox.innerHTML = '<div style="padding:14px 0;text-align:center;font-size:11px;color:var(--text-tertiary);">まだガチャ履歴がありません</div>';
  } else {
    histBox.innerHTML = recent
      .map(
        (h) => `
          <div data-detail-type="${esc(h.type)}" data-detail-id="${esc(h.id)}" class="history-row" style="padding:7px 4px;">
            <div class="list-row-left">
              <span class="pill-tag pill-tag-sm ${RARITY_META[h.rarity]?.badgeClass || 'badge-n'}" style="flex-shrink:0;">${esc(h.rarity)}</span>
              <span class="list-row-title truncate" style="font-size:11px;">${esc(h.title)}</span>
            </div>
            <span class="list-row-sub tabular" style="flex-shrink:0;">${esc(h.time)}</span>
          </div>
        `
      )
      .join('');
  }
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

function renderSingleVideoCard(state, v, isNew) {
  const isHigh = HIGH_RARITIES.includes(v.rarity);
  const cnt = state.save.ownedVideos[v.id] || 1;
  const tierDef = VIDEO_PACKS.find((p) => p.id === v.pack) || VIDEO_PACKS[0];
  return `
    <div data-detail-type="video" data-detail-id="${esc(v.id)}" class="card-frame card-frame-lg holo-tilt-card anim-flip rarity-${v.rarity} ${isHigh ? 'card-shine' : ''}">
      <div class="holo-glare"></div>
      <div class="card-inner">
        <div class="card-thumb-wrap">
          <img ${mediaImgAttrs(state, { url: v.thumbnailUrl, candidates: v.thumbnailCandidates, kind: 'video', title: v.title, tag: v.rarity, videoId: v.id })} alt="${esc(v.title)}" class="card-thumb" />
          <div class="card-badges-tl">
            <span class="pill-tag ${RARITY_META[v.rarity].badgeClass}">${v.rarity}</span>
            <span class="pill-tag pill-dark">${esc(tierDef.name)}</span>
            ${privacyBadgeHtml(v.privacy)}
          </div>
          ${isNew ? '<span class="card-badge-tr pill-tag pill-new">NEW!</span>' : `<span class="card-badge-tr pill-tag pill-dark tabular">×${cnt}</span>`}
          <span class="card-duration tabular">${formatDuration(v.duration)}</span>
        </div>
        <div class="card-body card-body-lg">
          <h3 class="card-title-lg line-clamp-2">${esc(v.title)}</h3>
          <div class="card-meta-row card-meta-row-lg">
            <span class="truncate">${esc(v.channelName)}</span>
            <span class="card-views tabular">${formatCompactViews(v.views)}</span>
          </div>
          <div class="card-foot-lg">
            <span class="tabular">No.${String(v.no).padStart(3, '0')} / ${String(state.videos.length).padStart(3, '0')}</span>
            <span class="card-foot-cta">タップで詳細・視聴 ›</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderSinglePersonCard(state, p, isNew) {
  const isHigh = HIGH_RARITIES.includes(p.rarity);
  const cnt = state.save.ownedPersons[p.id] || 1;
  const catDef = PERSON_PACKS.find((x) => x.id === p.pack) || PERSON_PACKS[0];
  return `
    <div data-detail-type="person" data-detail-id="${esc(p.id)}" class="card-frame card-frame-lg holo-tilt-card anim-flip rarity-${p.rarity} ${isHigh ? 'card-shine' : ''}">
      <div class="holo-glare"></div>
      <div class="card-inner">
        <div class="person-hero">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
            <span class="pill-tag ${RARITY_META[p.rarity].badgeClass}">${p.rarity}</span>
            ${isNew ? '<span class="pill-tag pill-new">NEW!</span>' : `<span class="pill-tag" style="background:rgba(255,255,255,0.16);color:#fff;">×${cnt}</span>`}
          </div>
          <img ${mediaImgAttrs(state, { url: p.avatarUrl, candidates: p.avatarCandidates, kind: 'person', title: p.name })} alt="${esc(p.name)}" class="person-avatar-lg" />
          <div style="margin-top:10px;font-size:16px;font-weight:900;line-height:1.25;">${esc(p.name)}</div>
          <div style="font-size:11px;color:#d4d4d8;font-weight:600;margin-top:2px;">@${esc(p.handle)}・${esc(catDef.name)}</div>
        </div>
        <div class="card-body card-body-lg">
          <div class="person-stats-grid">
            <div class="stat-box"><div class="stat-label">フォロワー</div><div class="stat-value tabular">${formatCompactNum(p.followers)}</div></div>
            <div class="stat-box"><div class="stat-label">総再生数</div><div class="stat-value tabular">${formatCompactNum(p.totalViews)}</div></div>
            <div class="stat-box"><div class="stat-label">動画数</div><div class="stat-value tabular">${p.videoCount}</div></div>
          </div>
          <p class="line-clamp-2" style="margin:0;font-size:11px;color:var(--text-secondary);line-height:1.5;">${esc(p.description || 'PeerTubeチャンネル')}</p>
          <div class="card-foot-lg">
            <span class="tabular">No.${String(p.no).padStart(3, '0')} / ${String(state.persons.length).padStart(3, '0')}</span>
            <span class="card-foot-cta">タップで詳細 ›</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderFlipGridCard(state, res, idx, instantReveal) {
  const inst = state.instanceInfo || { name: state.host, logoUrl: '', logoCandidates: [] };
  const logoSrc = inst.logoUrl || makeInstanceLogoSvg(inst.name);
  const item = res.item;
  const isHigh = ['SSR', 'UR', 'LR'].includes(item.rarity);
  const backRarityClass = ['SR', 'SSR', 'UR', 'LR'].includes(item.rarity) ? `rarity-${item.rarity}` : 'rarity-N';

  const frontHtml =
    res.type === 'video'
      ? `
        <div data-detail-type="video" data-detail-id="${esc(item.id)}" class="card-frame rarity-${item.rarity} ${isHigh ? 'card-shine' : ''}" style="height:100%;">
          <div class="card-inner">
            <div class="card-thumb-wrap">
              <img ${mediaImgAttrs(state, { url: item.thumbnailUrl, candidates: item.thumbnailCandidates, kind: 'video', title: item.title, tag: item.rarity, videoId: item.id })} alt="" class="card-thumb" />
              <div class="card-badges-tl">
                <span class="pill-tag pill-tag-sm ${RARITY_META[item.rarity].badgeClass}">${item.rarity}</span>
                ${privacyBadgeHtml(item.privacy, true)}
              </div>
              ${res.isNew ? '<span class="card-badge-tr pill-tag pill-tag-sm pill-new">NEW</span>' : ''}
              <span class="card-duration tabular">${formatDuration(item.duration)}</span>
            </div>
            <div class="card-body">
              <div class="card-title-sm line-clamp-2">${esc(item.title)}</div>
              <div class="card-meta-row">
                <span class="truncate">${esc(item.channelName)}</span>
                <span class="card-views tabular">${formatCompactViews(item.views)}</span>
              </div>
            </div>
          </div>
        </div>
      `
      : `
        <div data-detail-type="person" data-detail-id="${esc(item.id)}" class="card-frame rarity-${item.rarity} ${isHigh ? 'card-shine' : ''}" style="height:100%;">
          <div class="card-inner">
            <div class="person-card-body">
              <span class="pill-tag pill-tag-sm ${RARITY_META[item.rarity].badgeClass}" style="position:absolute;top:6px;left:6px;">${item.rarity}</span>
              ${res.isNew ? '<span class="pill-tag pill-tag-sm pill-new" style="position:absolute;top:6px;right:6px;">NEW</span>' : ''}
              <img ${mediaImgAttrs(state, { url: item.avatarUrl, candidates: item.avatarCandidates, kind: 'person', title: item.name })} alt="" class="person-avatar-sm" />
              <div class="person-name-sm line-clamp-1">${esc(item.name)}</div>
              <div class="person-handle-sm truncate">@${esc(item.handle)}</div>
              <div class="person-followers-sm tabular">フォロワー ${formatCompactNum(item.followers)}</div>
            </div>
          </div>
        </div>
      `;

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
 * yt-gacha風 強化版 開封＆逆転昇格＆10連順次めくりシアター演出
 */
export async function playGachaTheater(state, { results, totalPts, bestRarity, animMode, triggerPromo }) {
  const overlay = document.getElementById('gacha-overlay');
  const beam = document.getElementById('overlay-beam');
  const shockwave = document.getElementById('overlay-shockwave');
  const flash = document.getElementById('overlay-flash');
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

  overlay.classList.remove('hidden', 'is-screen-shaking');
  singleStage.classList.add('hidden');
  multiStage.classList.add('hidden');
  promoBadge.classList.add('hidden');
  promoBadge.classList.remove('anim-promo');
  lightning.classList.add('hidden');
  lightning.classList.remove('anim-lightning');
  shockwave.classList.remove('is-active');
  packBox.classList.remove('anim-shake');
  packTop.classList.remove('anim-top-fly');
  tearLine.classList.remove('anim-tear');
  tearLine.style.width = '0%';
  beam.style.opacity = '0';

  void packBox.offsetWidth;

  const triggerShockwave = () => {
    shockwave.classList.remove('is-active');
    void shockwave.offsetWidth;
    shockwave.classList.add('is-active');
  };

  const fakeRarity = triggerPromo ? (Math.random() < 0.5 ? 'R' : 'SR') : bestRarity;

  if (animMode !== 'skip') {
    const spd = animMode === 'short' ? 0.48 : 1;
    packStage.classList.remove('hidden');
    statusText.textContent = '開封中...';

    beam.className = `overlay-beam ${RARITY_META[fakeRarity].beamClass}`;
    beam.style.opacity = '0.52';

    sfx.playCharge();
    if (particles) particles.emitChargeMotes(fakeRarity, 28);
    packBox.classList.add('anim-shake');
    await sleep(460 * spd);

    sfx.playTear();
    tearLine.classList.add('anim-tear');
    await sleep(190 * spd);
    packTop.classList.add('anim-top-fly');
    triggerShockwave();
    beam.style.opacity = '0.78';
    if (particles) particles.emitBurst(fakeRarity, 0.7);
    await sleep(270 * spd);

    if (triggerPromo) {
      statusText.textContent = '……！？';
      sfx.playHeartbeat();
      await sleep(420 * spd);

      sfx.playPromotion();
      overlay.classList.add('is-screen-shaking');
      lightning.classList.remove('hidden');
      lightning.classList.add('anim-lightning');
      flash.style.opacity = '0.95';
      triggerShockwave();
      await sleep(130);
      flash.style.opacity = '0';

      beam.className = `overlay-beam ${RARITY_META[bestRarity].beamClass}`;
      beam.style.opacity = '0.92';
      promoBadge.textContent = `⚡ ${fakeRarity} → ${bestRarity} 昇格!! ⚡`;
      promoBadge.classList.remove('hidden');
      promoBadge.classList.add('anim-promo');
      statusText.textContent = `${bestRarity} に逆転昇格!!`;
      if (particles) particles.emitBurst(bestRarity, 1.35);
      await sleep(720 * spd);
      lightning.classList.add('hidden');
      overlay.classList.remove('is-screen-shaking');
    } else {
      flash.style.opacity = '0.62';
      await sleep(110);
      flash.style.opacity = '0';
    }
    packStage.classList.add('hidden');
  } else {
    packStage.classList.add('hidden');
    beam.className = `overlay-beam ${RARITY_META[bestRarity].beamClass}`;
    beam.style.opacity = '0.48';
  }

  if (results.length === 1) {
    const res = results[0];
    sfx.playReveal(bestRarity);
    if (particles) particles.emitBurst(bestRarity, ['SSR', 'UR', 'LR'].includes(bestRarity) ? 1.2 : 0.7);
    const promoTag = document.getElementById('single-promo-tag');
    promoTag.textContent = `✨ ${fakeRarity} → ${bestRarity} 逆転昇格で獲得！`;
    promoTag.classList.toggle('hidden', !triggerPromo);
    document.getElementById('single-card-slot').innerHTML =
      res.type === 'video'
        ? renderSingleVideoCard(state, res.item, res.isNew)
        : renderSinglePersonCard(state, res.item, res.isNew);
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
      if (particles) particles.emitBurst(bestRarity, 1.1);
      return;
    }

    // 10連順次めくり演出（途中で「すべてめくる」を押せば即時全オープン）
    let skipRequested = false;
    skipFlipBtn.classList.remove('hidden');
    const onSkip = () => {
      skipRequested = true;
    };
    skipFlipBtn.addEventListener('click', onSkip, { once: true });

    const slots = Array.from(grid.querySelectorAll('.flip-slot'));
    const stepMs = animMode === 'short' ? 75 : 155;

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
        if (isBig && particles) particles.emitBurst(r, 0.85);
        await sleep(isBig ? stepMs * 1.9 : stepMs);
      }
    }

    skipFlipBtn.removeEventListener('click', onSkip);
    skipFlipBtn.classList.add('hidden');
    sfx.playReveal(bestRarity);
    if (particles && ['SSR', 'UR', 'LR'].includes(bestRarity)) {
      particles.emitBurst(bestRarity, 1.15);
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
      if (state.colPrivacy === 'restricted' && !(item.privacy > 1)) return false;
      if (state.colPrivacy === 'public' && item.privacy > 1) return false;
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

  grid.innerHTML = list
    .map((item) => {
      const cnt = ctx.ownedMap[item.id] || 0;
      if (cnt === 0) {
        return `
          <div class="card-unowned">
            <span class="card-unowned-rarity">${item.rarity}</span>
            <div class="card-unowned-q">?</div>
            <div class="card-unowned-no tabular">No.${String(item.no).padStart(3, '0')}</div>
          </div>
        `;
      }
      const isFav = Boolean(ctx.favMap[item.id]);
      if (ctx.isVideo) {
        return `
          <div data-detail-type="video" data-detail-id="${esc(item.id)}" class="card-frame rarity-${item.rarity}">
            <div class="card-inner">
              <div class="card-thumb-wrap">
                <img ${mediaImgAttrs(state, { url: item.thumbnailUrl, candidates: item.thumbnailCandidates, kind: 'video', title: item.title, tag: item.rarity, videoId: item.id })} alt="" loading="lazy" class="card-thumb" />
                <div class="card-badges-tl">
                  <span class="pill-tag pill-tag-sm ${RARITY_META[item.rarity].badgeClass}">${item.rarity}</span>
                  ${privacyBadgeHtml(item.privacy, true)}
                </div>
                <span class="card-badge-tr pill-tag pill-tag-sm pill-dark tabular">${isFav ? '<span style="color:#fb7185;">♥</span> ' : ''}×${cnt}</span>
                <span class="card-duration tabular">${formatDuration(item.duration)}</span>
              </div>
              <div class="card-body">
                <div class="card-title-sm line-clamp-2">${esc(item.title)}</div>
                <div class="card-meta-row">
                  <span class="truncate">${esc(item.channelName)}</span>
                  <span class="card-views tabular">${formatCompactViews(item.views)}</span>
                </div>
              </div>
            </div>
          </div>
        `;
      }
      return `
        <div data-detail-type="person" data-detail-id="${esc(item.id)}" class="card-frame rarity-${item.rarity}">
          <div class="card-inner">
            <div class="person-card-body">
              <span class="pill-tag pill-tag-sm ${RARITY_META[item.rarity].badgeClass}" style="position:absolute;top:6px;left:6px;">${item.rarity}</span>
              <span class="pill-tag pill-tag-sm tabular" style="position:absolute;top:6px;right:6px;background:var(--bg-subtle);color:var(--text-secondary);box-shadow:none;">${isFav ? '<span style="color:var(--accent-red);">♥</span> ' : ''}×${cnt}</span>
              <img ${mediaImgAttrs(state, { url: item.avatarUrl, candidates: item.avatarCandidates, kind: 'person', title: item.name })} alt="" loading="lazy" class="person-avatar-sm" />
              <div class="person-name-sm line-clamp-1">${esc(item.name)}</div>
              <div class="person-handle-sm truncate">@${esc(item.handle)}</div>
              <div class="person-followers-sm tabular">フォロワー ${formatCompactNum(item.followers)}</div>
            </div>
          </div>
        </div>
      `;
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
  const item = list.find((x) => x.id === id);
  if (!item || !(ownedMap[id] > 0)) return;

  state.detailItem = { type, id };
  const frame = document.getElementById('detail-frame');
  frame.className = `detail-frame-wrap card-frame card-frame-lg holo-tilt-card anim-flip rarity-${item.rarity}`;
  frame.style.transform = '';
  document.getElementById('detail-video-header').classList.toggle('hidden', !isVideo);
  document.getElementById('detail-person-header').classList.toggle('hidden', isVideo);
  document.getElementById('detail-person-stats').classList.toggle('hidden', isVideo);

  if (isVideo) {
    const tierDef = VIDEO_PACKS.find((p) => p.id === item.pack) || VIDEO_PACKS[0];
    const thumbEl = document.getElementById('detail-thumb');
    const cands = Array.isArray(item.thumbnailCandidates) && item.thumbnailCandidates.length ? item.thumbnailCandidates : [item.thumbnailUrl];
    const primary = cands[0] || item.thumbnailUrl;
    thumbEl.referrerPolicy = 'no-referrer';
    thumbEl.dataset.triedAuth = '';
    thumbEl.dataset.triedVideoToken = '';
    thumbEl.dataset.fallbackDone = '';
    thumbEl.dataset.candidateIdx = '0';
    thumbEl.dataset.candidates = JSON.stringify(cands);
    thumbEl.dataset.origSrc = primary;
    thumbEl.dataset.videoId = item.id;
    thumbEl.dataset.mediaTitle = item.title;
    thumbEl.dataset.mediaTag = item.rarity;
    thumbEl.src = state?.mediaLoader?.getCached?.(primary) || primary;

    const rEl = document.getElementById('detail-v-rarity');
    rEl.className = `pill-tag ${RARITY_META[item.rarity].badgeClass}`;
    rEl.textContent = item.rarity;
    document.getElementById('detail-v-tier').textContent = tierDef.name;

    const pBadge = PRIVACY_BADGE[item.privacy];
    const pEl = document.getElementById('detail-v-privacy');
    if (pBadge) {
      pEl.textContent = pBadge.label;
      pEl.className = `pill-tag ${pBadge.cls}`;
    } else {
      pEl.className = 'pill-tag hidden';
    }

    document.getElementById('detail-duration').textContent = formatDuration(item.duration);
    document.getElementById('detail-title').textContent = item.title;
    document.getElementById('detail-sub-left').textContent = `${item.channelName} (@${item.channelHandle})`;
    document.getElementById('detail-sub-right').textContent = `${(item.views || 0).toLocaleString('ja-JP')} 回再生`;
    document.getElementById('detail-link-label').textContent = '▶ PeerTubeで動画を見る ↗';
  } else {
    const catDef = PERSON_PACKS.find((p) => p.id === item.pack) || PERSON_PACKS[0];
    const avEl = document.getElementById('detail-avatar');
    const cands = Array.isArray(item.avatarCandidates) && item.avatarCandidates.length ? item.avatarCandidates : [item.avatarUrl];
    const primary = cands[0] || item.avatarUrl;
    avEl.referrerPolicy = 'no-referrer';
    avEl.dataset.triedAuth = '';
    avEl.dataset.triedVideoToken = '';
    avEl.dataset.fallbackDone = '';
    avEl.dataset.candidateIdx = '0';
    avEl.dataset.candidates = JSON.stringify(cands);
    avEl.dataset.origSrc = primary;
    avEl.dataset.videoId = '';
    avEl.dataset.mediaTitle = item.name;
    avEl.src = state?.mediaLoader?.getCached?.(primary) || primary;

    const rEl = document.getElementById('detail-p-rarity');
    rEl.className = `pill-tag ${RARITY_META[item.rarity].badgeClass}`;
    rEl.textContent = item.rarity;
    document.getElementById('detail-p-cat').textContent = catDef.name;
    document.getElementById('detail-title').textContent = item.name;
    document.getElementById('detail-sub-left').textContent = `@${item.handle}@${item.host}`;
    document.getElementById('detail-sub-right').textContent = '';
    document.getElementById('detail-p-followers').textContent = formatCompactNum(item.followers);
    document.getElementById('detail-p-views').textContent = formatCompactNum(item.totalViews);
    document.getElementById('detail-p-videos').textContent = `${item.videoCount}本`;
    document.getElementById('detail-link-label').textContent = '👤 PeerTubeチャンネルを開く ↗';
  }

  document.getElementById('detail-desc').textContent = item.description || '説明はありません。';
  document.getElementById('detail-no').textContent = `No.${String(item.no).padStart(3, '0')} / ${String(list.length).padStart(3, '0')}`;
  document.getElementById('detail-owned').textContent = `所持数: ${ownedMap[id]}`;
  document.getElementById('btn-detail-link').href = item.url;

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
              <img ${mediaImgAttrs(state, { url: item.thumbnailUrl, candidates: item.thumbnailCandidates, kind: 'video', title: item.title, tag: item.rarity, videoId: item.id })} alt="" class="card-thumb" />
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
