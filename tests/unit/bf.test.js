const { load, jwtShim } = require('./load_backend');
const results = [];
const fmt = (v) => (v === undefined ? 'undefined' : JSON.stringify(v));
function rec(id, actual, pass, note = '') { results.push({ id, actual, pass: !!pass, note }); }
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function main() {
  const env = { JWT_SECRET: 'test-secret' };
  let M = load({ env });

  // ---- isAllowedOrigin
  const o = (x) => M.isAllowedOrigin(x);
  rec('BF-01', fmt(o(undefined)), o(undefined) === true);
  rec('BF-02', fmt(o('http://localhost:5173')), o('http://localhost:5173') === true);
  rec('BF-03', fmt(o('chrome-extension://abcdefghij')), o('chrome-extension://abcdefghij') === false, 'CHROME_EXTENSION_IDS に登録していない拡張機能は不許可（2026-12-15 変更。登録した拡張機能の許可は SC-21）');
  rec('BF-04', fmt(o('https://cross-border-ec-finder.vercel.app')), o('https://cross-border-ec-finder.vercel.app') === true);
  rec('BF-05', fmt(o('https://cross-border-ec-finder-abc123.vercel.app')), o('https://cross-border-ec-finder-abc123.vercel.app') === false, '一覧にないVercelのURLは不許可（2026-12-15 変更。CORS_EXTRA_ORIGINS で追加する）');
  rec('BF-06', fmt(o('https://evil.example.com')), o('https://evil.example.com') === false);
  rec('BF-07', fmt(o('https://cross-border-ec-finder.vercel.app.evil.com')), o('https://cross-border-ec-finder.vercel.app.evil.com') === false);
  rec('BF-08', fmt(o('http://cross-border-ec-finder.vercel.app')), o('http://cross-border-ec-finder.vercel.app') === false);

  // ---- JWT
  const t1 = M.signAuthToken(1);
  const p1 = jwtShim.verify(t1, 'test-secret');
  rec('BF-10', `userId=${p1.userId}, exp-iat=${p1.exp - p1.iat}`, p1.userId === 1 && p1.exp - p1.iat === 604800, 'TOKEN:' + t1);
  const req = (auth, session) => ({ headers: auth ? { authorization: auth } : {}, session });
  let r;
  r = M.getAuthenticatedUserId(req('Bearer ' + M.signAuthToken(7), undefined)); rec('BF-11', fmt(r), r === 7);
  r = M.getAuthenticatedUserId(req('Bearer abc.def.ghi', {})); rec('BF-12', fmt(r), r === null);
  const realNow = Date.now;
  Date.now = () => realNow() - 8 * 86400000; const expired = M.signAuthToken(3); Date.now = realNow;
  r = M.getAuthenticatedUserId(req('Bearer ' + expired, {})); rec('BF-13', fmt(r), r === null);
  const other = jwtShim.sign({ userId: 9 }, 'other-secret', { expiresIn: '7d' });
  r = M.getAuthenticatedUserId(req('Bearer ' + other, {})); rec('BF-14', fmt(r), r === null);
  r = M.getAuthenticatedUserId(req(null, { userId: 5 })); rec('BF-15', fmt(r), r === 5);
  r = M.getAuthenticatedUserId(req('Bearer broken', { userId: 5 })); rec('BF-16', fmt(r), r === 5);
  r = M.getAuthenticatedUserId(req('Basic xxxx', {})); rec('BF-17', fmt(r), r === null);
  try { r = M.getAuthenticatedUserId({ headers: {} }); rec('BF-18', fmt(r), r === null); }
  catch (e) { rec('BF-18', '例外: ' + e.message, false); }

  // ---- getLoginAttemptKey
  r = M.getLoginAttemptKey({ ip: '1.2.3.4' }, '  A@B.com '); rec('BF-20', fmt(r), r === '1.2.3.4:a@b.com');
  r = M.getLoginAttemptKey({ ip: '1.2.3.4' }, undefined); rec('BF-21', fmt(r), r === '1.2.3.4:');
  r = M.getLoginAttemptKey({}, 'a@b.com'); rec('BF-22', fmt(r), r === 'unknown:a@b.com');

  // ---- normalizeScope
  const s1 = ['domestic', 'global', 'overseas'].map(M.normalizeScope);
  rec('BF-30', fmt(s1), eq(s1, ['domestic', 'global', 'overseas']));
  const s2 = ['foo', '', undefined, null, 'DOMESTIC'].map(M.normalizeScope);
  rec('BF-31', fmt(s2), s2.every((x) => x === 'global'));

  // ---- cache
  r = M.makeCacheKey('smart', '  ABC ', 'global');
  rec('BF-40', fmt(r), r === 'smart|global|abc', '仕様書の「／」は表の区切り記号を避けた表記と判断し、実際の区切り「|」で判定');
  r = M.makeCacheKey('market', 'ABC'); rec('BF-41', fmt(r), r === 'market||abc', '同上');
  M = load({ env: { ...env, CACHE_MINUTES: '60' } });
  r = M.cacheGet('x'); rec('BF-42', fmt(r), r === null);
  M.cacheSet('x', { a: 1 }); r = M.cacheGet('x'); rec('BF-43', fmt(r), eq(r, { a: 1 }));
  const t0 = realNow();
  Date.now = () => t0; M.cacheSet('y', { b: 2 });
  Date.now = () => t0 + 61 * 60000; r = M.cacheGet('y'); const deleted = !M.responseCache.has('y');
  rec('BF-44', `${fmt(r)}、項目の削除=${deleted}`, r === null && deleted);
  Date.now = () => t0; M.cacheSet('z', { c: 3 });
  Date.now = () => t0 + 59 * 60000; r = M.cacheGet('z'); rec('BF-45', fmt(r), eq(r, { c: 3 }));
  Date.now = realNow;
  const M0 = load({ env: { ...env, CACHE_MINUTES: '0' } });
  M0.cacheSet('x', 1); r = M0.cacheGet('x'); rec('BF-46', `${fmt(r)}、保存件数=${M0.responseCache.size}`, r === null && M0.responseCache.size === 0);
  const ML = load({ env: { ...env, CACHE_MINUTES: '60' } });
  for (let i = 0; i < 201; i++) ML.cacheSet('k' + i, i);
  rec('BF-47', `件数=${ML.responseCache.size}、k0の有無=${ML.responseCache.has('k0')}、k1の有無=${ML.responseCache.has('k1')}`,
    ML.responseCache.size === 200 && !ML.responseCache.has('k0') && ML.responseCache.has('k200'));

  // ---- mock
  const intents = ['ゲーム機 相場', 'ゲーム機 落札', 'いくら', '売れ筋', '値段'].map((t) => M.buildMockSmartSearch(t, 'global').intent);
  rec('BF-50', fmt(intents), intents.every((x) => x === 'auction'));
  r = M.buildMockSmartSearch('ノートPC', 'global'); rec('BF-51', fmt(r.intent), r.intent === 'current');
  rec('BF-52', `件数=${r.results.length}、mock=${r.mock}、keyword=${r.keyword}`, r.results.length === 6 && r.mock === true && r.keyword === 'ノートPC');
  const d = M.buildMockSmartSearch('x', 'domestic');
  rec('BF-53', `件数=${d.results.length}、region=${fmt([...new Set(d.results.map((x) => x.region))])}`, d.results.length === 3 && d.results.every((x) => x.region === 'domestic'));
  const ov = M.buildMockSmartSearch('x', 'overseas');
  rec('BF-54', `件数=${ov.results.length}、region=${fmt([...new Set(ov.results.map((x) => x.region))])}`, ov.results.length === 3 && ov.results.every((x) => x.region === 'overseas'));
  const trusts = [...new Set(r.results.map((x) => x.trust))];
  const riskyAdj = r.results.filter((x) => x.trust === 'risky').every((x) => x.trustAdjusted === true);
  rec('BF-55', `trust=${fmt(trusts)}、riskyのtrustAdjusted=${riskyAdj}`, ['trusted', 'unknown', 'risky'].every((t) => trusts.includes(t)) && riskyAdj);
  r = M.buildMockMarketPrice('iPhone 15');
  rec('BF-56', `sufficient=${r.sufficient}、${r.priceRangeLow}〜${r.priceRangeHigh}、mock=${r.mock}`, r.sufficient === true && r.priceRangeLow === 3000 && r.priceRangeHigh === 8000 && r.mock === true);
  r = M.buildMockMarketPrice('iPhone　15'); rec('BF-57', `sufficient=${r.sufficient}`, r.sufficient === true);
  r = M.buildMockMarketPrice('iPhone'); rec('BF-58', `sufficient=${r.sufficient}、message=${r.message}`, r.sufficient === false && r.message === 'キーワード不足、正式な商品名を入力してください');
  r = M.buildMockMarketPrice('   '); rec('BF-59', `sufficient=${r.sufficient}`, r.sufficient === false);

  // ---- URL
  const g = M.generateAuctionUrls('iPhone', 'global');
  rec('BF-60', fmt(Object.keys(g)), eq(Object.keys(g).sort(), ['amazon', 'ebaySold', 'mercari', 'rakuten', 'yahooAuction']));
  const dm = M.generateAuctionUrls('iPhone', 'domestic');
  rec('BF-61', fmt(Object.keys(dm)), eq(Object.keys(dm).sort(), ['amazon', 'mercari', 'rakuten', 'yahooAuction']));
  const os = M.generateAuctionUrls('iPhone', 'overseas'); rec('BF-62', fmt(Object.keys(os)), eq(Object.keys(os), ['ebaySold']));
  rec('BF-63', g.ebaySold, g.ebaySold.includes('LH_Sold=1&LH_Complete=1'));
  const enc = M.generateAuctionUrls('A&B 日本語', 'global');
  const E = 'A%26B%20%E6%97%A5%E6%9C%AC%E8%AA%9E';
  rec('BF-64', enc.yahooAuction, Object.values(enc).every((u) => u.includes(E) && !u.includes('A&B')));
  rec('BF-65', fmt(Object.keys(g)), !('etsy' in g) && !('aliexpress' in g));

  // ---- domain
  r = M.getHostname('https://WWW.Example.com/path?q=1'); rec('BF-70', fmt(r), r === 'www.example.com');
  try { const a = ['not a url', '', undefined].map(M.getHostname); rec('BF-71', fmt(a), a.every((x) => x === null)); }
  catch (e) { rec('BF-71', '例外: ' + e.message, false); }
  r = M.getRegistrableDomain('example.com'); rec('BF-72', fmt(r), r === 'example.com');
  const a73 = ['www.example.com', 'a.b.example.com'].map(M.getRegistrableDomain); rec('BF-73', fmt(a73), a73.every((x) => x === 'example.com'));
  const a74 = ['shop.example.co.jp', 'www.example.jp'].map(M.getRegistrableDomain); rec('BF-74', fmt(a74), eq(a74, ['example.co.jp', 'example.jp']));
  r = M.getRegistrableDomain('shop.example.co.uk'); rec('BF-75', fmt(r), r === 'example.co.uk');
  r = M.getRegistrableDomain('localhost'); rec('BF-76', fmt(r), r === 'localhost');

  const age = (n) => M.setAgeStub(async () => n);
  age(null);
  r = await M.analyzeDomain('https://example.com'); rec('BF-77', fmt(r), eq(r, { evidence: [], strong: false, weak: 0, ageDays: null }));
  const a78 = [await M.analyzeDomain('abc'), await M.analyzeDomain(undefined)];
  rec('BF-78', fmt(a78), a78.every((x) => eq(x, { evidence: [], strong: false, weak: 0, ageDays: null })));
  r = await M.analyzeDomain('http://example.com'); rec('BF-79', fmt(r), r.evidence.includes('暗号化されていない接続(http)') && r.weak === 1 && r.strong === false);
  r = await M.analyzeDomain('https://shop.xyz'); rec('BF-80', fmt(r), r.evidence.includes('詐欺サイトで使われる傾向のあるドメイン種別(.xyz)') && r.weak === 1);
  const tldsOk = [];
  for (const t of ['top', 'xyz', 'click', 'icu', 'cyou', 'buzz', 'cfd', 'sbs', 'vip', 'monster', 'rest']) tldsOk.push((await M.analyzeDomain(`https://a.${t}`)).weak === 1);
  results[results.length - 1].note = `備考の11種すべて weak=1: ${tldsOk.every(Boolean)}`;
  r = await M.analyzeDomain('https://a-b-c-d.com'); rec('BF-81', fmt(r), r.evidence.includes('ドメイン名にハイフンが多い') && r.weak === 1);
  r = await M.analyzeDomain('https://a-b-c.com'); rec('BF-82', fmt(r), r.evidence.length === 0 && r.weak === 0);
  r = await M.analyzeDomain('http://a-b-c-d.xyz'); rec('BF-83', fmt(r), r.weak === 3);
  age(30); r = await M.analyzeDomain('https://example.com'); rec('BF-84', fmt(r), r.evidence.includes('ドメイン(example.com)の登録から30日と新しい') && r.strong === true);
  age(89); r = await M.analyzeDomain('https://example.com'); rec('BF-85', fmt(r), r.strong === true);
  age(90); r = await M.analyzeDomain('https://example.com'); rec('BF-86', fmt(r), r.strong === false && r.weak === 1 && r.evidence[0].includes('1年未満(90日)'));
  age(364); r = await M.analyzeDomain('https://example.com'); rec('BF-87', fmt(r), r.weak === 1);
  age(365); r = await M.analyzeDomain('https://example.com'); rec('BF-88', fmt(r), r.evidence.length === 0 && r.weak === 0);

  // applyObjectiveIndicators
  age(30); r = (await M.applyObjectiveIndicators([{ url: 'https://example.com', trust: 'trusted' }]))[0];
  rec('BF-89', fmt(r), r.trust === 'risky' && r.trustAdjusted === true && r.trustEvidence.length > 0);
  age(null); r = (await M.applyObjectiveIndicators([{ url: 'http://example.xyz', trust: 'unknown' }]))[0];
  rec('BF-90', fmt(r), r.trust === 'risky' && r.trustAdjusted === true, 'weak=2 は http＋.xyz で作成');
  r = (await M.applyObjectiveIndicators([{ url: 'http://example.com', trust: 'trusted' }]))[0];
  rec('BF-91', fmt(r), r.trust === 'trusted' && r.trustAdjusted === false && r.trustEvidence.length === 1);
  age(30); r = (await M.applyObjectiveIndicators([{ url: 'https://example.com', trust: 'risky' }]))[0];
  rec('BF-92', fmt(r), r.trust === 'risky' && r.trustAdjusted === false);
  age(null);
  try {
    const a = await M.applyObjectiveIndicators([{ title: 'no url', trust: 'unknown' }, { url: 'https://example.com', trust: 'trusted' }]);
    const b = await M.applyObjectiveIndicators([]);
    let extra = '';
    try { await M.applyObjectiveIndicators([null]); extra = 'null要素も例外なし'; }
    catch (e) { extra = `参考（仕様外）: 配列に null 要素があると例外（${e.message}）。Claude応答が不正なときに500になりうる`; }
    rec('BF-93', `URLなし→${fmt(a[0])}、[]→${fmt(b)}`, Array.isArray(a) && a.length === 2 && eq(b, []), extra);
  } catch (e) { rec('BF-93', '例外: ' + e.message, false); }
  r = (await M.applyObjectiveIndicators([{ url: 'https://example.com', trust: 'trusted', title: 'T', snippet: 'S', region: 'domestic' }]))[0];
  rec('BF-94', fmt(r), r.title === 'T' && r.snippet === 'S' && r.region === 'domestic');

  // ---- RDAP (fetch を差し替え)
  function makeFetch(handler) {
    const calls = [];
    const f = async (url, opts) => { calls.push(url); return handler(url, opts); };
    f.calls = calls; return f;
  }
  const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
  const boot = { services: [[['com'], ['https://rdap.test/']]] };
  const fourHundredAgo = new Date(Date.now() - 400 * 86400000).toISOString();

  let F = makeFetch((u) => u.includes('dns.json') ? json(200, boot) : json(200, { events: [{ eventAction: 'registration', eventDate: fourHundredAgo }] }));
  let R = load({ env, fetchImpl: F });
  const first = await R.analyzeDomain('https://example.com');
  const nCalls1 = F.calls.filter((u) => u.includes('/domain/')).length;
  await R.analyzeDomain('https://www.example.com');
  const nCalls2 = F.calls.filter((u) => u.includes('/domain/')).length;
  rec('BF-95', `ageDays=${first.ageDays}、RDAP問い合わせ回数 1回目後=${nCalls1}・2回目後=${nCalls2}、キャッシュ=${R.rdapCache.get('example.com')}`,
    Math.abs(first.ageDays - 400) <= 1 && nCalls1 === 1 && nCalls2 === 1);

  F = makeFetch((u) => u.includes('dns.json') ? json(200, boot) : json(200, { events: [] }));
  R = load({ env, fetchImpl: F });
  r = await R.analyzeDomain('https://example.com');
  rec('BF-96', `ageDays=${fmt(r.ageDays)}、キャッシュ有無=${R.rdapCache.has('example.com')}`, r.ageDays === null && !R.rdapCache.has('example.com'));

  F = makeFetch((u) => u.includes('dns.json') ? json(200, boot) : json(404, {}));
  R = load({ env, fetchImpl: F });
  r = await R.analyzeDomain('https://example.com'); rec('BF-97', `ageDays=${fmt(r.ageDays)}`, r.ageDays === null);

  F = makeFetch(() => { throw new TypeError('fetch failed'); });
  R = load({ env, fetchImpl: F });
  try {
    r = await R.analyzeDomain('https://example.com');
    const ap = await R.applyObjectiveIndicators([{ url: 'https://example.com', trust: 'trusted' }]);
    rec('BF-98', `ageDays=${fmt(r.ageDays)}、applyObjectiveIndicatorsも完了(${ap[0].trust})`, r.ageDays === null && ap.length === 1, 'fetch が例外を投げる形で通信不可を再現');
  } catch (e) { rec('BF-98', '例外: ' + e.message, false); }

  F = makeFetch((u) => u.includes('dns.json') ? json(200, boot) : json(200, { events: [] }));
  R = load({ env, fetchImpl: F });
  r = await R.analyzeDomain('https://example.invalid');
  rec('BF-99', `ageDays=${fmt(r.ageDays)}、RDAP問い合わせ=${F.calls.filter((u) => u.includes('/domain/')).length}回`, r.ageDays === null);

  // ---- isBetterScore
  const b = M.isBetterScore;
  rec('BF-100', fmt([b('battle', 100, null), b('battle', 100, undefined)]), b('battle', 100, null) && b('battle', 100, undefined));
  rec('BF-101', fmt(b('battle', 101, 100)), b('battle', 101, 100) === true);
  rec('BF-102', fmt(b('battle', 100, 100)), b('battle', 100, 100) === false);
  rec('BF-103', fmt(b('battle', 99, 100)), b('battle', 99, 100) === false);
  rec('BF-104', fmt(b('just', 50, 100)), b('just', 50, 100) === true);
  rec('BF-105', fmt([b('just', 100, 100), b('just', 150, 100)]), !b('just', 100, 100) && !b('just', 150, 100));
  rec('BF-106', fmt([b('just', 0, 100), b('just', 0, null)]), b('just', 0, 100) && b('just', 0, null));

  require('fs').writeFileSync(__dirname + '/bf_results.json', JSON.stringify(results, null, 1));
  const fail = results.filter((x) => !x.pass);
  console.log(`BF: ${results.length}件 実行、合格 ${results.length - fail.length}、不合格 ${fail.length}`);
  for (const f of fail) console.log('  ×', f.id, f.actual);
}
main().catch((e) => { console.error(e); process.exit(1); });
