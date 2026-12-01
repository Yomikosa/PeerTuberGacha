/**
 * PeerTuberガチャ - アプリケーション状態管理・必須ログインゲート・スワイプ切替・イベント統合
 */

import {
  RARITY_ORDER,
  RARITY_META,
  PROMO_ELIGIBLE_RARITIES,
  PROMO_TRIGGER_RATE,
  PACK_UNLOCK_COST,
  MULTI_UNLOCK_COST,
  POINT_PULL_COSTS,
  ANIM_MODES,
  ACHIEVEMENTS
} from './constants.js';
import { classifyVideos, classifyPersons, drawOne, reconcileWeeklyRankings, buildVideoPacks } from './classifier.js';
import {
  normalizeHost,
  isValidHost,
  fetchInstanceConfig,
  performOAuthLogin,
  verifyTokenAndFetchUser,
  fetchInstanceCatalog,
  ProtectedMediaLoader
} from './peertubeApi.js';
import {
  createEmptySave,
  loadEncryptedSave,
  persistEncryptedSave,
  purgeLegacyPlaintextStorage,
  loadDevicePrefs,
  saveDevicePrefs,
  recordRecentLogin
} from './storage.js';
import { sfx } from './sfx.js';
import {
  COLLECTION_PAGE_SIZE,
  showToast,
  copyToClipboard,
  openModal,
  closeModal,
  setBannerStatus,
  getModeContext,
  getPackPool,
  updateSoundIcon,
  wipeAuthenticatedDom,
  renderGateRecentLogins,
  clearOverlayParticles,
  cancelPointsAbsorption,
  updateScrollFadeMask,
  syncAllGenreScrollFades,
  renderAllUI,
  renderCollection,
  renderAchievements,
  playGachaTheater,
  updateSingleRevealFavButton,
  buildDiscordShareText,
  openDetailModal,
  updateDetailActionButtons,
  renderNominationList,
  renderHistoryModal,
  renderWhoSearchResults,
  buildFallbackForImg
} from './ui.js';

const mediaLoader = new ProtectedMediaLoader();
let saveQueue = Promise.resolve();

const state = {
  mediaLoader,
  host: '',
  instanceInfo: null,
  authToken: null, // メモリ上のみ（localStorageには一切保存しない）
  authProfile: null, // /api/v1/users/me から取得した認証済みプロフィール（メモリ上のみ）
  authUser: null,
  gateAuthTab: 'password',
  modalAuthTab: 'password',
  localOnly: true,
  mode: 'video', // 'video' | 'person'
  activeTab: 'gacha',
  rawVideos: [],
  rawPersons: [],
  videoCategories: {},
  videoPacks: [],
  videos: [],
  persons: [],
  tierRanges: {},
  selectedVideoPack: 'all',
  selectedPersonPack: 'all',
  animModeIdx: 0,
  isAnimating: false,
  isConnecting: false,
  save: createEmptySave(),
  colOwn: 'owned',
  colFavOnly: false,
  colRarity: 'ALL',
  colPack: 'ALL',
  colSort: 'rank',
  colSearch: '',
  colPage: 1,
  colFilterOpen: false,
  achCat: 'all',
  lastReveal: null,
  detailItem: null,
  confirmCb: null
};

function saveCurrentProgress() {
  if (!state.host || !state.authProfile) return Promise.resolve();
  const host = state.host;
  const profile = state.authProfile;
  const snapshot = JSON.parse(JSON.stringify(state.save));
  saveQueue = saveQueue
    .then(() => persistEncryptedSave(host, profile, snapshot))
    .then((savedAt) => {
      if (savedAt && state.host === host) {
        state.save.lastSavedAt = savedAt;
      }
    })
    .catch(() => {});
  return saveQueue;
}

function showLoginGate() {
  document.getElementById('app').classList.add('hidden');
  document.getElementById('login-gate').classList.remove('hidden');
  const prefs = loadDevicePrefs();
  renderGateRecentLogins(prefs.recentLogins);
}

function showAppShell() {
  document.getElementById('login-gate').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
}

async function logoutToGate() {
  if (state.host && state.authProfile) {
    await saveCurrentProgress();
  }
  state.authToken = null;
  state.authProfile = null;
  state.authUser = null;
  state.host = '';
  state.instanceInfo = null;
  state.rawVideos = [];
  state.rawPersons = [];
  state.videoCategories = {};
  state.videoPacks = [];
  state.videos = [];
  state.persons = [];
  state.save = createEmptySave();
  state.lastReveal = null;
  state.detailItem = null;
  mediaLoader.revokeAll();
  wipeAuthenticatedDom();

  closeModal('instance-modal');
  closeModal('settings-modal');
  closeModal('detail-modal');
  closeModal('point-modal');
  closeModal('history-modal');
  closeModal('search-modal');
  closeModal('gacha-overlay');
  document.getElementById('gate-auth-user').value = '';
  document.getElementById('gate-auth-pass').value = '';
  document.getElementById('gate-auth-otp').value = '';
  document.getElementById('gate-auth-otp').classList.add('hidden');
  document.getElementById('gate-auth-token').value = '';
  document.getElementById('input-auth-user').value = '';
  document.getElementById('input-auth-pass').value = '';
  document.getElementById('input-auth-otp').value = '';
  document.getElementById('input-auth-otp').classList.add('hidden');
  document.getElementById('input-auth-token').value = '';
  setBannerStatus('gate-status', '', '');
  setBannerStatus('instance-status', '', '');

  document.title = 'PeerTubeガチャ｜接続して遊ぶ無料カードガチャ';
  showLoginGate();
  showToast('ログアウトしました（認証済みキャッシュを消去しました）');
}

