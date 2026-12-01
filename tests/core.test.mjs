import test from 'node:test';
import assert from 'node:assert/strict';

import { RARITY_ORDER, ANIM_MODES } from '../js/constants.js';
import {
  buildRaritySlots,
  classifyVideos,
  classifyPersons,
  drawOne,
  reconcileWeeklyRankings,
  RANK_UPDATE_INTERVAL_MS
} from '../js/classifier.js';
import {
  createEmptySave,
  loadEncryptedSave,
  persistEncryptedSave,
  clearEncryptedSave,
  purgeLegacyPlaintextStorage,
  loadDevicePrefs,
  saveDevicePrefs,
  recordRecentLogin
} from '../js/storage.js';
import {
  normalizeHost,
  isValidHost,
  extractVideoThumbCandidates,
  fetchInstanceConfig,
  performOAuthLogin,
  verifyTokenAndFetchUser,
  fetchInstanceCatalog,
  ProtectedMediaLoader
} from '../js/peertubeApi.js';

function makeSampleVideos(count = 40) {
  const sampleCats = [
    { categoryId: 1, categoryLabel: 'Music' },
    { categoryId: 7, categoryLabel: 'Gaming' },
    { categoryId: 15, categoryLabel: 'Science & Technology' },
    { categoryId: 99, categoryLabel: 'Custom Indie' },
    { categoryId: null, categoryLabel: '' }
  ];
  return Array.from({ length: count }, (_, i) => {
    const c = sampleCats[i % sampleCats.length];
    return {
      id: `vid-${i + 1}`,
      title: `Sample Video ${i + 1}`,
      channelName: `Channel ${(i % 5) + 1}`,
      channelHandle: `ch_${(i % 5) + 1}`,
      host: 'tube.example',
      views: (count - i) * 1000,
      likes: (count - i) * 20,
      duration: 180 + i * 10,
      privacy: i % 10 === 0 ? 4 : 1,
      categoryId: c.categoryId,
      categoryLabel: c.categoryLabel
    };
  });
}

function makeSamplePersons(count = 30) {
  const cats = ['tech', 'ent', 'game', 'music', 'rookie'];
  return Array.from({ length: count }, (_, i) => ({
    id: `ch_${i + 1}@tube.example`,
    name: `Creator ${i + 1}`,
    handle: `ch_${i + 1}`,
    host: 'tube.example',
    followers: (count - i) * 300,
    totalViews: (count - i) * 8000,
    videoCount: 5 + i,
    category: cats[i % cats.length]
  }));
}

function makeMemoryStorage() {
  const map = new Map();
  return {
    get length() {
      return map.size;
    },
    key: (i) => Array.from(map.keys())[i] ?? null,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    entries: () => Array.from(map.entries())
  };
}

test('buildRaritySlots handles small and large instances cleanly', () => {
  assert.deepEqual(buildRaritySlots(0), []);
  assert.deepEqual(buildRaritySlots(1), ['LR']);
  assert.deepEqual(buildRaritySlots(2), ['LR', 'R']);
  assert.deepEqual(buildRaritySlots(3), ['LR', 'SR', 'N']);
  assert.deepEqual(buildRaritySlots(4), ['LR', 'SSR', 'R', 'N']);
  assert.deepEqual(buildRaritySlots(5), ['LR', 'UR', 'SSR', 'R', 'N']);

  for (const n of [6, 10, 25, 40, 150, 300]) {
    const slots = buildRaritySlots(n);
    assert.equal(slots.length, n);
    for (const r of RARITY_ORDER) {
      assert.ok(slots.includes(r), `n=${n} should include rarity ${r}`);
    }
  }
});

