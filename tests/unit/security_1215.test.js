// サーバー側のセキュリティ修正（2026-12-15）の確認：秘密鍵・CSRF（415）・レートリミット（429）・CORS・旧画面の配信
// 使い方: node tests/unit/security_1215.test.js
// DBは使わない（src/db.js を差し替える）。結果は security_1215_results.json に保存する
const path = require('path');
const fs = require('fs');
const Module = require('module');
const { spawnSync } = require('child_process');

const SRC = path.join(__dirname, '../../src/index.js');
const DB = path.join(__dirname, '../../src/db.js');
const results = [];
function rec(id, actual, pass, note = '') {
  results.push({ id, actual, pass: !!pass, note });
}

// ---- SC-01〜SC-03：秘密鍵（別プロセスで起動して確かめる） ----
function startCheck(env) {
  const r = spawnSync(process.execPath, ['-e', `
    const Module = require('module');
    const orig = Module._load;
    Module._load = function (req, parent, isMain) {
      if (req === './db') return { pool: { query: async () => ({ rows: [] }), on() {} }, query: async () => ({ rows: [] }), initDatabase: () => new Promise(() => {}) };
      return orig.apply(this, arguments);
    };
    require(${JSON.stringify(SRC)});
    setTimeout(() => { console.log('STARTED'); process.exit(0); }, 300);
  `], { env: { PATH: process.env.PATH, ...env }, encoding: 'utf8', cwd: path.dirname(SRC) });
  return { code: r.status, out: (r.stdout + r.stderr).trim() };
}

let r = startCheck({ RENDER: 'true' });
// 指摘事項_31 ERR-02：JWT_SECRET が必須なのは ENABLE_BEARER_AUTH=1 のときだけになった
rec('SC-01', `exit=${r.code}`, r.code !== 0 && /SESSION_SECRET/.test(r.out) && !/JWT_SECRET/.test(r.out), '本番（RENDER）で SESSION_SECRET が未設定なら起動しない（JWT を止めている間は JWT_SECRET は求めない）');
r = startCheck({ NODE_ENV: 'production', SESSION_SECRET: 'x'.repeat(64), ENABLE_BEARER_AUTH: '1' });
rec('SC-02', `exit=${r.code}`, r.code !== 0 && /JWT_SECRET/.test(r.out), '本番で ENABLE_BEARER_AUTH=1 なのに JWT_SECRET が未設定なら起動しない');
r = startCheck({ RENDER: 'true', SESSION_SECRET: 'a'.repeat(64), JWT_SECRET: 'b'.repeat(64) });
rec('SC-03', `exit=${r.code}`, r.code === 0 && /STARTED/.test(r.out), '両方設定すれば起動する');

