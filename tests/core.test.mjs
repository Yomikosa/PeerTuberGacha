import test from 'node:test';
import assert from 'node:assert/strict';

import { RARITY_ORDER } from '../js/constants.js';
import { buildRaritySlots, classifyVideos, classifyPersons, drawOne } from '../js/classifier.js';
import {
  createEmptySave,
  loadSave,
  persistSave,
  loadDevicePrefs,
  saveDevicePrefs,
  getSavedInstanceSummaries,
  encodeTransferCode,
  decodeTransferCode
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
import {
  buildCatalogSnapshot,
  encryptCatalogSnapshot,
  decryptCatalogSnapshot,
  applyCatalogSnapshot,
  saveEncryptedCatalog,
  loadEncryptedCatalog,
  clearEncryptedCatalog
} from '../js/catalogCrypto.js';

function makeSampleVideos(count = 40) {
  return Array.from({ length: count }, (_, i) => ({
    id: `vid-${i + 1}`,
    title: `Sample Video ${i + 1}`,
    channelName: `Channel ${(i % 5) + 1}`,
    channelHandle: `ch_${(i % 5) + 1}`,
    host: 'tube.example',
    views: (count - i) * 1000,
    likes: (count - i) * 20,
    duration: 180 + i * 10,
    privacy: i % 10 === 0 ? 4 : 1
  }));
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
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k)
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

test('classifyVideos builds 5 quantile tiers and respects views+likes ranking', () => {
  const { videos, tierRanges } = classifyVideos(makeSampleVideos(40));
  assert.equal(videos.length, 40);
  assert.equal(videos[0].rarity, 'LR');
  assert.equal(videos[0].no, 1);

  for (const key of ['t0', 't1', 't2', 't3', 't4']) {
    const inTier = videos.filter((v) => v.pack === key);
    assert.equal(inTier.length, 8);
    assert.ok(tierRanges[key] && tierRanges[key] !== '対象なし');
  }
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

test('device storage persists per-instance play data, preferences, and summaries', async () => {
  const store = makeMemoryStorage();
  const save = createEmptySave();
  save.points = 420;
  save.totalPulls = 15;
  save.unlockedMulti = true;
  save.ownedVideos = { 'vid-1': 3, 'vid-2': 1 };
  save.showcase = [{ type: 'video', id: 'vid-1' }];

  const savedAt = persistSave('tube.example', save, { name: 'MyTube', logoUrl: 'https://tube.example/logo.png' }, store);
  assert.ok(savedAt);

  const loaded = loadSave('tube.example', store);
  assert.equal(loaded.points, 420);
  assert.equal(loaded.totalPulls, 15);
  assert.equal(loaded.lastSavedAt, savedAt);

  const summaries = getSavedInstanceSummaries(store);
  assert.equal(summaries.length, 1);
  assert.equal(summaries[0].name, 'MyTube');
  assert.equal(summaries[0].ownedVideosCount, 2);

  saveDevicePrefs({ lastHost: 'tube.example', lastUsername: 'alice', animModeIdx: 1, lastMode: 'person' }, store);
  const prefs = loadDevicePrefs(store);
  assert.equal(prefs.lastHost, 'tube.example');
  assert.equal(prefs.lastUsername, 'alice');
  assert.equal(prefs.animModeIdx, 1);
  assert.equal(prefs.lastMode, 'person');

  // Transfer code round-trip
  const code = await encodeTransferCode(save);
  assert.ok(code.startsWith('PTG4Z-') || code.startsWith('PTG4-'));
  const restored = await decodeTransferCode(code);
  assert.equal(restored.points, 420);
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
              channel: { name: 'alice_ch', displayName: 'Alice', host: 'tube.example' }
            },
            {
              uuid: 'int-1',
              name: 'Local Internal Video',
              views: 150,
              likes: 8,
              duration: 90,
              privacy: { id: 4 },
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

  const { videos, persons } = await fetchInstanceCatalog({
    host: 'tube.example',
    localOnly: true,
    token: 'tok123',
    fetchImpl: mockFetchCatalog,
    requestDelayMs: 0
  });

  assert.equal(calledMeVideos, false, '/users/me/videos must not be called for common instance pool');
  assert.equal(videos.length, 2);
  assert.ok(videos.some((v) => v.id === 'pub-1' && v.privacy === 1));
  assert.ok(videos.some((v) => v.id === 'int-1' && v.privacy === 4));
  assert.equal(videos.some((v) => ['unlisted-1', 'priv-1', 'pass-1', 'remote-1'].includes(v.id)), false);
  assert.equal(persons.length, 2);
});

test('catalogCrypto encrypts/decrypts per-instance rank snapshots with AES-256-GCM and rejects cross-host codes', async () => {
  const { videos, tierRanges } = classifyVideos(makeSampleVideos(20));
  const persons = classifyPersons(makeSamplePersons(15));
  const snap = buildCatalogSnapshot('tube.example', videos, persons, tierRanges);

  const code = await encryptCatalogSnapshot('tube.example', snap);
  assert.ok(code.startsWith('PTGC1-'));

  // Round-trip on same host
  const decoded = await decryptCatalogSnapshot('tube.example', code);
  assert.equal(decoded.host, 'tube.example');
  assert.deepEqual(decoded.videos['vid-1'], [videos[0].no, videos[0].rarity, videos[0].pack]);

  // Cross-host decryption must fail
  await assert.rejects(() => decryptCatalogSnapshot('other.example', code), /用ではないか、破損しています/);

  // Tampered code must fail
  const tampered = code.slice(0, -4) + 'AAAA';
  await assert.rejects(() => decryptCatalogSnapshot('tube.example', tampered));

  // applyCatalogSnapshot locks no / rarity / pack identically even if live stats changed
  const driftedVideos = videos.map((v) => ({ ...v, no: 999, rarity: 'N', pack: 't0' }));
  const driftedPersons = persons.map((p) => ({ ...p, no: 999, rarity: 'N', pack: 'rookie' }));
  const applied = applyCatalogSnapshot(driftedVideos, driftedPersons, {}, decoded);
  assert.equal(applied.applied, true);
  assert.equal(applied.videos[0].id, videos[0].id);
  assert.equal(applied.videos[0].rarity, videos[0].rarity);
  assert.equal(applied.videos[0].no, videos[0].no);
  assert.equal(applied.persons[0].rarity, persons[0].rarity);

  // Storage helpers
  const store = makeMemoryStorage();
  saveEncryptedCatalog('tube.example', code, store);
  assert.equal(loadEncryptedCatalog('tube.example', store), code);
  clearEncryptedCatalog('tube.example', store);
  assert.equal(loadEncryptedCatalog('tube.example', store), null);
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