test('classifyVideos builds PeerTube genre packs (standard, custom, uncategorized) and respects views+likes ranking', () => {
  const { videos, videoPacks } = classifyVideos(makeSampleVideos(40), { 99: 'Custom Indie' });
  assert.equal(videos.length, 40);
  assert.equal(videos[0].rarity, 'LR');
  assert.equal(videos[0].no, 1);

  assert.deepEqual(
    videoPacks.map((p) => p.id),
    ['all', 'cat_1', 'cat_7', 'cat_15', 'cat_99', 'cat_other']
  );
  assert.equal(videoPacks.find((p) => p.id === 'cat_1').name, '音楽');
  assert.equal(videoPacks.find((p) => p.id === 'cat_7').name, 'ゲーム');
  assert.equal(videoPacks.find((p) => p.id === 'cat_15').name, '科学・技術');
  assert.equal(videoPacks.find((p) => p.id === 'cat_99').name, 'Custom Indie');
  assert.equal(videoPacks.find((p) => p.id === 'cat_other').name, 'その他');

  for (const key of ['cat_1', 'cat_7', 'cat_15', 'cat_99', 'cat_other']) {
    assert.equal(videos.filter((v) => v.pack === key).length, 8);
  }

  // Verify 3 animation modes: 全部見る / SR以上だけ / とばす
  assert.deepEqual(
    ANIM_MODES.map((m) => m.id),
    ['all', 'sr_plus', 'skip']
  );
});

test('classifyPersons scores followers/views/videoCount and assigns categories', () => {
  const persons = classifyPersons(makeSamplePersons(30));
  assert.equal(persons.length, 30);
  assert.equal(persons[0].rarity, 'LR');
  const packSet = new Set(persons.map((p) => p.pack));
  for (const cat of ['tech', 'ent', 'game', 'music', 'rookie']) {
    assert.ok(packSet.has(cat));
  }
});

test('drawOne enforces onlyNew and minRarity guarantees', () => {
  const { videos } = classifyVideos(makeSampleVideos(40));
  const owned = {};
  videos.slice(0, 39).forEach((v) => {
    owned[v.id] = 1;
  });

  const pickedNew = drawOne(videos, owned, { onlyNew: true });
  assert.equal(pickedNew.id, videos[39].id);

  for (let i = 0; i < 30; i++) {
    const pickedHigh = drawOne(videos, {}, { minRarity: 'UR' });
    assert.ok(['LR', 'UR'].includes(pickedHigh.rarity));
  }
});

