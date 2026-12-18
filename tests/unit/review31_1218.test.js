// 指摘事項_31 への対応（2026-12-18）の確認：JWT_SECRET の必須条件（ERR-02）・AI の API の415（SEC-02）・
// 為替レートのキャッシュとログイン不要の GET の上限（SEC-03）・キャッシュのキーの正規化（SEC-04）・
// セッションCookieの属性の共通化（SEC-05）
// 使い方: node tests/unit/review31_1218.test.js
// DBは使わない（src/db.js を差し替える）。結果は review31_1218_results.json に保存する
const path = require('path');
const fs = require('fs');
const Module = require('module');
const { spawnSync } = require('child_process');

const SRC = path.join(__dirname, '../../src/index.js');
const SRC_MODULES = path.join(path.dirname(SRC), 'node_modules');
const results = [];
function rec(id, actual, pass, note = '') {
  results.push({ id, actual, pass: !!pass, note });
}

// ---- R31-01：JWT を止めている本番は JWT_SECRET なしで起動する（別プロセス） ----
function startCheck(env) {
  const r = spawnSync(process.execPath, ['-e', `
    const Module = require('module');
    const orig = Module._load;
    Module._load = function (req) {
      if (req === './db') return { pool: { query: async () => ({ rows: [] }), on() {} }, query: async () => ({ rows: [] }), initDatabase: () => new Promise(() => {}) };
      return orig.apply(this, arguments);
    };
    try { require(${JSON.stringify(SRC)}); console.log('STARTED'); process.exit(0); }
    catch (e) { console.log('ERR:' + e.message); process.exit(1); }
  `], { env: { PATH: process.env.PATH, PORT: '0', ...env }, encoding: 'utf8', timeout: 20000 });
  return { code: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

async function main() {
  const s = startCheck({ RENDER: 'true', SESSION_SECRET: 'a'.repeat(64) });
  rec('R31-01', `exit=${s.code} ${s.out.trim().split('\n').pop().slice(0, 60)}`, s.code === 0 && /STARTED/.test(s.out),
    '本番で ENABLE_BEARER_AUTH 未設定なら、JWT_SECRET がなくても起動する（SESSION_SECRET は必須のまま。SC-01・SC-02）');

  // ---- ここから同じプロセスで起動して、HTTPで確かめる ----
  process.env.PORT = '0';
  delete process.env.RENDER;
  delete process.env.NODE_ENV;
  delete process.env.DEV_MOCK;
  delete process.env.SESSION_SECRET;
  delete process.env.JWT_SECRET;
  delete process.env.ENABLE_BEARER_AUTH;
  process.env.ANTHROPIC_API_KEY = 'test-key';
  process.env.RATE_LIMIT_PUBLIC_PER_MINUTE = '4';
  process.env.RATE_LIMIT_AI_PER_MINUTE = '50';
  process.env.RATE_LIMIT_AI_PER_HOUR = '50';

  const bcrypt = require(path.join(SRC_MODULES, 'bcrypt'));
  const passwordHash = await bcrypt.hash('correct-password', 4);
  const handler = (sql) => /FROM users WHERE LOWER\(email\)/.test(sql)
    ? { rows: [{ id: 7, email: 'user@example.com', password_hash: passwordHash }] }
    : { rows: [] };
  const pool = { on() {}, query: async () => ({ rows: [], rowCount: 0 }), connect: async () => ({ query: async () => ({ rows: [] }), release() {} }) };

  // Claude API の差し替え（呼ばれた回数を数える）
  const Anthropic = require(path.join(SRC_MODULES, '@anthropic-ai/sdk'));
  let claudeCalls = 0;
  Anthropic.Anthropic.Messages.prototype.create = async function (params) {
    claudeCalls += 1;
    const text = params.max_tokens === 2000
      ? '{"sufficient": false, "message": "キーワード不足、正式な商品名を入力してください"}'
      : '{"keyword":"x","intent":"current","results":[]}';
    return { content: [{ type: 'text', text }] };
  };

  // 外部の為替APIの差し替え（それ以外の fetch はそのまま通す）
  const realFetch = globalThis.fetch;
  let rateCalls = 0;
  let rateFail = true;
  globalThis.fetch = async (url, opts) => {
    if (String(url).includes('exchangerate-api.com')) {
      rateCalls += 1;
      if (rateFail) return { ok: false, status: 503, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ rates: { JPY: 151.5 } }) };
    }
    return realFetch(url, opts);
  };

  let server;
  const origLoad = Module._load;
  Module._load = function (req) {
    if (req === './db') return { pool, query: async (sql, params) => handler(sql, params), initDatabase: async () => {} };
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

  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, { headers = {}, body } = {}) => {
    const res = await realFetch(base + p, { method, headers, body });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = text.slice(0, 60); }
    return { status: res.status, data, headers: res.headers };
  };
  const JSON_H = { 'Content-Type': 'application/json' };

  // ---- R31-02〜03：AI の API も application/json 以外は415（SEC-02）
  let x = await call('POST', '/api/smart-search', { headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ text: 'test' }) });
  const before = claudeCalls;
  rec('R31-02', `${x.status} ${JSON.stringify(x.data)}、Claude の呼び出し=${claudeCalls - before}回`, x.status === 415 && claudeCalls === before,
    '/api/smart-search に text/plain で送ると415（Claude API は呼ばない）');
  x = await call('POST', '/api/market-price', { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'text=Switch' });
  rec('R31-03', `${x.status} ${JSON.stringify(x.data)}`, x.status === 415, '/api/market-price にフォーム形式で送ると415');

  // ---- R31-04：キャッシュのキーの正規化（SEC-04）
  claudeCalls = 0;
  const a = await call('POST', '/api/smart-search', { headers: JSON_H, body: JSON.stringify({ text: '  Nintendo　Switch   有機EL ', scope: 'global' }) });
  const b = await call('POST', '/api/smart-search', { headers: JSON_H, body: JSON.stringify({ text: 'nintendo switch 有機el', scope: 'global' }) });
  const c = await call('POST', '/api/smart-search', { headers: JSON_H, body: JSON.stringify({ text: 'ＮＩＮＴＥＮＤＯ SWITCH 有機ＥＬ', scope: 'global' }) });
  rec('R31-04', `状態=${a.status},${b.status},${c.status}、Claude の呼び出し=${claudeCalls}回`, a.status === 200 && b.status === 200 && c.status === 200 && claudeCalls === 1,
    '前後の空白・連続する空白（全角を含む）・大文字小文字・全角英字の違いは同じキャッシュを使う（JSON の検索は200のまま）');

  // ---- R31-05：為替レートのキャッシュ（SEC-03①）
  x = await call('GET', '/api/exchange-rate');
  const first = `${x.status}`;
  rateFail = false;
  const y = await call('GET', '/api/exchange-rate');
  const z = await call('GET', '/api/exchange-rate');
  rec('R31-05', `取得前の失敗=${first}、成功=${y.status} ${JSON.stringify(y.data)}、2回目=${z.status} ${JSON.stringify(z.data)}、外部APIの呼び出し=${rateCalls}回`,
    first === '500' && y.status === 200 && y.data.usdToJpy === 151.5 && z.status === 200 && z.data.usdToJpy === 151.5 && rateCalls === 2,
    'キャッシュがないときの失敗は500。成功した値は60分キャッシュし、2回目は外部APIを呼ばない');

  // ---- R31-06：ログイン不要の GET の上限（SEC-03②）。R31-05 で為替に3回使っている（上限4回/分）
  const st = [];
  for (let i = 0; i < 3; i += 1) st.push((await call('GET', '/api/exchange-rate')).status);
  const sr = await call('GET', '/api/search?keyword=limit-check');
  rec('R31-06', `為替 4〜6回目=${st.join(',')}、続けて /api/search=${sr.status}`,
    st[0] === 200 && st[1] === 429 && st[2] === 429 && sr.status === 429 && sr.data && sr.data.retryAfterSec > 0,
    'RATE_LIMIT_PUBLIC_PER_MINUTE=4 で、同じIPの5回目から429（為替・過去の相場のリンク・ランキングで合わせて数える）');

  // ---- R31-07：Cookie の属性が発行と削除で同じ（SEC-05）
  x = await call('POST', '/api/login', { headers: JSON_H, body: JSON.stringify({ email: 'user@example.com', password: 'correct-password' }) });
  const issued = x.headers.get('set-cookie') || '';
  const sid = /connect\.sid=([^;]+)/.exec(issued)[1];
  x = await call('POST', '/api/logout', { headers: { ...JSON_H, Cookie: `connect.sid=${sid}` } });
  const cleared = x.headers.get('set-cookie') || '';
  const attrs = (h) => h.split(';').slice(1).map((v) => v.trim()).filter((v) => !/^(Expires|Max-Age)=/i.test(v)).sort().join('; ');
  rec('R31-07', `発行=${attrs(issued)}／削除=${attrs(cleared)}`, attrs(issued) === attrs(cleared) && /Path=\//.test(issued) && /HttpOnly/.test(issued),
    'ログインで発行した Cookie と、ログアウトで消す Cookie の属性（Path・HttpOnly・SameSite・Secure）が同じ（期限を除く）');

  console.log = quietLog;
  console.error = quietErr;
  server.close();

  // ---- R31-08：本番の属性も同じ定数から作る（ソースの確認）
  const src = fs.readFileSync(SRC, 'utf8');
  const uses = (src.match(/SESSION_COOKIE_OPTIONS/g) || []).length;
  rec('R31-08', `SESSION_COOKIE_OPTIONS の参照=${uses}箇所、clearCookie の引数=${/clearCookie\(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS\)/.test(src)}`,
    uses >= 3 && /\.\.\.SESSION_COOKIE_OPTIONS/.test(src) && /clearCookie\(SESSION_COOKIE_NAME, SESSION_COOKIE_OPTIONS\)/.test(src),
    '本番（Secure・SameSite=None）でも、発行と削除が同じ定数を使う');

  const out = path.join(__dirname, 'review31_1218_results.json');
  fs.writeFileSync(out, JSON.stringify(results, null, 2));
  for (const r of results) console.log(`${r.pass ? '○' : '×'} ${r.id} ${r.note} → ${r.actual}`);
  const ng = results.filter((r) => !r.pass).length;
  console.log(`R31: ${results.length}件 実行、合格 ${results.length - ng}、不合格 ${ng}`);
  process.exit(ng === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
