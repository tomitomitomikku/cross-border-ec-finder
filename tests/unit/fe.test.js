// フロントエンドの関数を取り出し、localStorage と fetch を差し替えて実行する
const fs = require('fs');
const path = require('path');
// typescript は frontend の devDependencies に入れてある（npm test のため）。見つからなければ従来の場所を探す
let ts;
for (const candidate of ['typescript', path.join(__dirname, '../../frontend/node_modules/typescript'), '/opt/npm-tools/node_modules/typescript']) {
  try { ts = require(candidate); break; } catch { /* 次の候補へ */ }
}
if (!ts) throw new Error('typescript が見つかりません。frontend で npm ci を実行してください');
const FE = path.join(__dirname, '../../frontend');

const results = [];
const fmt = (v) => (v === undefined ? 'undefined' : JSON.stringify(v));
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function rec(id, actual, pass, note = '') { results.push({ id, actual, pass: !!pass, note }); }

// ---- 差し替え用の localStorage / fetch
function makeStorage() {
  const m = new Map();
  return {
    _m: m, failSet: false,
    getItem(k) { return m.has(k) ? m.get(k) : null; },
    setItem(k, v) { if (this.failSet) throw new Error('QuotaExceeded'); m.set(k, String(v)); },
    removeItem(k) { m.delete(k); },
    clear() { m.clear(); },
  };
}
function makeFetch(responder) {
  const calls = [];
  const f = async (url, opts = {}) => { calls.push({ url, opts }); return responder(url, opts); };
  f.calls = calls; return f;
}
const resp = (status, body, isJson = true) => ({
  ok: status >= 200 && status < 300, status,
  json: async () => { if (!isJson) throw new SyntaxError('Unexpected token < in JSON'); return body; },
  // 2026-12-15 の api.js は text() で受けてから JSON として読む
  text: async () => (!isJson ? '<html><body>Bad Gateway</body></html>' : body === undefined ? '' : JSON.stringify(body)),
});

function transpile(src) {
  return ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.CommonJS } }).outputText;
}
function loadModule(src, names, env, globals) {
  const code = transpile(src.replace(/import\.meta\.env\.VITE_API_BASE_URL/g, '__VITE_API_BASE_URL'));
  const fn = new Function('exports', '__VITE_API_BASE_URL', 'localStorage', 'fetch', 'api',
    code + `\n;return { ${names.join(', ')} };`);
  const exp = {};
  const r = fn(exp, env.VITE_API_BASE_URL, globals.localStorage, globals.fetch, globals.api);
  return { ...r, ...exp };
}
function between(file, startRe, endRe) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  const s = lines.findIndex((l) => startRe.test(l));
  const e = lines.findIndex((l, i) => i > s && endRe.test(l));
  if (s < 0 || e < 0) throw new Error('range not found ' + file);
  return lines.slice(s, e).join('\n');
}