test('login-bound AES-256-GCM vault encrypts all play data, blocks unauthenticated reads, detects tampering, and scrubs legacy plaintext', async () => {
  const store = makeMemoryStorage();
  const aliceProfile = {
    username: 'alice',
    userId: '101',
    email: 'alice@tube.example',
    createdAt: '2024-01-01T00:00:00Z',
    accountId: '202',
    keyMaterial: 'tube.example|101|alice|alice@tube.example|2024-01-01T00:00:00Z|202'
  };
  const bobProfile = {
    username: 'bob',
    userId: '101', // Even with same userId, different email/createdAt cannot decrypt!
    email: 'bob@tube.example',
    createdAt: '2024-02-02T00:00:00Z',
    accountId: '203',
    keyMaterial: 'tube.example|101|bob|bob@tube.example|2024-02-02T00:00:00Z|203'
  };

  const save = createEmptySave();
  save.points = 420;
  save.totalPulls = 15;
  save.unlockedMulti = true;
  save.ownedVideos = { 'secret-internal-vid': 3 };
  save.history = [{ type: 'video', id: 'secret-internal-vid', title: 'Login-Only Secret Video', rarity: 'UR', time: '12:00' }];

  const savedAt = await persistEncryptedSave('tube.example', aliceProfile, save, store);
  assert.ok(savedAt);

  // Verify ZERO plaintext leaks in storage keys or values
  const entries = store.entries();
  assert.equal(entries.length, 1);
  const [vaultKey, vaultVal] = entries[0];
  assert.ok(vaultKey.startsWith('ptg_vault_v1_'));
  assert.equal(vaultKey.includes('tube.example'), false);
  assert.equal(vaultKey.includes('alice'), false);
  assert.ok(vaultVal.startsWith('PTGV1.'));
  assert.equal(vaultVal.includes('Login-Only Secret Video'), false);
  assert.equal(vaultVal.includes('secret-internal-vid'), false);
  assert.equal(vaultVal.includes('420'), false);

  // Legitimate authenticated user can decrypt
  const { save: loaded, tampered } = await loadEncryptedSave('tube.example', aliceProfile, store);
  assert.equal(tampered, false);
  assert.equal(loaded.points, 420);
  assert.equal(loaded.totalPulls, 15);
  assert.equal(loaded.ownedVideos['secret-internal-vid'], 3);
  assert.equal(loaded.lastSavedAt, savedAt);

  // Different / unauthenticated profile CANNOT decrypt and triggers tamper rejection
  const wrongUserStore = makeMemoryStorage();
  wrongUserStore.setItem(vaultKey, vaultVal);
  const wrongRes = await loadEncryptedSave('tube.example', bobProfile, wrongUserStore);
  assert.equal(wrongRes.tampered, true);
  assert.equal(wrongRes.save.points, 0);

  // 1-char tampering in ciphertext is immediately detected and wiped
  const tamperedChar = vaultVal.endsWith('A') ? 'B' : 'A';
  store.setItem(vaultKey, vaultVal.slice(0, -1) + tamperedChar);
  const tamperRes = await loadEncryptedSave('tube.example', aliceProfile, store);
  assert.equal(tamperRes.tampered, true);
  assert.equal(tamperRes.save.points, 0);
  assert.equal(store.getItem(vaultKey), null);

  // Legacy plaintext storage keys are completely purged
  store.setItem('ptg_save_tube.example', '{"points":999999}');
  store.setItem('ptg3_data_tube.example', '{"points":999999}');
  store.setItem('ptg_instance_index_v1', '{}');
  store.setItem('ptg_enc_catalog_v1_tube.example', 'PTGC1-abc');
  purgeLegacyPlaintextStorage(store);
  assert.equal(store.getItem('ptg_save_tube.example'), null);
  assert.equal(store.getItem('ptg3_data_tube.example'), null);
  assert.equal(store.getItem('ptg_instance_index_v1'), null);
  assert.equal(store.getItem('ptg_enc_catalog_v1_tube.example'), null);

  // Device prefs only store non-sensitive UI settings & recent login hints (never passwords/tokens/localOnly toggle)
  saveDevicePrefs({ animModeIdx: 1, lastMode: 'person', localOnly: false }, store);
  recordRecentLogin({ host: 'Tube.Example', name: 'TubeEx', username: 'alice', password: 'secret', token: 'tok' }, store);
  recordRecentLogin({ host: 'tilvids.com', name: 'TILvids', username: 'bob' }, store);
  recordRecentLogin({ host: 'makertube.net', name: 'MakerTube', username: 'carol' }, store);
  recordRecentLogin({ host: 'tube.example', name: 'TubeEx Updated', username: 'alice' }, store);
  recordRecentLogin({ host: 'framatube.org', name: 'FramaTube', username: 'dave' }, store);

  const prefs = loadDevicePrefs(store);
  assert.equal(prefs.animModeIdx, 1);
  assert.equal(prefs.lastMode, 'person');
  assert.equal(prefs.localOnly, undefined);
  assert.equal(prefs.recentLogins.length, 3);
  assert.deepEqual(prefs.recentLogins[0], { host: 'framatube.org', name: 'FramaTube', username: 'dave' });
  assert.deepEqual(prefs.recentLogins[1], { host: 'tube.example', name: 'TubeEx Updated', username: 'alice' });
  assert.deepEqual(prefs.recentLogins[2], { host: 'makertube.net', name: 'MakerTube', username: 'carol' });
  const rawPrefsStr = store.getItem('ptg_device_prefs_v2') || '';
  assert.equal(rawPrefsStr.includes('secret'), false);
  assert.equal(rawPrefsStr.includes('tok'), false);

  await clearEncryptedSave('tube.example', aliceProfile, store);
});

