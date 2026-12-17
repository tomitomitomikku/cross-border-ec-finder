// 指摘事項_17 への対応（2026-12-16）の確認：ランキングの匿名化・お気に入り削除の404・スコアのUPSERT と上限・
// ログイン/新規登録の Content-Type・ログインの IP 単位の上限・セキュリティヘッダー・DB停止中の縮退
// 使い方: node tests/unit/review17_1216.test.js
// DBは使わない（src/db.js を差し替える）。結果は review17_1216_results.json に保存する
const path = require('path');
const fs = require('fs');
const Module = require('module');

const SRC = path.join(__dirname, '../../src/index.js');
const SRC_MODULES = path.join(path.dirname(SRC), 'node_modules');
const results = [];
function rec(id, actual, pass, note = '') {
  results.push({ id, actual, pass: !!pass, note });
}

async function main() {
  process.env.PORT = '0';
  process.env.RATE_LIMIT_LOGIN_FAILURES_PER_HOUR = '3';
  delete process.env.RENDER;
  delete process.env.NODE_ENV;
  delete process.env.DEV_MOCK;
  delete process.env.SESSION_SECRET;
  delete process.env.JWT_SECRET;
  process.env.ENABLE_BEARER_AUTH = '1'; // このテストは Bearer で本人を表す（指摘事項_23 SEC-01 で既定は無効になった）
  const SECRET = 'kari-no-himitsu-kagi'; // 開発時のフォールバック（index.js と同じ）

  // ---- db.js の差し替え。SQL を記録し、応答は handler で決める
  const state = { sessionFails: false, calls: [], handler: () => ({ rows: [], rowCount: 0 }) };
  const pool = {
    on() {},
    query: async (text, params) => {
      const sql = typeof text === 'string' ? text : (text && text.text) || '';
      if (/session/i.test(sql) && state.sessionFails) {
        throw Object.assign(new Error('connect ECONNREFUSED (DB停止のテスト)'), { code: 'ECONNREFUSED' });
      }
      return { rows: [], rowCount: 0 };
    },
    connect: async () => ({ query: async () => ({ rows: [] }), release() {} })
  };
  const query = async (sql, params) => {
    state.calls.push({ sql, params });
    return state.handler(sql, params);
  };

  let server;
  const origLoad = Module._load;
  Module._load = function (req) {
    if (req === './db') return { pool, query, initDatabase: async () => {} };
    return origLoad.apply(this, arguments);
  };
  const express = require(path.join(SRC_MODULES, 'express'));
  const origListen = express.application.listen;
  const ready = new Promise((resolve) => {
    express.application.listen = function () {
      server = origListen.call(this, 0, () => resolve());
      return server;
    };
  });
  const quietLog = console.log;
  const quietErr = console.error;
  console.log = () => {};
  console.error = () => {};
  require(SRC);
  await ready;

  const jwt = require(path.join(SRC_MODULES, 'jsonwebtoken'));
  const signature = require(path.join(SRC_MODULES, 'cookie-signature'));
  const bearer = (userId) => ({ Authorization: `Bearer ${jwt.sign({ userId }, SECRET)}` });
  const sessionCookie = { Cookie: `connect.sid=${encodeURIComponent('s:' + signature.sign('test-sid', SECRET))}` };

  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, { headers = {}, body } = {}) => {
    const res = await fetch(base + p, { method, headers, body });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = text.slice(0, 60); }
    return { status: res.status, data, headers: res.headers };
  };
  const JSON_H = { 'Content-Type': 'application/json' };

  // ---- RV-01〜03：ランキング（SEC-01）
  state.handler = (sql) => /FROM minigame_scores m/.test(sql)
    ? { rows: [
        { user_id: 7, email: 'taro.yamada.s2400123@example.ac.jp', score: 900, updated_at: '2026-12-16' },
        { user_id: 8, email: 'hanako@example.com', score: 800, updated_at: '2026-12-16' }
      ] }
    : { rows: [] };
  state.calls = [];
  let x = await call('GET', '/api/minigame-ranking?gameId=battle&difficulty=normal', { headers: bearer(7) });
  const r0 = (x.data && x.data.ranking) || [];
  const text = JSON.stringify(x.data);
  rec('RV-01', text.slice(0, 160),
    x.status === 200 && r0.length === 2 && !/taro|hanako|@/.test(text) && r0.every((e) => !('userId' in e)),
    '応答にメールアドレス由来の名前・userId を含まない');
  rec('RV-02', `${r0.map((e) => e.displayName).join(', ')}`,
    r0.every((e) => /^Player-[0-9a-f]{6}$/.test(e.displayName)) && r0[0].displayName !== r0[1].displayName,
    '表示名は Player-xxxxxx の匿名名で、人ごとに違う');
  rec('RV-03', `isMe=${r0.map((e) => e.isMe).join(',')}`, r0[0].isMe === true && r0[1].isMe === false, '本人の行だけ isMe=true');
  const sqlNoEmail = state.calls.every((c) => !/email/i.test(c.sql));
  x = await call('GET', '/api/minigame-ranking?gameId=battle&difficulty=normal');
  rec('RV-04', `未ログイン isMe=${((x.data && x.data.ranking) || []).map((e) => e.isMe).join(',')}、SQLにemailなし=${sqlNoEmail}`,
    x.status === 200 && x.data.ranking.every((e) => e.isMe === false) && sqlNoEmail, '未ログインでは全員 isMe=false。SQLで email を読まない');

  // ---- RV-05〜06：お気に入り削除（ERR-02②）
  state.handler = (sql) => /DELETE FROM favorites/.test(sql) ? { rows: [], rowCount: 0 } : { rows: [] };
  x = await call('DELETE', '/api/favorites/5', { headers: { ...JSON_H, ...bearer(7) } });
  rec('RV-05', `${x.status} ${JSON.stringify(x.data)}`, x.status === 404, '他人のID・存在しないID（rowCount=0）は404');
  state.handler = (sql) => /DELETE FROM favorites/.test(sql) ? { rows: [], rowCount: 1 } : { rows: [] };
  x = await call('DELETE', '/api/favorites/5', { headers: { ...JSON_H, ...bearer(7) } });
  rec('RV-06', `${x.status} ${JSON.stringify(x.data)}`, x.status === 200, '自分のお気に入りは200');

  // ---- RV-07〜10：スコア保存（ERR-02①・SEC-07）
  state.calls = [];
  state.handler = (sql) => /ON CONFLICT/.test(sql) ? { rows: [{ score: 50, inserted: true }] } : { rows: [] };
  x = await call('POST', '/api/minigame-scores', { headers: { ...JSON_H, ...bearer(7) }, body: JSON.stringify({ gameId: 'battle', difficulty: 'normal', score: 50 }) });
  const upsert = state.calls.find((c) => /INSERT INTO minigame_scores/.test(c.sql));
  rec('RV-07', `${x.status} ${x.data && x.data.message}`,
    x.status === 200 && x.data.updated === true && upsert && /ON CONFLICT \(user_id, game_id, difficulty\)/.test(upsert.sql) && /EXCLUDED\.score > minigame_scores\.score/.test(upsert.sql),
    '1文の UPSERT で保存する（高いほど良いゲーム）');
  state.calls = [];
  state.handler = (sql) => /ON CONFLICT/.test(sql) ? { rows: [] } : /SELECT score/.test(sql) ? { rows: [{ score: 120 }] } : { rows: [] };
  x = await call('POST', '/api/minigame-scores', { headers: { ...JSON_H, ...bearer(7) }, body: JSON.stringify({ gameId: 'just', difficulty: 'normal', score: 300 }) });
  const upsertJust = state.calls.find((c) => /INSERT INTO minigame_scores/.test(c.sql));
  rec('RV-08', `${x.status} ${x.data && x.data.message} bestScore=${x.data && x.data.bestScore}`,
    x.status === 200 && x.data.updated === false && x.data.bestScore === 120 && /EXCLUDED\.score < minigame_scores\.score/.test(upsertJust.sql),
    '更新されないときは「自己ベスト維持」と今の記録を返す（低いほど良いゲームは < で比べる）');
  // 同時送信の再現はDBなしではできないため、SQL が SELECT→INSERT の2段階になっていないことで確かめる
  rec('RV-09', `SQLの数=${state.calls.length}（1件目: ${state.calls[0] && state.calls[0].sql.trim().split('\n')[0]}）`,
    state.calls.length === 2 && /INSERT/.test(state.calls[0].sql), '先に SELECT してから INSERT する手順（競合の原因）をやめ、最初の SQL が UPSERT になっている');
  state.handler = () => ({ rows: [] });
  x = await call('POST', '/api/minigame-scores', { headers: { ...JSON_H, ...bearer(7) }, body: JSON.stringify({ gameId: 'battle', difficulty: 'normal', score: 2147483648 }) });
  rec('RV-10', `${x.status}`, x.status === 400, 'INTEGER の上限（2147483647）を超えるスコアは400');

  // ---- RV-17〜18：転売ヤー叩きのゲームごとの上限
  state.handler = (sql) => /ON CONFLICT/.test(sql) ? { rows: [{ score: 540, inserted: true }] } : { rows: [] };
  x = await call('POST', '/api/minigame-scores', { headers: { ...JSON_H, ...bearer(7) }, body: JSON.stringify({ gameId: 'whack', difficulty: 'normal', score: 540 }) });
  const okMax = x.status;
  x = await call('POST', '/api/minigame-scores', { headers: { ...JSON_H, ...bearer(7) }, body: JSON.stringify({ gameId: 'whack', difficulty: 'normal', score: 541 }) });
  rec('RV-17', `540→${okMax}、541→${x.status}`, okMax === 200 && x.status === 400, '転売ヤー叩き NORMAL は、ルール上の最大（(floor(10000/850)+1)×3×15＝540点）までは保存し、超えると400');
  x = await call('POST', '/api/minigame-scores', { headers: { ...JSON_H, ...bearer(7) }, body: JSON.stringify({ gameId: 'whack', difficulty: 'ex', score: 1260 }) });
  const exMax = x.status;
  x = await call('POST', '/api/minigame-scores', { headers: { ...JSON_H, ...bearer(7) }, body: JSON.stringify({ gameId: 'battle', difficulty: 'normal', score: 2147483647 }) });
  rec('RV-18', `whack EX 1260→${exMax}、battle 2147483647→${x.status}`, exMax === 200 && x.status === 200, '難易度ごとの上限（EX は1260点）。数字バトルは INTEGER の上限まで受け付ける');
  state.handler = () => ({ rows: [] });

  // ---- RV-11〜12：ログイン・新規登録の Content-Type（SEC-03①）
  x = await call('POST', '/api/login', { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'email=a%40b.c&password=x' });
  rec('RV-11', `${x.status}`, x.status === 415, 'フォーム形式のログインは415（ログインCSRF対策）');
  x = await call('POST', '/api/signup', { headers: { 'Content-Type': 'text/plain' }, body: '{"email":"a@b.c","password":"password1"}' });
  rec('RV-12', `${x.status}`, x.status === 415, 'text/plain の新規登録は415');

  // ---- RV-13：ログインの IP 単位の上限（SEC-04）。別々のアドレスで失敗を重ねる
  state.handler = () => ({ rows: [] });
  const statuses = [];
  for (let i = 0; i < 4; i++) {
    x = await call('POST', '/api/login', { headers: JSON_H, body: JSON.stringify({ email: `spray${i}@example.com`, password: 'wrong-password' }) });
    statuses.push(x.status);
  }
  rec('RV-13', statuses.join(','), statuses.slice(0, 3).every((s) => s === 401) && statuses[3] === 429,
    '同じIPから別々のアドレスで3回失敗すると、4回目は429（上限は RATE_LIMIT_LOGIN_FAILURES_PER_HOUR=3 で確認）');

  // ---- RV-14：セキュリティヘッダー（SEC-05）
  x = await call('GET', '/api/search?keyword=header-check');
  const h = x.headers;
  rec('RV-14', `nosniff=${h.get('x-content-type-options')}、XFO=${h.get('x-frame-options')}、CSP=${h.get('content-security-policy')}`,
    h.get('x-content-type-options') === 'nosniff' && h.get('x-frame-options') === 'DENY' && /frame-ancestors 'none'/.test(h.get('content-security-policy') || '') && h.get('referrer-policy'),
    'API の応答に基本のセキュリティヘッダーが付く');

  // ---- RV-15〜16：DB停止中の縮退（ERR-02③）。セッションの読み込みを失敗させる
  state.sessionFails = true;
  x = await call('GET', '/api/search?keyword=test', { headers: sessionCookie });
  rec('RV-15', `${x.status}`, x.status === 200, 'セッションを読めなくても、ログイン不要の検索リンク（/api/search）は200');
  x = await call('POST', '/api/favorites', { headers: { ...JSON_H, ...sessionCookie }, body: JSON.stringify({ keyword: 'a', url: 'https://a.example' }) });
  rec('RV-16', `${x.status}`, x.status === 500, 'ログインが必要なAPIは、今までどおりエラー（500）');
  state.sessionFails = false;

  console.log = quietLog;
  console.error = quietErr;
  server.close();

  const out = path.join(__dirname, 'review17_1216_results.json');
  fs.writeFileSync(out, JSON.stringify(results, null, 2));
  for (const r of results) console.log(`${r.pass ? '○' : '×'} ${r.id} ${r.note} → ${r.actual}`);
  const ng = results.filter((r) => !r.pass).length;
  console.log(`RV: ${results.length}件 実行、合格 ${results.length - ng}、不合格 ${ng}`);
  process.exit(ng === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