function openConfirm(title, msg, onOk) {
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-msg').textContent = msg;
  state.confirmCb = onOk;
  openModal('confirm-modal');
}

function checkAchievements() {
  const newly = [];
  const today = new Date().toLocaleDateString('ja-JP');
  for (const a of ACHIEVEMENTS) {
    if (state.save.achievements[a.id]) continue;
    if (a.prog(state.save, state.videos, state.persons) >= a.max) {
      state.save.achievements[a.id] = today;
      state.save.points += a.reward;
      newly.push(a);
    }
  }
  if (newly.length) {
    saveCurrentProgress();
    sfx.playUnlock();
    const extra = newly.length > 1 ? ` ほか${newly.length - 1}件` : '';
    showToast(`実績解除「${newly[0].title}」 +${newly[0].reward}pt${extra}`);
  }
}

function switchMode(nextMode, swipeDirection = null) {
  if (state.mode === nextMode) return;
  sfx.playTap();
  state.mode = nextMode;
  state.colPack = 'ALL';
  state.colPage = 1;
  saveDevicePrefs({ lastMode: state.mode });
  renderAllUI(state);

  if (swipeDirection) {
    const wrap = document.getElementById('pack-3d-wrap');
    if (wrap) {
      wrap.classList.remove('anim-swipe-left', 'anim-swipe-right');
      void wrap.offsetWidth;
      wrap.classList.add(swipeDirection === 'left' ? 'anim-swipe-right' : 'anim-swipe-left');
    }
  }
}

async function applyConnectedInstance({ host, instanceInfo, token, authProfile, rawVideos, rawPersons, rawCategories = {} }) {
  if (state.host && state.host !== host) {
    mediaLoader.revokeAll();
  }
  state.host = host;
  state.instanceInfo = instanceInfo;
  state.authToken = token;
  state.authProfile = authProfile;
  state.authUser = authProfile.username;
  state.localOnly = true;
  state.rawVideos = rawVideos;
  state.rawPersons = rawPersons;
  state.videoCategories = rawCategories || {};

  const { save, tampered } = await loadEncryptedSave(host, authProfile);
  const hadPriorSnapshot = Boolean(save.rankSnapshot && save.rankSnapshot.checkedAt);

  const classifiedVideos = classifyVideos(rawVideos, state.videoCategories);
  const freshPersons = classifyPersons(rawPersons);
  const weekly = reconcileWeeklyRankings(
    classifiedVideos.videos,
    freshPersons,
    classifiedVideos.tierRanges,
    save.rankSnapshot
  );

  save.rankSnapshot = weekly.rankSnapshot;
  state.videos = weekly.videos;
  state.videoPacks = buildVideoPacks(weekly.videos, state.videoCategories);
  state.tierRanges = weekly.tierRanges;
  state.persons = weekly.persons;
  state.save = save;
  state.selectedVideoPack = 'all';
  state.selectedPersonPack = 'all';
  state.colPack = 'ALL';
  state.colPage = 1;

  await saveCurrentProgress();
  recordRecentLogin({ host, name: instanceInfo.name, username: authProfile.username });

  document.getElementById('input-instance-host').value = host;
  showAppShell();
  renderAllUI(state);

  if (tampered) {
    showToast('保存データの改ざんまたは破損を検出したため、記録を初期化しました');
  } else if (weekly.updated && hadPriorSnapshot) {
    showToast('1週間経過したため、最新データでランク設定を更新しました');
  }
}

/**
 * インスタンス接続＆必須ログイン共通フロー
 */
async function authenticateAndConnect({
  rawHost,
  localOnly,
  authTab,
  username,
  password,
  otp,
  rawToken,
  statusElId,
  buttonEl,
  otpInputEl,
  passInputEl,
  reuseCurrentAuth = false
}) {
  if (state.isConnecting) return false;
  const host = normalizeHost(rawHost);
  if (!isValidHost(host)) {
    setBannerStatus(statusElId, 'error', '有効な PeerTube インスタンス URL / ドメインを入力してください（例: tilvids.com）');
    return false;
  }

  state.isConnecting = true;
  const origBtnText = buttonEl.textContent;
  buttonEl.disabled = true;
  buttonEl.textContent = '接続・ログイン中...';

  try {
    let token = null;
    let authProfile = null;

    if (reuseCurrentAuth && state.host === host && state.authToken && state.authProfile) {
      token = state.authToken;
      authProfile = state.authProfile;
    } else if (authTab === 'password') {
      const u = String(username || '').trim();
      const p = String(password || '');
      if (!u || !p) {
        setBannerStatus(statusElId, 'error', 'ユーザー名（またはメールアドレス）とパスワードを入力してください。');
        return false;
      }
      setBannerStatus(statusElId, 'loading', `${host} にログイン認証中...`);
      try {
        token = await performOAuthLogin(host, u, p, otp);
        if (passInputEl) passInputEl.value = '';
        if (otpInputEl) {
          otpInputEl.value = '';
          otpInputEl.classList.add('hidden');
        }
        setBannerStatus(statusElId, 'loading', `${host} でアカウント認証と暗号鍵を検証中...`);
        authProfile = await verifyTokenAndFetchUser(host, token);
      } catch (authErr) {
        if (authErr.needsOtp && otpInputEl) {
          otpInputEl.classList.remove('hidden');
          otpInputEl.focus();
        }
        setBannerStatus(statusElId, 'error', authErr.message);
        return false;
      }
    } else {
      const cleanToken = String(rawToken || '').trim().replace(/^Bearer\s+/i, '');
      if (!cleanToken) {
        setBannerStatus(statusElId, 'error', 'Bearer アクセストークンを入力してください。');
        return false;
      }
      setBannerStatus(statusElId, 'loading', `${host} でアクセストークンを確認中...`);
      authProfile = await verifyTokenAndFetchUser(host, cleanToken);
      token = cleanToken;
    }

    setBannerStatus(statusElId, 'loading', `${host} のインスタンス情報（ロゴ・名称）を取得中...`);
    const instanceInfo = await fetchInstanceConfig(host, token);

    const { videos, persons, categories } = await fetchInstanceCatalog({
      host,
      localOnly: true,
      token,
      onProgress: (msg) => setBannerStatus(statusElId, 'loading', msg)
    });

    await applyConnectedInstance({
      host,
      instanceInfo,
      token,
      authProfile,
      rawVideos: videos,
      rawPersons: persons,
      rawCategories: categories || {}
    });

    setBannerStatus(
      statusElId,
      'success',
      `${instanceInfo.name} に接続完了！ 動画 ${videos.length}本 ／ 人物 ${persons.length}人`
    );
    showToast(`${instanceInfo.name}ガチャに接続！（動画${videos.length}本・人物${persons.length}人）`);
    return true;
  } catch (err) {
    setBannerStatus(statusElId, 'error', err.message || '接続に失敗しました');
    return false;
  } finally {
    state.isConnecting = false;
    buttonEl.disabled = false;
    buttonEl.textContent = origBtnText;
  }
}