test('reconcileWeeklyRankings checks and refreshes rankings once every 7 days while locking ranks within the week', () => {
  const day0 = Date.parse('2026-01-01T00:00:00Z');
  const vRawInitial = makeSampleVideos(12);
  const pRawInitial = makeSamplePersons(12);
  const c1 = classifyVideos(vRawInitial);
  const p1 = classifyPersons(pRawInitial);

  // Initial run builds snapshot and marks updated=true
  const first = reconcileWeeklyRankings(c1.videos, p1, c1.tierRanges, null, day0);
  assert.equal(first.updated, true);
  assert.equal(first.rankSnapshot.checkedAt, '2026-01-01T00:00:00.000Z');
  assert.equal(first.videos[0].id, 'vid-1');
  assert.equal(first.videos[0].rarity, 'LR');
  assert.equal(first.persons[0].id, 'ch_1@tube.example');
  assert.equal(first.persons[0].rarity, 'LR');

  // Invert view & follower counts completely so vid-12 / ch_12 become #1 in live data
  const vRawFlipped = vRawInitial.map((v, idx) => ({ ...v, views: (idx + 1) * 50000, likes: (idx + 1) * 500 }));
  const pRawFlipped = pRawInitial.map((p, idx) => ({ ...p, followers: (idx + 1) * 5000, totalViews: (idx + 1) * 100000 }));
  const c2 = classifyVideos(vRawFlipped);
  const p2 = classifyPersons(pRawFlipped);
  assert.equal(c2.videos[0].id, 'vid-12');

  // Within 7 days (+3 days): rankings remain locked to weekly snapshot
  const day3 = day0 + 3 * 24 * 60 * 60 * 1000;
  const midWeek = reconcileWeeklyRankings(c2.videos, p2, c2.tierRanges, first.rankSnapshot, day3);
  assert.equal(midWeek.updated, false);
  assert.equal(midWeek.videos[0].id, 'vid-1');
  assert.equal(midWeek.videos[0].rarity, 'LR');
  assert.equal(midWeek.persons[0].id, 'ch_1@tube.example');
  assert.equal(midWeek.persons[0].rarity, 'LR');
  assert.deepEqual(midWeek.tierRanges, c1.tierRanges);

  // At/after 7 days: rankings refresh to latest live standings
  const day7 = day0 + RANK_UPDATE_INTERVAL_MS;
  const refreshed = reconcileWeeklyRankings(c2.videos, p2, c2.tierRanges, first.rankSnapshot, day7);
  assert.equal(refreshed.updated, true);
  assert.equal(refreshed.rankSnapshot.checkedAt, '2026-01-08T00:00:00.000Z');
  assert.equal(refreshed.videos[0].id, 'vid-12');
  assert.equal(refreshed.videos[0].rarity, 'LR');
  assert.equal(refreshed.persons[0].id, 'ch_12@tube.example');
  assert.equal(refreshed.persons[0].rarity, 'LR');
});

test('fetchInstanceConfig extracts official instance name and ordered logo candidates', async () => {
  const mockFetch = async (url) => {
    assert.equal(url, 'https://tilvids.com/api/v1/config');
    return {
      ok: true,
      json: async () => ({
        instance: {
          name: 'TILvids',
          shortDescription: 'Edutainment PeerTube',
          avatars: [
            { width: 48, path: '/lazy-static/avatars/logo-48.png' },
            { width: 120, path: '/lazy-static/avatars/logo-120.png' }
          ]
        }
      })
    };
  };

  const info = await fetchInstanceConfig('tilvids.com', 'tok123', mockFetch);
  assert.equal(info.name, 'TILvids');
  assert.equal(info.logoUrl, 'https://tilvids.com/lazy-static/avatars/logo-120.png');
  assert.ok(info.logoCandidates.includes('https://tilvids.com/client/assets/images/favicon.png'));
  assert.ok(info.logoCandidates.includes('https://tilvids.com/client/assets/images/logo.svg'));
});