// ---- ここから同じプロセスで起動して、HTTPで確かめる ----
async function main() {
  process.env.RATE_LIMIT_AI_PER_MINUTE = '2';
  process.env.RATE_LIMIT_SIGNUP_PER_HOUR = '2';
  process.env.CHROME_EXTENSION_IDS = 'abcdefghijklmnopabcdefghijklmnop';
  process.env.PORT = '0';
  delete process.env.RENDER;
  delete process.env.NODE_ENV;
  delete process.env.DEV_MOCK;

  // db.js を差し替え、listen したサーバーを受け取る
  let server;
  const origLoad = Module._load;
  Module._load = function (req) {
    if (req === './db') {
      return { pool: { query: async () => ({ rows: [] }), on() {} }, query: async () => ({ rows: [] }), initDatabase: async () => {} };
    }
    return origLoad.apply(this, arguments);
  };
  const express = require(path.join(path.dirname(SRC), 'node_modules/express'));
  const origListen = express.application.listen;
  const ready = new Promise((resolve) => {
    express.application.listen = function (...args) {
      server = origListen.call(this, 0, () => resolve());
      return server;
    };
  });
  const quiet = console.log;
  console.log = () => {};
  require(SRC);
  await ready;
  console.log = quiet;
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, { headers = {}, body } = {}) => {
    const res = await fetch(base + p, { method, headers, body });
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { data = text.slice(0, 40); }
    return { status: res.status, data };
  };
  const JSON_H = { 'Content-Type': 'application/json' };

  // CSRF：状態を変えるAPIは application/json 以外を415
  let x = await call('POST', '/api/favorites', { headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'keyword=a&url=https://a.example' });
  rec('SC-10', `${x.status}`, x.status === 415, 'フォーム形式のお気に入り登録は415');
  x = await call('POST', '/api/favorites', { headers: { 'Content-Type': 'text/plain' }, body: '{"keyword":"a"}' });
  rec('SC-11', `${x.status}`, x.status === 415, 'text/plain（単純リクエスト）は415');
  x = await call('POST', '/api/favorites', { headers: JSON_H, body: '{"keyword":"a","url":"https://a.example"}' });
  rec('SC-12', `${x.status}`, x.status === 401, 'application/json なら認証の確認に進む（未ログインで401）');
  x = await call('DELETE', '/api/favorites/1');
  rec('SC-13', `${x.status}`, x.status === 415, 'ヘッダーなしのDELETEは415');
  x = await call('DELETE', '/api/favorites/1', { headers: JSON_H });
  rec('SC-14', `${x.status}`, x.status === 401, 'application/json のDELETEは認証の確認に進む（本文なしでも判定できる）');
  x = await call('POST', '/api/logout');
  rec('SC-15', `${x.status}`, x.status === 415, 'ヘッダーなしのログアウトは415');
  x = await call('POST', '/api/logout', { headers: JSON_H });
  rec('SC-16', `${x.status}`, x.status === 200, 'application/json のログアウトは200');
  x = await call('POST', '/api/minigame-scores', { headers: { 'Content-Type': 'application/json; charset=utf-8' }, body: '{}' });
  rec('SC-17', `${x.status}`, x.status === 401, 'charset 付きの application/json も受け付ける');
  x = await call('POST', '/api/minigame-scores', { headers: { 'Content-Type': 'text/plain' }, body: '{}' });
  rec('SC-18', `${x.status}`, x.status === 415, 'スコア保存も text/plain は415');

  // CORS
  x = await call('POST', '/api/logout', { headers: { ...JSON_H, Origin: 'chrome-extension://zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz' } });
  rec('SC-20', `${x.status}`, x.status === 403, '登録していない拡張機能のOriginは403');
  x = await call('POST', '/api/logout', { headers: { ...JSON_H, Origin: 'chrome-extension://abcdefghijklmnopabcdefghijklmnop' } });
  rec('SC-21', `${x.status}`, x.status === 200, 'CHROME_EXTENSION_IDS の拡張機能は許可');
  x = await call('POST', '/api/logout', { headers: { ...JSON_H, Origin: 'https://cross-border-ec-finder-evil.vercel.app' } });
  rec('SC-22', `${x.status}`, x.status === 403, '第三者が作れる cross-border-ec-finder-*.vercel.app は403');
  x = await call('POST', '/api/logout', { headers: { ...JSON_H, Origin: 'https://item-journal.com' } });
  rec('SC-23', `${x.status}`, x.status === 200, '本番の独自ドメインは許可');

  // レートリミット（検索・相場チェックは合わせて数える。上限2回/分にして確認）
  const a1 = await call('POST', '/api/smart-search', { headers: JSON_H, body: '{}' });
  const a2 = await call('POST', '/api/market-price', { headers: JSON_H, body: '{}' });
  const a3 = await call('POST', '/api/smart-search', { headers: JSON_H, body: '{}' });
  rec('SC-30', `${a1.status},${a2.status},${a3.status} retryAfterSec=${a3.data && a3.data.retryAfterSec}`,
    a1.status === 400 && a2.status === 400 && a3.status === 429 && a3.data.retryAfterSec > 0,
    '検索・相場チェック合わせて3回目は429（retryAfterSec 付き）');
  const s1 = await call('POST', '/api/signup', { headers: JSON_H, body: '{}' });
  const s2 = await call('POST', '/api/signup', { headers: JSON_H, body: '{}' });
  const s3 = await call('POST', '/api/signup', { headers: JSON_H, body: '{}' });
  rec('SC-31', `${s1.status},${s2.status},${s3.status}`, s1.status === 400 && s2.status === 400 && s3.status === 429, '新規登録も上限を超えると429');
  x = await call('GET', '/api/search?keyword=test');
  rec('SC-32', `${x.status}`, x.status === 200, '/api/search（Claude APIを使わない）は制限しない');

  // 旧画面の配信停止
  x = await call('GET', '/mypage.html');
  rec('SC-40', `${x.status}`, x.status === 404, '旧画面 mypage.html は配信しない');
  x = await call('GET', '/search.html');
  rec('SC-41', `${x.status}`, x.status === 404, '旧画面 search.html は配信しない');

  server.close();
}

main()
  .catch((err) => rec('SC-ERR', String(err && err.stack), false))
  .finally(() => {
    fs.writeFileSync(path.join(__dirname, 'security_1215_results.json'), JSON.stringify(results, null, 2));
    const ng = results.filter((x) => !x.pass);
    console.log(`SC: ${results.length}件 実行、合格 ${results.length - ng.length}、不合格 ${ng.length}`);
    ng.forEach((x) => console.log('  ×', x.id, x.actual, x.note));
    process.exit(ng.length ? 1 : 0);
  });