async function runGacha(count, opts = {}) {
  const ctx = getModeContext(state);
  if (state.isAnimating || !ctx.list.length) {
    if (!ctx.list.length) showToast('このモードに排出可能なカードがありません');
    return;
  }

  sfx.init();
  cancelPointsAbsorption();
  clearOverlayParticles();
  state.isAnimating = true;

  try {
    const mode = state.mode;
    const rawPool = opts.useAll ? ctx.list : getPackPool(state, ctx.selectedPackId, mode);
    const pool = rawPool.length ? rawPool : ctx.list;
    const ownedMap = ctx.ownedMap;

    const results = [];
    let totalPts = 0;
    let totalMetric = 0;
    let bestIdx = RARITY_ORDER.length - 1;

    for (let i = 0; i < count; i++) {
      const item = drawOne(pool, ownedMap, opts);
      if (!item) continue;
      const prev = ownedMap[item.id] || 0;
      const isNew = prev === 0;
      ownedMap[item.id] = prev + 1;
      state.save.totalPulls += 1;

      const pt = isNew ? RARITY_META[item.rarity].ptNew : RARITY_META[item.rarity].ptDup;
      totalPts += pt;
      state.save.points += pt;
      totalMetric += mode === 'video' ? Number(item.views) || 0 : Number(item.followers) || 0;

      const rIdx = RARITY_ORDER.indexOf(item.rarity);
      if (rIdx >= 0 && rIdx < bestIdx) bestIdx = rIdx;

      results.push({ type: mode, item, isNew, pt });
      state.save.history.unshift({
        type: mode,
        id: item.id,
        title: mode === 'video' ? item.title : item.name,
        rarity: item.rarity,
        time: new Date().toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' })
      });
    }

    if (state.save.history.length > 100) {
      state.save.history = state.save.history.slice(0, 100);
    }

    // 10連自己ベスト判定
    let isNewBest = false;
    if (results.length >= 10) {
      if (mode === 'video') {
        if (totalMetric > (state.save.bestTenTotalVideo || 0)) {
          state.save.bestTenTotalVideo = totalMetric;
          isNewBest = true;
        }
      } else {
        if (totalMetric > (state.save.bestTenTotalPerson || 0)) {
          state.save.bestTenTotalPerson = totalMetric;
          isNewBest = true;
        }
      }
    }

    const bestRarity = RARITY_ORDER[bestIdx];
    const animMode = ANIM_MODES[state.animModeIdx].id;
    const triggerPromo =
      animMode !== 'skip' &&
      PROMO_ELIGIBLE_RARITIES.includes(bestRarity) &&
      Math.random() < PROMO_TRIGGER_RATE;
    if (triggerPromo) state.save.promoSeen = true;

    const newCount = results.filter((r) => r.isNew).length;
    state.lastReveal = { results, totalPts, totalMetric, newCount, bestRarity };

    checkAchievements();
    saveCurrentProgress();
    renderAllUI(state);

    const pointsBeforeGain = Math.max(0, state.save.points - totalPts);
    await playGachaTheater(state, {
      results,
      totalPts,
      pointsBeforeGain,
      bestRarity,
      animMode,
      triggerPromo,
      totalMetric,
      isNewBest
    });
  } finally {
    state.isAnimating = false;
  }
}

function selectPack(packId) {
  sfx.playTap();
  if (state.mode === 'video') state.selectedVideoPack = packId;
  else state.selectedPersonPack = packId;
  renderAllUI(state);
}