test('mandatory authentication enforcement, OAuth 2FA detection, and multi-source dedup', async () => {
  assert.equal(normalizeHost('https://TilVids.com/videos/trending'), 'tilvids.com');
  assert.equal(isValidHost('tilvids.com'), true);
  assert.equal(isValidHost('invalid host'), false);

  // Reject unauthenticated catalog fetch
  await assert.rejects(() => fetchInstanceCatalog({ host: 'tube.example', token: null }), /ログインが必要/);

  // Token verification rejects 401
  await assert.rejects(
    () =>
      verifyTokenAndFetchUser('tube.example', 'bad-token', async () => ({
        ok: false,
        status: 401
      })),
    /認証に失敗しました/
  );

  // OAuth 2FA detection
  const mockFetch2FA = async (url) => {
    if (url.endsWith('/oauth-clients/local')) {
      return { ok: true, json: async () => ({ client_id: 'cid', client_secret: 'csec' }) };
    }
    return {
      ok: false,
      status: 401,
      headers: new Headers({ 'x-peertube-otp': 'required; app' }),
      json: async () => ({ code: 'missing_two_factor', error_description: 'Missing two factor' })
    };
  };
  await assert.rejects(
    () => performOAuthLogin('example.org', 'alice', 'secret', '', mockFetch2FA),
    (err) => err.needsOtp === true
  );

  // Multi-source fetch deduplicates UUIDs, excludes unlisted(2)/private(3)/password(5), never calls /users/me/videos, and filters remote hosts
  let calledMeVideos = false;
  const mockFetchCatalog = async (url, init) => {
    assert.equal(init.headers.Authorization, 'Bearer tok123');
    if (url.includes('/users/me/videos')) {
      calledMeVideos = true;
      return { ok: true, json: async () => ({ data: [] }) };
    }
    if (url.includes('/api/v1/videos/categories')) {
      return {
        ok: true,
        json: async () => ({ '1': 'Music', '7': 'Gaming', '15': 'Science & Technology' })
      };
    }
    if (url.includes('/api/v1/videos')) {
      return {
        ok: true,
        json: async () => ({
          data: [
            {
              uuid: 'pub-1',
              name: 'Local Public Video',
              views: 200,
              likes: 12,
              duration: 120,
              privacy: { id: 1 },
              category: { id: 15, label: 'Science & Technology' },
              channel: { name: 'alice_ch', displayName: 'Alice', host: 'tube.example' }
            },
            {
              uuid: 'int-1',
              name: 'Local Internal Video',
              views: 150,
              likes: 8,
              duration: 90,
              privacy: { id: 4 },
              category: { id: 7, label: 'Gaming' },
              channel: { name: 'alice_ch', displayName: 'Alice', host: 'tube.example' }
            },
            {
              uuid: 'unlisted-1',
              name: 'Unlisted Video',
              views: 50,
              likes: 2,
              duration: 60,
              privacy: { id: 2 },
              channel: { name: 'alice_ch', displayName: 'Alice', host: 'tube.example' }
            },
            {
              uuid: 'priv-1',
              name: 'Private Video',
              views: 5,
              likes: 1,
              duration: 60,
              privacy: { id: 3 },
              channel: { name: 'alice_ch', displayName: 'Alice', host: 'tube.example' }
            },
            {
              uuid: 'pass-1',
              name: 'Password Video',
              views: 10,
              likes: 1,
              duration: 60,
              privacy: { id: 5 },
              channel: { name: 'alice_ch', displayName: 'Alice', host: 'tube.example' }
            },
            {
              uuid: 'remote-1',
              name: 'Remote Video',
              views: 999,
              likes: 50,
              duration: 90,
              privacy: { id: 1 },
              channel: { name: 'bob_ch', displayName: 'Bob', host: 'other.example' }
            }
          ]
        })
      };
    }
    if (url.includes('/api/v1/video-channels')) {
      return {
        ok: true,
        json: async () => ({
          data: [
            { name: 'alice_ch', displayName: 'Alice', host: 'tube.example', followersCount: 42 },
            { name: 'charlie_ch', displayName: 'Charlie', host: 'tube.example', followersCount: 15 }
          ]
        })
      };
    }
    return { ok: false, status: 404, json: async () => ({}) };
  };

  const { videos, persons, categories } = await fetchInstanceCatalog({
    host: 'tube.example',
    localOnly: false, // Ignored: local-only is permanently enforced
    token: 'tok123',
    fetchImpl: mockFetchCatalog,
    requestDelayMs: 0
  });

  assert.equal(calledMeVideos, false, '/users/me/videos must not be called for common instance pool');
  assert.equal(videos.length, 2);
  assert.ok(videos.some((v) => v.id === 'pub-1' && v.privacy === 1 && v.categoryId === 15));
  assert.ok(videos.some((v) => v.id === 'int-1' && v.privacy === 4 && v.categoryId === 7));
  assert.equal(videos.some((v) => ['unlisted-1', 'priv-1', 'pass-1', 'remote-1'].includes(v.id)), false);
  assert.equal(persons.length, 2);
  assert.equal(categories[15], 'Science & Technology');
});