async function main() {
  // ===== api.js（2026-12-15：JWTを保存・送信しない／text() で受けて読む／上限時間。詳細設計書 4章）
  const apiSrc = fs.readFileSync(path.join(FE, 'src/api.js'), 'utf8');
  const G = { localStorage: makeStorage(), fetch: null };
  let F = makeFetch(() => resp(200, {}));
  G.fetch = (...a) => F(...a);
  G.localStorage.setItem('authToken', 'old-token'); // 以前の版が保存したJWTが残っている状態
  const loadApi = (env = {}) => loadModule(apiSrc, [], env, G);
  let A = loadApi();
  const api = A.api;
  let c;

  rec('FE-01', `getAuthToken=${typeof A.getAuthToken}、setAuthToken=${typeof A.setAuthToken}、残っていたauthToken=${fmt(G.localStorage.getItem('authToken'))}`,
    A.getAuthToken === undefined && A.setAuthToken === undefined && G.localStorage.getItem('authToken') === null,
    'JWTの保存・読み出しの関数はない。読み込み時に、以前の版が保存したトークンを消す');
  G.localStorage.clear(); F = makeFetch(() => resp(200, { message: 'ログイン成功', token: 't1' }));
  await api.login('a@x.com', 'pw');
  rec('FE-02', `localStorage=${fmt([...G.localStorage._m.keys()])}`, G.localStorage._m.size === 0, 'ログインの応答の token を保存しない');
  G.localStorage.setItem('authToken', 'tok'); F = makeFetch(() => resp(200, { userId: 1 }));
  await api.me(); c = F.calls[0];
  rec('FE-03', `Authorizationの有無=${'Authorization' in c.opts.headers}`, !('Authorization' in c.opts.headers), 'localStorage にトークンがあっても送らない');
  rec('FE-04', `method=${c.opts.method}、credentials=${c.opts.credentials}、Content-Type=${fmt(c.opts.headers['Content-Type'])}`,
    c.opts.method === 'GET' && c.opts.credentials === 'include' && c.opts.headers['Content-Type'] === undefined, 'GET は Cookie を送り、Content-Type は付けない');
  F = makeFetch(() => resp(200, { message: 'ログアウトしました' }));
  await api.logout(); c = F.calls[0];
  rec('FE-05', `${c.opts.method} ${c.url}、Content-Type=${c.opts.headers['Content-Type']}`,
    c.opts.method === 'POST' && c.url.endsWith('/api/logout') && c.opts.headers['Content-Type'] === 'application/json', '本文がなくても application/json を付ける（CSRF対策）');

  F = makeFetch(() => resp(401, { error: '未ログインです' }));
  try { await api.me(); rec('FE-06', '例外なし', false); }
  catch (e) { rec('FE-06', `message=${e.message}、status=${e.status}、data=${fmt(e.data)}`, e.message === '未ログインです' && e.status === 401 && eq(e.data, { error: '未ログインです' })); }
  F = makeFetch(() => resp(500, {}));
  try { await api.me(); rec('FE-07', '例外なし', false); } catch (e) { rec('FE-07', `message=${e.message}、status=${e.status}`, e.message === 'サーバーでエラーが発生しました（500）' && e.status === 500); }
  F = makeFetch(() => resp(502, null, false));
  try { await api.me(); rec('FE-08', '例外なし', false); }
  catch (e) { rec('FE-08', `message=${e.message}、status=${fmt(e.status)}、data=${fmt(e.data)}`, e.status === 502 && eq(e.data, {}), 'HTMLのエラーページでも status が付く（以前は SyntaxError で status が付かなかった）'); }
  F = makeFetch(() => resp(204, undefined));
  let r09; try { r09 = await api.logout(); rec('FE-09', `戻り値=${fmt(r09)}`, eq(r09, {})); } catch (e) { rec('FE-09', '例外: ' + e.message, false); }
  F = makeFetch(() => { throw new TypeError('Failed to fetch'); });
  try { await api.me(); rec('FE-10', '例外なし', false); }
  catch (e) { rec('FE-10', `message=${e.message}、status=${fmt(e.status)}、timeout=${e.timeout}`, e.status === undefined && e.timeout === false && e.message === '通信エラーが発生しました。'); }

  // 時間切れ：setTimeout を短くして、abort されることを確かめる
  const realSetTimeout = globalThis.setTimeout;
  const waits = [];
  globalThis.setTimeout = (fn, ms) => { waits.push(ms); return realSetTimeout(fn, 5); };
  F = makeFetch((url, opts) => new Promise((_, reject) => {
    opts.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  }));
  try { await api.me(); rec('FE-11', '例外なし', false); }
  catch (e) { rec('FE-11', `timeout=${e.timeout}、status=${fmt(e.status)}、message=${e.message}`, e.timeout === true && e.status === undefined); }
  F = makeFetch(() => resp(200, { results: [] }));
  waits.length = 0;
  await api.smartSearch('x', 'global'); await api.marketPrice('x'); await api.exchangeRate();
  globalThis.setTimeout = realSetTimeout;
  rec('FE-12', `上限(ms)=${fmt(waits)}`, eq(waits, [240000, 240000, 90000]), '検索・相場チェックは240秒、それ以外は90秒');

  G.localStorage.clear(); F = makeFetch(() => resp(401, { error: 'NG' }));
  let threw = false; try { await api.login('a', 'b'); } catch { threw = true; }
  rec('FE-13', `例外=${threw}、localStorage=${fmt([...G.localStorage._m.keys()])}`, threw && G.localStorage._m.size === 0);
  F = makeFetch(() => resp(200, {}));
  await api.signup('e@x', 'p');
  const ok14 = F.calls.every((k) => k.url.endsWith('/api/signup') && k.opts.method === 'POST' && k.opts.body === JSON.stringify({ email: 'e@x', password: 'p' }));
  rec('FE-14', F.calls.map((k) => `${k.opts.method} ${k.url} ${k.opts.body}`).join(' / '), ok14 && F.calls.length === 1 && api.register === undefined);
  F = makeFetch(() => resp(200, {}));
  await api.auctionUrls('A&B', 'domestic'); c = F.calls[0];
  rec('FE-15', `${c.opts.method} ${c.url}`, c.url.endsWith('/api/search?keyword=A%26B&scope=domestic') && c.opts.method === 'GET');
  F = makeFetch(() => resp(200, {}));
  await api.deleteFavorite(5); c = F.calls[0];
  rec('FE-16', `${c.opts.method} ${c.url}、Content-Type=${c.opts.headers['Content-Type']}`, c.opts.method === 'DELETE' && c.url.endsWith('/api/favorites/5') && c.opts.headers['Content-Type'] === 'application/json');
  F = makeFetch(() => resp(200, {}));
  await api.me(); rec('FE-17', F.calls[0].url, F.calls[0].url === 'http://localhost:3000/api/me');
  const A2 = loadApi({ VITE_API_BASE_URL: 'https://x.example' });
  F = makeFetch(() => resp(200, {}));
  await A2.api.me(); rec('FE-18', F.calls[0].url, F.calls[0].url === 'https://x.example/api/me');
  F = makeFetch(() => resp(200, { ranking: [] }));
  await api.submitMiniGameScore('battle', 'hard', 10); await api.miniGameRanking('just', 'ex');
  rec('FE-19', F.calls.map((k) => `${k.opts.method} ${k.url}`).join(' / '),
    F.calls[0].opts.method === 'POST' && F.calls[0].url.endsWith('/api/minigame-scores') && F.calls[0].opts.body === JSON.stringify({ gameId: 'battle', difficulty: 'hard', score: 10 })
    && F.calls[1].url.endsWith('/api/minigame-ranking?gameId=just&difficulty=ex'), 'ミニゲームの関数（2026-12-15 に追加）');

  // ===== Dashboard.tsx
  const dashFile = path.join(FE, 'src/pages/Dashboard.tsx');
  const dashSrc = 'type MiniGameId = string; type DifficultyId = string;\n' +
    between(dashFile, /^const DIFFICULTY_ORDER/, /^interface GameProps/);
  const DG = { localStorage: makeStorage(), fetch: null, api: null };
  let DF = makeFetch(() => resp(200, {}));
  DG.fetch = (...a) => DF(...a);
  DG.api = loadModule(apiSrc, [], {}, DG).api; // 画面は api.js 経由で送る
  const D = loadModule(dashSrc, ['readLocalBestMap', 'getLocalBest', 'readUnlockedDifficulties', 'unlockDifficulty', 'recordMiniGameScore'], {}, DG);
  const LS = DG.localStorage; const BEST = 'item_journal_minigame_best_v2'; const UNL = 'item_journal_minigame_unlocks_v1';

  LS.clear(); rec('FE-20', fmt(D.readLocalBestMap()), eq(D.readLocalBestMap(), {}));
  LS.setItem(BEST, '{broken'); try { const v = D.readLocalBestMap(); rec('FE-21', fmt(v), eq(v, {})); } catch (e) { rec('FE-21', '例外', false); }
  LS.setItem(BEST, JSON.stringify({ battle: { normal: 120 } }));
  rec('FE-22', fmt([D.getLocalBest('battle', 'normal'), D.getLocalBest('battle', 'hard')]), D.getLocalBest('battle', 'normal') === 120 && D.getLocalBest('battle', 'hard') === undefined);
  LS.clear(); rec('FE-23', fmt(D.readUnlockedDifficulties('battle')), eq(D.readUnlockedDifficulties('battle'), ['normal']));
  LS.setItem(UNL, JSON.stringify({ battle: ['hard'] })); rec('FE-24', fmt(D.readUnlockedDifficulties('battle')), eq(D.readUnlockedDifficulties('battle'), ['normal', 'hard']));
  LS.setItem(UNL, '{bad'); rec('FE-25', fmt(D.readUnlockedDifficulties('battle')), eq(D.readUnlockedDifficulties('battle'), ['normal']));
  LS.clear(); let u = D.unlockDifficulty('battle', 'hard');
  rec('FE-26', `${fmt(u)}、保存=${LS.getItem(UNL)}`, eq(u, ['normal', 'hard']) && eq(JSON.parse(LS.getItem(UNL)).battle, ['normal', 'hard']));
  D.unlockDifficulty('battle', 'ex'); u = D.unlockDifficulty('battle', 'hard');
  rec('FE-27', fmt(u), eq(u, ['normal', 'hard', 'ex']));
  rec('FE-28', fmt(D.readUnlockedDifficulties('whack')), eq(D.readUnlockedDifficulties('whack'), ['normal']));

  LS.clear(); DF = makeFetch(() => resp(200, {}));
  for (const v of [NaN, -1, Infinity]) await D.recordMiniGameScore('battle', 'normal', v);
  rec('FE-29', `送信=${DF.calls.length}回、保存=${fmt(LS.getItem(BEST))}`, DF.calls.length === 0 && LS.getItem(BEST) === null);
  await D.recordMiniGameScore('battle', 'normal', 100); c = DF.calls[0];
  rec('FE-30', `ローカル=${D.getLocalBest('battle', 'normal')}、送信=${c.opts.method} ${c.url} ${c.opts.body}`,
    D.getLocalBest('battle', 'normal') === 100 && c.opts.method === 'POST' && c.url === 'http://localhost:3000/api/minigame-scores',
    `送信ヘッダ: ${fmt(c.opts.headers)}（api.submitMiniGameScore 経由。Authorization なし、Cookie のみで認証）`);
  DF = makeFetch(() => resp(200, {}));
  await D.recordMiniGameScore('battle', 'normal', 150); const a1 = D.getLocalBest('battle', 'normal');
  await D.recordMiniGameScore('battle', 'normal', 120); const a2 = D.getLocalBest('battle', 'normal');
  rec('FE-31', `150後=${a1}、120後=${a2}、送信=${DF.calls.length}回`, a1 === 150 && a2 === 150 && DF.calls.length === 2);
  LS.setItem(BEST, JSON.stringify({ just: { normal: 300 } }));
  await D.recordMiniGameScore('just', 'normal', 200); const j1 = D.getLocalBest('just', 'normal');
  await D.recordMiniGameScore('just', 'normal', 400); const j2 = D.getLocalBest('just', 'normal');
  rec('FE-32', `200後=${j1}、400後=${j2}`, j1 === 200 && j2 === 200);
  LS.clear(); DF = makeFetch(() => resp(200, {}));
  await D.recordMiniGameScore('battle', 'normal', 12.6);
  rec('FE-33', `ローカル=${D.getLocalBest('battle', 'normal')}、送信本文=${DF.calls[0].opts.body}`, D.getLocalBest('battle', 'normal') === 13 && JSON.parse(DF.calls[0].opts.body).score === 13);
  DF = makeFetch(() => { throw new TypeError('Failed to fetch'); });
  try { await D.recordMiniGameScore('battle', 'normal', 200); rec('FE-34', '例外なし', true); } catch (e) { rec('FE-34', '例外: ' + e.message, false); }
  DF = makeFetch(() => resp(200, {})); LS.clear(); LS.failSet = true;
  try { await D.recordMiniGameScore('battle', 'normal', 50); rec('FE-35', `例外なし（送信=${DF.calls.length}回）`, true); } catch (e) { rec('FE-35', '例外: ' + e.message, false); }
  LS.failSet = false;

  // ===== MyPage.tsx
  const myFile = path.join(FE, 'src/pages/MyPage.tsx');
  const mySrc = 'type MiniGameId = string; type DifficultyId = string; type BestScoreMapV2 = any;\n' +
    between(myFile, /^const LOCAL_BEST_STORAGE_KEY_V2/, /^const GAME_META/) + '\n' +
    between(myFile, /^function formatScoreValue/, /^export default function MyPage/);
  const MG = { localStorage: makeStorage(), fetch: null };
  const P = loadModule(mySrc, ['formatScoreValue', 'readLocalBestV2'], {}, MG);
  rec('FE-40', fmt(P.formatScoreValue('battle', undefined)), P.formatScoreValue('battle', undefined) === '未記録');
  const f41 = [P.formatScoreValue('just', 1500), P.formatScoreValue('just', 0)];
  rec('FE-41', fmt(f41), eq(f41, ['±1.500秒', '±0.000秒']));
  rec('FE-42', fmt(P.formatScoreValue('battle', 12345)), P.formatScoreValue('battle', 12345) === '12,345', 'toLocaleString は実行環境のロケールに依存（ja-JP・en-US では 12,345）');
  const f43 = [P.formatScoreValue('whack', 80), P.formatScoreValue('sort', 7), P.formatScoreValue('flash', 5)];
  rec('FE-43', fmt(f43), eq(f43, ['80点', '7コンボ', '5連続']));
  const ML = MG.localStorage;
  ML.setItem('item_journal_minigame_best_v2', JSON.stringify({ whack: { hard: 9 } }));
  rec('FE-44', fmt(P.readLocalBestV2()), eq(P.readLocalBestV2(), { whack: { hard: 9 } }));
  ML.clear(); ML.setItem('item_journal_minigame_best_v1', JSON.stringify({ battle: 100 }));
  rec('FE-45', fmt(P.readLocalBestV2()), eq(P.readLocalBestV2(), { battle: { normal: 100 } }));
  ML.setItem('item_journal_minigame_best_v1', JSON.stringify({ battle: 'x', whack: 3 }));
  rec('FE-46', fmt(P.readLocalBestV2()), eq(P.readLocalBestV2(), { whack: { normal: 3 } }));
  ML.clear(); const e1 = P.readLocalBestV2(); ML.setItem('item_journal_minigame_best_v2', '{bad'); const e2 = P.readLocalBestV2();
  rec('FE-47', `空→${fmt(e1)}、壊れた→${fmt(e2)}`, eq(e1, {}) && eq(e2, {}));

  // ===== Login.tsx
  const loginFile = path.join(FE, 'src/pages/Login.tsx');
  const L = loadModule(between(loginFile, /^function formatRemainingTime/, /^export default function Login/), ['formatRemainingTime'], {}, { localStorage: null, fetch: null });
  const f50 = [30, 59].map(L.formatRemainingTime); rec('FE-50', fmt(f50), eq(f50, ['あと30秒', 'あと59秒']));
  const f51 = [60, 61, 3600].map(L.formatRemainingTime); rec('FE-51', fmt(f51), eq(f51, ['あと約1分（60秒）', 'あと約2分（61秒）', 'あと約60分（3600秒）']));

  fs.writeFileSync(__dirname + '/fe_results.json', JSON.stringify(results, null, 1));
  const fail = results.filter((x) => !x.pass);
  console.log(`FE: ${results.length}件 実行、合格 ${results.length - fail.length}、不合格 ${fail.length}`);
  for (const f of fail) console.log('  ×', f.id, f.actual);
}
main().catch((e) => { console.error(e); process.exit(1); });