function promptUnlockPack(packId) {
  const ctx = getModeContext(state);
  const pack = ctx.packDefs.find((x) => x.id === packId);
  if (!pack) return;
  const pool = getPackPool(state, packId);
  if (!pool.length) {
    showToast('このパックに該当するカードがありません');
    return;
  }
  if (state.save.points < PACK_UNLOCK_COST) {
    showToast(`ポイントが足りません（${PACK_UNLOCK_COST}pt必要）`);
    return;
  }
  const sub = pack.sub ? `（${pack.sub}）` : '';
  openConfirm(
    `「${pack.name}」パックを解放`,
    `${PACK_UNLOCK_COST}pt で「${pack.name}パック${sub}」を永久解放しますか？解放後は何度でも無料で引けます。`,
    () => {
      state.save.points -= PACK_UNLOCK_COST;
      if (ctx.isVideo) {
        if (!state.save.unlockedVideoPacks.includes(packId)) state.save.unlockedVideoPacks.push(packId);
        state.selectedVideoPack = packId;
      } else {
        if (!state.save.unlockedPersonPacks.includes(packId)) state.save.unlockedPersonPacks.push(packId);
        state.selectedPersonPack = packId;
      }
      sfx.playUnlock();
      checkAchievements();
      saveCurrentProgress();
      renderAllUI(state);
      showToast(`「${pack.name}」パックを解放しました！`);
    }
  );
}

function nominateItem(id) {
  const ctx = getModeContext(state);
  const item = ctx.list.find((x) => x.id === id);
  if (!item) return;
  const cost = RARITY_META[item.rarity].nomCost;
  if (state.save.points < cost) {
    showToast(`ポイントが足りません（${cost}pt必要）`);
    return;
  }
  const title = ctx.isVideo ? item.title : item.name;
  openConfirm('指名交換の確認', `${cost}pt を使って「${title} (${item.rarity})」を直接獲得しますか？`, () => {
    state.save.points -= cost;
    ctx.ownedMap[item.id] = (ctx.ownedMap[item.id] || 0) + 1;
    state.save.nominationUsed = true;
    sfx.playUnlock();
    checkAchievements();
    saveCurrentProgress();
    renderAllUI(state);
    closeModal('point-modal');
    showToast('指名交換で獲得しました！');
  });
}

function promptResetSave() {
  const label = state.instanceInfo?.name || state.host;
  openConfirm('記録をリセット', `「${label}」の端末記録（ポイント・所持カード・実績）をすべて初期化しますか？`, () => {
    state.save = createEmptySave();
    saveCurrentProgress();
    renderAllUI(state);
    showToast('記録をリセットしました');
  });
}

function initPackSwipeGesture() {
  const swipeStage = document.getElementById('pack-swipe-stage');
  const packWrap = document.getElementById('pack-3d-wrap');
  const packBtn = document.getElementById('main-pack-btn');
  if (!swipeStage || !packWrap || !packBtn) return;

  let startX = 0;
  let startY = 0;
  let dragging = false;
  let movedHoriz = false;
  let lastDx = 0;
  let suppressClickUntil = 0;

  swipeStage.addEventListener('pointerdown', (e) => {
    // 矢印やモードチップのクリック時はスワイプ追跡しない
    if (e.target.closest('.pack-swipe-arrow') || e.target.closest('.pack-swipe-indicator')) return;
    startX = e.clientX;
    startY = e.clientY;
    dragging = true;
    movedHoriz = false;
    lastDx = 0;
  });

  swipeStage.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (!movedHoriz && Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) {
      movedHoriz = true;
    }
    if (movedHoriz) {
      lastDx = dx;
      packWrap.style.transition = 'none';
      packWrap.style.transform = `translateX(${dx * 0.48}px) rotate(${dx * 0.045}deg)`;
    }
  });

  const finishDrag = () => {
    if (!dragging) return;
    dragging = false;
    packWrap.style.transition = 'transform 0.22s ease';
    packWrap.style.transform = '';

    if (movedHoriz && Math.abs(lastDx) >= 42) {
      suppressClickUntil = Date.now() + 360;
      const nextMode = state.mode === 'video' ? 'person' : 'video';
      switchMode(nextMode, lastDx < 0 ? 'left' : 'right');
    } else if (movedHoriz) {
      suppressClickUntil = Date.now() + 200;
    }
    movedHoriz = false;
    lastDx = 0;
  };

  swipeStage.addEventListener('pointerup', finishDrag);
  swipeStage.addEventListener('pointercancel', finishDrag);
  swipeStage.addEventListener('pointerleave', finishDrag);

  packBtn.addEventListener('click', (e) => {
    if (Date.now() < suppressClickUntil) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    runGacha(1);
  });

  document.getElementById('btn-swipe-prev').addEventListener('click', () => {
    switchMode(state.mode === 'video' ? 'person' : 'video', 'right');
  });
  document.getElementById('btn-swipe-next').addEventListener('click', () => {
    switchMode(state.mode === 'video' ? 'person' : 'video', 'left');
  });
}