test('extractVideoThumbCandidates supports PeerTube v7-v9 thumbnails[], thumbnailPath, previewPath, and origin host', () => {
  const cands = extractVideoThumbCandidates(
    {
      thumbnails: [
        { width: 280, path: '/lazy-static/thumbnails/small.jpg' },
        { width: 560, path: '/lazy-static/thumbnails/med.jpg' }
      ],
      thumbnailPath: '/lazy-static/thumbnails/legacy.jpg',
      previewPath: '/lazy-static/previews/preview.jpg'
    },
    'tube.example',
    'origin.example'
  );
  assert.equal(cands[0], 'https://tube.example/lazy-static/thumbnails/med.jpg');
  assert.ok(cands.includes('https://tube.example/lazy-static/thumbnails/legacy.jpg'));
  assert.ok(cands.includes('https://tube.example/lazy-static/previews/preview.jpg'));
  assert.ok(cands.includes('https://origin.example/lazy-static/previews/preview.jpg'));
});

test('ProtectedMediaLoader caches image Blobs, rejects HTML responses, and fetches videoFileToken', async () => {
  const loader = new ProtectedMediaLoader();
  let fetchCount = 0;
  const mockFetch = async (url, init) => {
    fetchCount += 1;
    assert.equal(init.headers.Authorization, 'Bearer secret-token');
    if (url.includes('html-login')) {
      return {
        ok: true,
        headers: new Headers({ 'content-type': 'text/html' }),
        blob: async () => new Blob(['<html>login</html>'], { type: 'text/html' })
      };
    }
    if (url.endsWith('/api/v1/videos/vid-99/token')) {
      assert.equal(init.method, 'POST');
      return {
        ok: true,
        json: async () => ({ files: { token: 'vftok_abc', expires: new Date(Date.now() + 600_000).toISOString() } })
      };
    }
    return {
      ok: true,
      headers: new Headers({ 'content-type': 'image/jpeg' }),
      blob: async () => new Blob(['fake-image'], { type: 'image/jpeg' })
    };
  };

  // HTML response must be rejected
  const bad = await loader.resolve('https://tube.example/html-login', 'secret-token', mockFetch);
  assert.equal(bad, null);

  // Image Blob cached
  const u1 = await loader.resolve('https://tube.example/static/thumb.jpg', 'secret-token', mockFetch);
  const u2 = await loader.resolve('https://tube.example/static/thumb.jpg', 'secret-token', mockFetch);
  assert.ok(u1 && u1.startsWith('blob:'));
  assert.equal(u1, u2);
  assert.equal(fetchCount, 2);

  // Official videoFileToken fetch & cache
  const t1 = await loader.fetchVideoFileToken('tube.example', 'vid-99', 'secret-token', mockFetch);
  const t2 = await loader.fetchVideoFileToken('tube.example', 'vid-99', 'secret-token', mockFetch);
  assert.equal(t1, 'vftok_abc');
  assert.equal(t1, t2);
  assert.equal(fetchCount, 3);

  loader.revokeAll();
  assert.equal(loader.cache.size, 0);
  assert.equal(loader.videoFileTokens.size, 0);
});
