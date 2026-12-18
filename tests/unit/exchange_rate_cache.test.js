// 為替レートのキャッシュの期限の境目（指摘事項_31 SEC-03 の再確認）：60分のキャッシュ、失敗したときの24時間以内の値
// 使い方: node tests/unit/exchange_rate_cache.test.js
// Date.now を進めて、60分・24時間の前後を確かめる。DBは使わない。結果は exchange_rate_cache_results.json に保存する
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
  delete process.env.EXCHANGE_RATE_CACHE_MINUTES; // 既定の60分で確かめる
  process.env.DEV_MOCK = '1';
  process.env.RATE_LIMIT_PUBLIC_PER_MINUTE = '1000';

  // 時計を進められるようにする
  const realNow = Date.now.bind(Date);
  let offset = 0;
  Date.now = () => realNow() + offset;
  const MIN = 60 * 1000;

  // 外部の為替APIの差し替え
  const realFetch = globalThis.fetch;
  const api = { calls: 0, fail: false, jpy: 150 };
  globalThis.fetch = async (url, opts) => {
    if (String(url).includes('exchangerate-api.com')) {
      api.calls += 1;
      if (api.fail) throw new Error('network down');
      return { ok: true, status: 200, json: async () => ({ rates: { JPY: api.jpy } }) };
    }
    return realFetch(url, opts);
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
  // 途中で例外が起きても、差し替えた Date.now・fetch・console・Module._load を必ず元に戻す（指摘事項_31 の再々確認）
  try {
    require(SRC);
    await ready;
    const base = `http://127.0.0.1:${server.address().port}`;
    const get = async () => {
      const res = await realFetch(base + '/api/exchange-rate');
      return { status: res.status, data: await res.json() };
    };

    // ---- R31-09：60分の境目
    let a = await get(); // t=0：取得（150）
    api.jpy = 152;
    offset = 59 * MIN;
    const b = await get(); // 59分：キャッシュ（150）
    const callsAt59 = api.calls;
    offset = 61 * MIN;
    const c = await get(); // 61分：取り直す（152）
    rec('R31-09', `0分=${a.data.usdToJpy}、59分=${b.data.usdToJpy}（外部APIの呼び出し ${callsAt59}回）、61分=${c.data.usdToJpy}（${api.calls}回）`,
      a.data.usdToJpy === 150 && b.data.usdToJpy === 150 && callsAt59 === 1 && c.data.usdToJpy === 152 && api.calls === 2,
      '取得から60分まではキャッシュを返し、60分を過ぎたら外部APIから取り直す');

    // ---- R31-10：期限切れ後に失敗しても、24時間以内の値なら返す
    api.fail = true;
    offset = (61 + 70) * MIN; // 最後の取得（61分）から70分後
    const d = await get();
    offset = (61 + 23 * 60 + 59) * MIN; // 最後の取得から23時間59分後
    const e = await get();
    rec('R31-10', `70分後=${d.status} ${JSON.stringify(d.data)}、23時間59分後=${e.status} ${JSON.stringify(e.data)}`,
      d.status === 200 && d.data.usdToJpy === 152 && e.status === 200 && e.data.usdToJpy === 152,
      '外部APIが失敗したとき、最後に取得した値が24時間以内なら、その値を返す（期限切れでも）');

    // ---- R31-11：24時間を過ぎたら500。失敗しても取得の時刻（fetchedAt）は進まない
    offset = (61 + 24 * 60 + 1) * MIN;
    const f = await get();
    api.fail = false;
    api.jpy = 155;
    const g = await get();
    rec('R31-11', `24時間1分後（失敗）=${f.status} ${JSON.stringify(f.data)}、続けて成功=${g.status} ${JSON.stringify(g.data)}`,
      f.status === 500 && g.status === 200 && g.data.usdToJpy === 155,
      '最後の取得から24時間を過ぎて失敗したら500。失敗した回は取得の時刻を更新しないため、失敗が続いても古い値を返し続けることはない');

  } finally {
    console.log = quietLog;
    console.error = quietErr;
    Date.now = realNow;
    globalThis.fetch = realFetch;
    Module._load = origLoad;
    express.application.listen = origListen;
    if (server) server.close();
  }

  fs.writeFileSync(path.join(__dirname, 'exchange_rate_cache_results.json'), JSON.stringify(results, null, 2));
  for (const r of results) console.log(`${r.pass ? '○' : '×'} ${r.id} ${r.note} → ${r.actual}`);
  const ng = results.filter((r) => !r.pass).length;
  console.log(`R31（為替の期限）: ${results.length}件 実行、合格 ${results.length - ng}、不合格 ${ng}`);
  process.exit(ng === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