function initEvents() {
  // 1. 保護メディアエラー捕捉
  document.addEventListener(
    'error',
    (e) => {
      const target = e.target;
      if (target && target.tagName === 'IMG' && target.dataset.protectedMedia) {
        mediaLoader.handleImageError(target, state.authToken, () => buildFallbackForImg(target), state.host);
      }
    },
    true
  );

  // 2. 画面全体のカーソル位置に連動してカードが傾く（自動回転なし・カーソル発光なし）
  const getActiveTiltCard = () => {
    const detailModal = document.getElementById('detail-modal');
    if (detailModal && !detailModal.classList.contains('hidden')) {
      return detailModal.querySelector('.holo-tilt-card');
    }
    const overlay = document.getElementById('gacha-overlay');
    const singleStage = document.getElementById('overlay-single-stage');
    if (overlay && !overlay.classList.contains('hidden') && singleStage && !singleStage.classList.contains('hidden')) {
      return singleStage.querySelector('.holo-tilt-card');
    }
    return null;
  };

  window.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const card = getActiveTiltCard();
    if (!card) return;
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const rangeX = Math.max(rect.width * 0.9, window.innerWidth * 0.36);
    const rangeY = Math.max(rect.height * 0.9, window.innerHeight * 0.36);
    const tx = Math.max(-1, Math.min(1, (e.clientX - cx) / rangeX));
    const ty = Math.max(-1, Math.min(1, (e.clientY - cy) / rangeY));
    card.style.setProperty('--tilt-x', tx.toFixed(3));
    card.style.setProperty('--tilt-y', ty.toFixed(3));
    card.style.transform = `perspective(1050px) rotateY(${(tx * 12).toFixed(2)}deg) rotateX(${(-ty * 12).toFixed(2)}deg)`;
  });

  document.documentElement.addEventListener('pointerleave', () => {
    const card = getActiveTiltCard();
    if (!card) return;
    card.style.transform = '';
    card.style.removeProperty('--tilt-x');
    card.style.removeProperty('--tilt-y');
  });

  // 3. クリック委譲
  document.addEventListener('click', (e) => {
    // 10連裏面カードを手動タップで即めくる
    const flipBack = e.target.closest('.flip-face-back');
    if (flipBack) {
      const slot = flipBack.closest('.flip-slot');
      if (slot && !slot.classList.contains('is-revealed')) {
        slot.classList.add('is-revealed');
        sfx.playCardFlip(['SSR', 'UR', 'LR'].includes(slot.dataset.flipRarity));
      }
      return;
    }

    // 前回ログインしたインスタンスの選択（URL＆ユーザー名を入力してパスワード入力欄へ移動）
    const recentBtn = e.target.closest('[data-recent-host]');
    if (recentBtn) {
      document.getElementById('gate-host').value = recentBtn.dataset.recentHost || '';
      document.getElementById('gate-auth-user').value = recentBtn.dataset.recentUser || '';
      state.gateAuthTab = 'password';
      document.querySelectorAll('.gate-auth-tab').forEach((b) => b.classList.toggle('is-active', b.dataset.gateAuthTab === 'password'));
      document.getElementById('gate-auth-panel-password').classList.remove('hidden');
      document.getElementById('gate-auth-panel-token').classList.add('hidden');
      const passEl = document.getElementById('gate-auth-pass');
      passEl.value = '';
      passEl.focus();
      return;
    }

    // ログインゲートのクイック入力
    const gatePreset = e.target.closest('[data-gate-preset]');
    if (gatePreset) {
      const input = document.getElementById('gate-host');
      input.value = gatePreset.dataset.gatePreset;
      document.getElementById('gate-auth-user').focus();
      return;
    }

    // 図鑑ジャンル/パックピル選択
    const colPackBtn = e.target.closest('[data-col-pack]');
    if (colPackBtn) {
      sfx.playTap();
      state.colPack = colPackBtn.dataset.colPack;
      state.colPage = 1;
      renderCollection(state);
      return;
    }

    // 実績カテゴリ切替
    const achCatBtn = e.target.closest('[data-ach-cat]');
    if (achCatBtn) {
      sfx.playTap();
      state.achCat = achCatBtn.dataset.achCat;
      renderAchievements(state);
      return;
    }

    // 実績「称号にする」切替
    const titleBtn = e.target.closest('[data-equip-title]');
    if (titleBtn) {
      const achId = titleBtn.dataset.equipTitle;
      const ach = ACHIEVEMENTS.find((a) => a.id === achId);
      if (!ach || !state.save.achievements[achId]) return;
      sfx.playTap();
      if (state.save.activeTitle === achId) {
        state.save.activeTitle = '';
        showToast('称号を外しました');
      } else {
        state.save.activeTitle = achId;
        showToast(`称号を「${ach.title}」に設定しました`);
      }
      saveCurrentProgress();
      renderAchievements(state);
      return;
    }

    const detailEl = e.target.closest('[data-detail-type][data-detail-id]');
    if (detailEl) {
      openDetailModal(state, detailEl.dataset.detailType, detailEl.dataset.detailId);
      return;
    }

    const packSelectEl = e.target.closest('[data-pack-select]');
    if (packSelectEl) {
      selectPack(packSelectEl.dataset.packSelect);
      return;
    }

    const packUnlockEl = e.target.closest('[data-pack-unlock]');
    if (packUnlockEl) {
      promptUnlockPack(packUnlockEl.dataset.packUnlock);
      return;
    }

    const nomBtn = e.target.closest('[data-nominate-id]');
    if (nomBtn) {
      nominateItem(nomBtn.dataset.nominateId);
    }
  });

  // 4. ESCキー＆背景クリックでモーダルを閉じる
  const modalIds = [
    'confirm-modal',
    'detail-modal',
    'settings-modal',
    'point-modal',
    'history-modal',
    'search-modal',
    'instance-modal'
  ];

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    for (const id of modalIds) {
      const el = document.getElementById(id);
      if (el && !el.classList.contains('hidden')) {
        closeModal(id);
        return;
      }
    }
    const overlay = document.getElementById('gacha-overlay');
    if (overlay && !overlay.classList.contains('hidden') && !state.isAnimating) {
      closeModal('gacha-overlay');
    }
  });

  modalIds.forEach((id) => {
    document.getElementById(id).addEventListener('click', (e) => {
      if (e.target.id === id) closeModal(id);
    });
  });

  // 5. 初回ログインゲート
  document.querySelectorAll('.gate-auth-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.gateAuthTab = btn.dataset.gateAuthTab;
      document.querySelectorAll('.gate-auth-tab').forEach((b) => b.classList.toggle('is-active', b === btn));
      document.getElementById('gate-auth-panel-password').classList.toggle('hidden', state.gateAuthTab !== 'password');
      document.getElementById('gate-auth-panel-token').classList.toggle('hidden', state.gateAuthTab !== 'token');
    });
  });

  document.getElementById('gate-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    await authenticateAndConnect({
      rawHost: document.getElementById('gate-host').value,
      localOnly: true,
      authTab: state.gateAuthTab,
      username: document.getElementById('gate-auth-user').value,
      password: document.getElementById('gate-auth-pass').value,
      otp: document.getElementById('gate-auth-otp').value,
      rawToken: document.getElementById('gate-auth-token').value,
      statusElId: 'gate-status',
      buttonEl: document.getElementById('btn-gate-connect'),
      otpInputEl: document.getElementById('gate-auth-otp'),
      passInputEl: document.getElementById('gate-auth-pass'),
      reuseCurrentAuth: false
    });
  });

  // 6. トップナビ・モバイルボトムナビ・モード切替・ジャンル横スクロールフェード
  document.querySelectorAll('.top-nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx.playTap();
      const target = btn.dataset.tab;
      state.activeTab = target;
      ['gacha', 'collection', 'achievements'].forEach((t) => {
        document.getElementById(`tab-${t}`).classList.toggle('hidden', t !== target);
      });
      document.getElementById('bottom-dock-wrap').classList.toggle('hidden', target !== 'gacha');
      document.querySelectorAll('.top-nav-btn').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === target));
      window.scrollTo({ top: 0, behavior: 'instant' });
      syncAllGenreScrollFades();
    });
  });

  ['pack-pills', 'col-pack-pills'].forEach((id) => {
    const strip = document.getElementById(id);
    if (!strip) return;
    strip.addEventListener('scroll', () => updateScrollFadeMask(strip), { passive: true });
    strip.addEventListener(
      'wheel',
      (e) => {
        if (strip.scrollWidth <= strip.clientWidth) return;
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
          e.preventDefault();
          strip.scrollLeft += e.deltaY;
        }
      },
      { passive: false }
    );
  });
  window.addEventListener('resize', syncAllGenreScrollFades);

  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn.dataset.mode;
      if (!next || next === state.mode) return;
      switchMode(next, next === 'person' ? 'left' : 'right');
    });
  });

  // 7. パック左右スワイプ切替 & 3Dチルト
  initPackSwipeGesture();

  const packBtn = document.getElementById('main-pack-btn');
  packBtn.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    const rect = packBtn.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    packBtn.classList.remove('is-idle');
    packBtn.style.transform = `rotateY(${x * 22}deg) rotateX(${-y * 22}deg) scale(1.03)`;
  });
  packBtn.addEventListener('pointerleave', () => {
    packBtn.style.transform = '';
    packBtn.classList.add('is-idle');
  });

  // 8. ガチャ実行
  document.getElementById('btn-pull-1').addEventListener('click', () => runGacha(1));
  document.getElementById('btn-pull-10').addEventListener('click', () => {
    if (state.save.unlockedMulti) {
      runGacha(10);
      return;
    }
    if (state.save.points < MULTI_UNLOCK_COST) {
      showToast(`ポイントが足りません（${MULTI_UNLOCK_COST}pt必要）`);
      return;
    }
    openConfirm(
      '10連ガチャを解放',
      `${MULTI_UNLOCK_COST}pt で10連ガチャを永久解放しますか？一度解放すれば動画・人物どちらもずっと無料で引けます！`,
      () => {
        state.save.points -= MULTI_UNLOCK_COST;
        state.save.unlockedMulti = true;
        sfx.playUnlock();
        checkAchievements();
        saveCurrentProgress();
        renderAllUI(state);
        showToast('10連ガチャを解放しました！');
      }
    );
  });

  // 9. シアターオーバーレイ操作（右上✕・もう1回・もう10連・お気に入り・Discord共有）
  document.getElementById('btn-overlay-close-top').addEventListener('click', (e) => {
    e.stopPropagation();
    closeModal('gacha-overlay');
  });
  document.getElementById('btn-overlay-again-1').addEventListener('click', (e) => {
    e.stopPropagation();
    runGacha(1);
  });
  document.getElementById('btn-overlay-again-10').addEventListener('click', (e) => {
    e.stopPropagation();
    runGacha(10);
  });

  document.getElementById('btn-single-fav').addEventListener('click', () => {
    const res = state.lastReveal && state.lastReveal.results.length === 1 ? state.lastReveal.results[0] : null;
    if (!res) return;
    const favMap = res.type === 'video' ? state.save.favVideos : state.save.favPersons;
    if (favMap[res.item.id]) delete favMap[res.item.id];
    else favMap[res.item.id] = true;
    sfx.playTap();
    checkAchievements();
    saveCurrentProgress();
    updateSingleRevealFavButton(state);
    renderCollection(state);
  });

  document.getElementById('btn-share-discord-1').addEventListener('click', async () => {
    const res = state.lastReveal && state.lastReveal.results.length === 1 ? state.lastReveal.results[0] : null;
    if (!res) return;
    const text = buildDiscordShareText(state, { type: res.type, item: res.item });
    await copyToClipboard(text);
    showToast('Discord用の共有文をコピーしました！');
  });

  document.getElementById('btn-share-discord-10').addEventListener('click', async () => {
    if (!state.lastReveal || !state.lastReveal.results.length) return;
    const text = buildDiscordShareText(state, state.lastReveal);
    await copyToClipboard(text);
    showToast('Discord用の10連共有文をコピーしました！');
  });

  // 10. 演出速度＆サウンドSVGトグル
  document.getElementById('btn-anim-mode').addEventListener('click', () => {
    sfx.playTap();
    state.animModeIdx = (state.animModeIdx + 1) % ANIM_MODES.length;
    document.getElementById('anim-mode-text').textContent = ANIM_MODES[state.animModeIdx].label;
    saveDevicePrefs({ animModeIdx: state.animModeIdx });
  });
  updateSoundIcon(sfx.enabled);
  document.getElementById('btn-sound-toggle').addEventListener('click', () => {
    const on = sfx.toggle();
    updateSoundIcon(on);
  });

  // 11. ポイントモーダル
  const openPointModal = () => {
    const modeLabel = state.mode === 'video' ? '動画' : '人物';
    document.getElementById('point-modal-title').textContent = `ポイントで引く・指名交換（${modeLabel}）`;
    document.getElementById('point-modal-balance').textContent = state.save.points.toLocaleString('ja-JP');
    document.getElementById('nomination-search').value = '';
    renderNominationList(state, '');
    openModal('point-modal');
  };
  document.getElementById('btn-open-point-gacha').addEventListener('click', openPointModal);
  document.getElementById('btn-header-pt').addEventListener('click', openPointModal);
  document.getElementById('btn-close-point').addEventListener('click', () => closeModal('point-modal'));
  document.getElementById('nomination-search').addEventListener('input', (e) => renderNominationList(state, e.target.value));

  document.querySelectorAll('.pt-pull-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const type = btn.dataset.ptPull;
      const cost = POINT_PULL_COSTS[type];
      if (state.save.points < cost) {
        showToast(`ポイントが足りません（${cost}pt必要）`);
        return;
      }
      const ctx = getModeContext(state);
      if (type === 'new' && ctx.list.every((x) => (ctx.ownedMap[x.id] || 0) > 0)) {
        showToast('すでにコンプリート済みです！');
        return;
      }
      state.save.points -= cost;
      saveCurrentProgress();
      closeModal('point-modal');
      runGacha(1, { useAll: true, onlyNew: type === 'new', minRarity: type === 'new' ? null : type });
    });
  });

  // 12. 詳細モーダル
  document.querySelectorAll('.btn-close-detail').forEach((b) => b.addEventListener('click', () => closeModal('detail-modal')));
  document.getElementById('btn-detail-fav').addEventListener('click', () => {
    if (!state.detailItem) return;
    const { type, id } = state.detailItem;
    const favMap = type === 'video' ? state.save.favVideos : state.save.favPersons;
    if (favMap[id]) delete favMap[id];
    else favMap[id] = true;
    checkAchievements();
    saveCurrentProgress();
    updateDetailActionButtons(state);
    updateSingleRevealFavButton(state);
    renderCollection(state);
  });
  document.getElementById('btn-detail-share').addEventListener('click', async () => {
    if (!state.detailItem) return;
    const { type, id } = state.detailItem;
    const item = (type === 'video' ? state.videos : state.persons).find((x) => x.id === id);
    if (!item) return;
    const text = buildDiscordShareText(state, { type, item });
    await copyToClipboard(text);
    showToast('Discord用の共有文をコピーしました！');
  });

  // 13. 図鑑フィルタ・絞り込み・ページング
  document.getElementById('btn-col-search-focus').addEventListener('click', () => {
    document.getElementById('col-search-input').focus();
  });
  document.querySelectorAll('.col-own-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.colOwn = btn.dataset.own;
      state.colPage = 1;
      document.querySelectorAll('.col-own-btn').forEach((b) => b.classList.toggle('is-active', b === btn));
      renderCollection(state);
    });
  });
  document.getElementById('btn-col-filter-toggle').addEventListener('click', (e) => {
    state.colFilterOpen = !state.colFilterOpen;
    e.currentTarget.classList.toggle('is-active', state.colFilterOpen);
    document.getElementById('col-filter-drawer').classList.toggle('hidden', !state.colFilterOpen);
  });
  document.getElementById('btn-col-fav-only').addEventListener('click', (e) => {
    state.colFavOnly = !state.colFavOnly;
    state.colPage = 1;
    e.currentTarget.classList.toggle('is-active', state.colFavOnly);
    renderCollection(state);
  });
  document.getElementById('col-rarity-filter').addEventListener('change', (e) => {
    state.colRarity = e.target.value;
    state.colPage = 1;
    renderCollection(state);
  });
  document.getElementById('col-sort').addEventListener('change', (e) => {
    state.colSort = e.target.value;
    state.colPage = 1;
    renderCollection(state);
  });
  document.getElementById('col-search-input').addEventListener('input', (e) => {
    state.colSearch = e.target.value;
    state.colPage = 1;
    renderCollection(state);
  });

  const getCollectionTotalPages = () => {
    const ctx = getModeContext(state);
    const scoped = state.colPack === 'ALL' ? ctx.list : ctx.list.filter((i) => i.pack === state.colPack);
    const q = state.colSearch.trim().toLowerCase();
    const count = scoped.filter((item) => {
      if (state.colOwn === 'owned' && !(ctx.ownedMap[item.id] > 0)) return false;
      if (state.colFavOnly && !ctx.favMap[item.id]) return false;
      if (state.colRarity !== 'ALL' && item.rarity !== state.colRarity) return false;
      if (ctx.isVideo) {
        if (q && !item.title.toLowerCase().includes(q) && !item.channelName.toLowerCase().includes(q)) return false;
      } else {
        if (q && !item.name.toLowerCase().includes(q) && !item.handle.toLowerCase().includes(q)) return false;
      }
      return true;
    }).length;
    return Math.max(1, Math.ceil(count / COLLECTION_PAGE_SIZE));
  };

  document.getElementById('btn-page-first').addEventListener('click', () => {
    state.colPage = 1;
    renderCollection(state);
  });
  document.getElementById('btn-page-prev').addEventListener('click', () => {
    state.colPage = Math.max(1, state.colPage - 1);
    renderCollection(state);
  });
  document.getElementById('btn-page-next').addEventListener('click', () => {
    state.colPage = Math.min(getCollectionTotalPages(), state.colPage + 1);
    renderCollection(state);
  });
  document.getElementById('btn-page-last').addEventListener('click', () => {
    state.colPage = getCollectionTotalPages();
    renderCollection(state);
  });

  // 14. 履歴・検索・設定モーダル（接続設定・切替 / 記録をリセット）
  const openInstanceModal = () => {
    setBannerStatus('instance-status', '', '');
    openModal('instance-modal');
  };

  document.getElementById('btn-open-history').addEventListener('click', () => renderHistoryModal(state));
  document.getElementById('btn-close-history').addEventListener('click', () => closeModal('history-modal'));

  document.getElementById('footer-btn-search').addEventListener('click', () => {
    document.getElementById('who-search-input').value = '';
    renderWhoSearchResults(state, '');
    openModal('search-modal');
  });
  document.getElementById('btn-close-search').addEventListener('click', () => closeModal('search-modal'));
  document.getElementById('who-search-input').addEventListener('input', (e) => renderWhoSearchResults(state, e.target.value));

  document.getElementById('footer-btn-settings').addEventListener('click', () => openModal('settings-modal'));
  document.getElementById('btn-close-settings').addEventListener('click', () => closeModal('settings-modal'));
  document.getElementById('btn-settings-instance').addEventListener('click', () => {
    closeModal('settings-modal');
    openInstanceModal();
  });
  document.getElementById('btn-settings-reset').addEventListener('click', () => {
    closeModal('settings-modal');
    promptResetSave();
  });

  // 15. インスタンス設定・切替・ログアウトモーダル
  document.getElementById('btn-open-instance').addEventListener('click', openInstanceModal);
  document.getElementById('btn-close-instance').addEventListener('click', () => closeModal('instance-modal'));

  document.querySelectorAll('.auth-tab-btn:not(.gate-auth-tab)').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.modalAuthTab = btn.dataset.authTab;
      document.querySelectorAll('.auth-tab-btn:not(.gate-auth-tab)').forEach((b) => b.classList.toggle('is-active', b === btn));
      document.getElementById('auth-panel-password').classList.toggle('hidden', state.modalAuthTab !== 'password');
      document.getElementById('auth-panel-token').classList.toggle('hidden', state.modalAuthTab !== 'token');
    });
  });

  document.getElementById('btn-resync-current').addEventListener('click', async () => {
    const ok = await authenticateAndConnect({
      rawHost: state.host,
      localOnly: true,
      authTab: state.modalAuthTab,
      statusElId: 'instance-status',
      buttonEl: document.getElementById('btn-resync-current'),
      reuseCurrentAuth: true
    });
    if (ok) setTimeout(() => closeModal('instance-modal'), 750);
  });

  document.getElementById('btn-fetch-instance').addEventListener('click', async () => {
    const targetHost = normalizeHost(document.getElementById('input-instance-host').value);
    const sameHostNoNewCreds =
      targetHost === state.host &&
      !document.getElementById('input-auth-user').value.trim() &&
      !document.getElementById('input-auth-pass').value &&
      !document.getElementById('input-auth-token').value.trim();

    const ok = await authenticateAndConnect({
      rawHost: targetHost,
      localOnly: true,
      authTab: state.modalAuthTab,
      username: document.getElementById('input-auth-user').value,
      password: document.getElementById('input-auth-pass').value,
      otp: document.getElementById('input-auth-otp').value,
      rawToken: document.getElementById('input-auth-token').value,
      statusElId: 'instance-status',
      buttonEl: document.getElementById('btn-fetch-instance'),
      otpInputEl: document.getElementById('input-auth-otp'),
      passInputEl: document.getElementById('input-auth-pass'),
      reuseCurrentAuth: sameHostNoNewCreds
    });
    if (ok) setTimeout(() => closeModal('instance-modal'), 800);
  });

  document.querySelectorAll('.preset-host-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('input-instance-host').value = btn.dataset.preset;
      document.getElementById('input-auth-user').focus();
    });
  });

  document.getElementById('btn-logout-auth').addEventListener('click', () => {
    logoutToGate();
  });

  // 16. 確認モーダル
  document.getElementById('btn-confirm-cancel').addEventListener('click', () => closeModal('confirm-modal'));
  document.getElementById('btn-confirm-ok').addEventListener('click', () => {
    const cb = state.confirmCb;
    state.confirmCb = null;
    closeModal('confirm-modal');
    if (cb) cb();
  });
}

// 起動：旧平文ストレージを完全消去し、必須ログインゲートから開始
window.addEventListener('DOMContentLoaded', () => {
  purgeLegacyPlaintextStorage();
  const prefs = loadDevicePrefs();
  state.animModeIdx = Math.min(Math.max(0, prefs.animModeIdx || 0), ANIM_MODES.length - 1);
  state.mode = prefs.lastMode || 'video';
  state.localOnly = true;
  document.getElementById('anim-mode-text').textContent = ANIM_MODES[state.animModeIdx].label;

  initEvents();
  showLoginGate();
});
