// Claude の応答の JSON 抽出・リトライ・502（2026-12-18、Yuto のコミット 6578b11・41177e6）の確認
// 使い方: node tests/unit/claude_retry.test.js
// Claude API（messages.create）を差し替え、応答の中身を変えて確かめる。DBは使わない。
// 結果は claude_retry_results.json に保存する
const path = require('path');
const fs = require('fs');
const Module = require('module');

const SRC = path.join(__dirname, '../../src/index.js');
const SRC_MODULES = path.join(path.dirname(SRC), 'node_modules');
const results = [];
const rec = (id, actual, pass, note = '') => results.push({ id, actual, pass: !!pass, note });

async function main() {
  process.env.PORT = '0';
  delete process.env.RENDER;
  delete process.env.NODE_ENV;
  delete process.env.DEV_MOCK;
  process.env.ANTHROPIC_API_KEY = 'test-key';
  process.env.RATE_LIMIT_AI_PER_MINUTE = '100';
  process.env.RATE_LIMIT_AI_PER_HOUR = '100';
  process.env.CACHE_MINUTES = '0'; // キャッシュを使わず、毎回 Claude を呼ぶ

  // Claude API の差し替え。queue の文を順に返し、渡された引数を記録する
  const Anthropic = require(path.join(SRC_MODULES, '@anthropic-ai/sdk'));
  const calls = [];
  let queue = [];
  Anthropic.Anthropic.Messages.prototype.create = async function (params) {
    calls.push(JSON.parse(JSON.stringify(params)));
    const text = queue.shift();
    return { content: [{ type: 'text', text }] };
  };

  let server;
  const origLoad = Module._load;
  Module._load = function (req) {
    if (req === './db') return { pool: { on() {}, query: async () => ({ rows: [] }) }, query: async () => ({ rows: [] }), initDatabase: async () => {} };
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
  try {
    require(SRC);
    await ready;
    const base = `http://127.0.0.1:${server.address().port}`;
    const post = async (p, body) => {
      const res = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return { status: res.status, data: await res.json() };
    };
    const SMART_OK = '{"keyword":"x","intent":"current","results":[{"title":"A","url":"https://a.example.com/","snippet":"s","trust":"trusted","trustReason":"r","region":"domestic"}]}';

    // ---- R31-12：前置きやコードブロックがあっても1回で読める
    calls.length = 0;
    queue = ['以下が結果です。\n```json\n' + SMART_OK + '\n```\n以上です。'];
    let x = await post('/api/smart-search', { text: 'retry-check-1', scope: 'global' });
    rec('R31-12', `${x.status}、結果=${x.data.results && x.data.results.length}件、Claude の呼び出し=${calls.length}回`,
      x.status === 200 && x.data.results.length === 1 && calls.length === 1,
      '前置き・コードブロック付きの応答から JSON を取り出す（リトライしない）');

    // ---- R31-13：1回目が JSON でなければ、1回だけ頼み直す
    calls.length = 0;
    queue = ['すみません、うまく調べられませんでした。', SMART_OK];
    x = await post('/api/smart-search', { text: 'retry-check-2', scope: 'global' });
    const second = calls[1] || {};
    const msgs = second.messages || [];
    rec('R31-13', `${x.status}、呼び出し=${calls.length}回、2回目の tools=${second.tools ? 'あり' : 'なし'}、2回目の system=${typeof second.system === 'string' && /JSON形式/.test(second.system) ? '指示あり' : 'なし'}、2回目の messages=${msgs.map((m) => m.role).join('→')}`,
      x.status === 200 && calls.length === 2 && !second.tools && /JSON形式/.test(second.system || '') &&
        msgs.map((m) => m.role).join(',') === 'user,assistant,user' && /<user_input>/.test(msgs[0].content) && !/JSON形式/.test(msgs[0].content),
      '1回目が JSON でないときは、Web検索なしで1回だけ頼み直す。指示は system のまま、利用者の入力は最初の user の <user_input> だけ（SEC-07）');

    // ---- R31-14：2回とも JSON でなければ502
    calls.length = 0;
    queue = ['だめでした', 'やはりだめでした'];
    x = await post('/api/smart-search', { text: 'retry-check-3', scope: 'global' });
    rec('R31-14', `${x.status} ${JSON.stringify(x.data)}、呼び出し=${calls.length}回`,
      x.status === 502 && calls.length === 2 && /形式が不正/.test(x.data.error),
      '頼み直しても JSON にならなければ、502（検索結果の形式が不正）を返す。3回目は呼ばない');

    // ---- R31-15：相場チェックの形が正しくなければ502（キャッシュしない）
    calls.length = 0;
    queue = ['{"sufficient": true, "releaseDate": 123}'];
    x = await post('/api/market-price', { text: 'retry-check-4' });
    rec('R31-15', `${x.status} ${JSON.stringify(x.data)}、呼び出し=${calls.length}回`,
      x.status === 502 && /形式が不正/.test(x.data.error),
      'sufficient はあるが中身の型が違う相場の応答は、sanitizeMarketPrice で弾いて502');
  } finally {
    console.log = quietLog;
    console.error = quietErr;
    Module._load = origLoad;
    express.application.listen = origListen;
    if (server) server.close();
  }

  fs.writeFileSync(path.join(__dirname, 'claude_retry_results.json'), JSON.stringify(results, null, 2));
  for (const r of results) console.log(`${r.pass ? '○' : '×'} ${r.id} ${r.note} → ${r.actual}`);
  const ng = results.filter((r) => !r.pass).length;
  console.log(`R31（リトライ・502）: ${results.length}件 実行、合格 ${results.length - ng}、不合格 ${ng}`);
  process.exit(ng === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
