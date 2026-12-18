// src/index.js の関数部分を取り出して読み込む（本体は変更しない）
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const SRC = path.join(__dirname, '../../src/index.js');
const lines = fs.readFileSync(SRC, 'utf8').split('\n');
const slice = (a, b) => lines.slice(a - 1, b).join('\n');

function findLine(re, from = 1) {
  for (let i = from - 1; i < lines.length; i++) if (re.test(lines[i])) return i + 1;
  throw new Error('not found: ' + re);
}

// 取り出す範囲（行番号はコードの目印から求める）
const parts = [
  [findLine(/^const ALLOWED_ORIGINS/), findLine(/^app\.use\(cors/) - 1],
  [findLine(/^function signAuthToken/), findLine(/^\/\/ ---- 検索範囲/) - 1],
  [findLine(/^const ALLOWED_SCOPES/), findLine(/^function normalizeScope/) + 2],
  [findLine(/^const responseCache/), findLine(/^\/\/ 開発用ダミーモード/) - 2],
  [findLine(/^function buildMockSmartSearch/), findLine(/^app\.get\('\/api\/search'/) - 1],
  [findLine(/^const rdapCache/), findLine(/^\/\/ ---- FR-02 \+ FR-03/) - 1],
  [findLine(/^const VALID_GAME_IDS/), findLine(/^app\.post\('\/api\/minigame-scores'/) - 1],
];

let body = parts.map(([a, b]) => slice(a, b)).join('\n\n');
// fetchDomainAgeDays を差し替えられるようにする
body = body.replace('async function fetchDomainAgeDays(', 'async function __realFetchDomainAgeDays(');
body += `
let __ageStub = null;
function fetchDomainAgeDays(d) { return __ageStub ? __ageStub(d) : __realFetchDomainAgeDays(d); }
`;

const exportsList = ['isAllowedOrigin', 'signAuthToken', 'getAuthenticatedUserId', 'getLoginAttemptKey',
  'normalizeScope', 'makeCacheKey', 'cacheGet', 'cacheSet', 'responseCache', 'CACHE_LIMIT',
  'buildMockSmartSearch', 'buildMockMarketPrice', 'generateAuctionUrls', 'getHostname',
  'getRegistrableDomain', 'analyzeDomain', 'applyObjectiveIndicators', 'rdapCache',
  'isBetterScore', 'MAX_LOGIN_ATTEMPTS', 'LOGIN_LOCK_SEC',
  'loginAttemptMap', 'setLoginAttempt', 'pruneLoginAttempts', 'LOGIN_ATTEMPT_LIMIT'];

// jsonwebtoken はこの環境に入っていないため、HS256 の sign/verify を同じ約束（expiresIn・exp検査・署名検査）で実装した代替を使う
function b64u(buf) { return Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
const jwtShim = {
  sign(payload, secret, opts = {}) {
    const iat = Math.floor(Date.now() / 1000);
    const p = { ...payload, iat };
    if (opts.expiresIn) {
      const m = /^(\d+)([smhd])$/.exec(opts.expiresIn);
      const mul = { s: 1, m: 60, h: 3600, d: 86400 }[m[2]];
      p.exp = iat + Number(m[1]) * mul;
    }
    const h = b64u(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
    const b = b64u(JSON.stringify(p));
    const s = b64u(crypto.createHmac('sha256', secret).update(`${h}.${b}`).digest());
    return `${h}.${b}.${s}`;
  },
  verify(token, secret) {
    const parts = String(token).split('.');
    if (parts.length !== 3) throw new Error('jwt malformed');
    const [h, b, s] = parts;
    let header, payload;
    try { header = JSON.parse(Buffer.from(h, 'base64url').toString()); payload = JSON.parse(Buffer.from(b, 'base64url').toString()); }
    catch { throw new Error('invalid token'); }
    if (header.alg !== 'HS256') throw new Error('invalid algorithm');
    const exp = b64u(crypto.createHmac('sha256', secret).update(`${h}.${b}`).digest());
    if (exp.length !== s.length || !crypto.timingSafeEqual(Buffer.from(exp), Buffer.from(s))) throw new Error('invalid signature');
    if (payload.exp !== undefined && Math.floor(Date.now() / 1000) >= payload.exp) throw new Error('jwt expired');
    return payload;
  },
};

function load({ env = {}, fetchImpl } = {}) {
  const JWT_SECRET = env.JWT_SECRET || env.SESSION_SECRET || 'kari-no-himitsu-kagi';
  const cacheMinutesSetting = Number(env.CACHE_MINUTES ?? 60);
  const CACHE_MINUTES = Number.isFinite(cacheMinutesSetting) ? cacheMinutesSetting : 60;
  // 指摘事項_23 SEC-01：Bearer は ENABLE_BEARER_AUTH=1 のときだけ。既存の BF テストは有効にして読み込む（env で上書きできる）
  const ENABLE_BEARER_AUTH = (env.ENABLE_BEARER_AUTH ?? '1') === '1';
  const envInt = (name, fallback) => {
    const value = Number(env[name]);
    return Number.isInteger(value) && value > 0 ? value : fallback;
  };
  // 指摘事項_23 SEC-06：記録の定期削除のタイマーはテストでは動かさない
  const setIntervalShim = () => ({ unref() {} });
  const fn = new Function('jwt', 'fetch', 'JWT_SECRET', 'CACHE_MINUTES', 'console', 'ENABLE_BEARER_AUTH', 'envInt', 'setInterval',
    body + `\nreturn { ${exportsList.join(', ')}, setAgeStub: (f) => { __ageStub = f; } };`);
  const quietConsole = { log() {}, error() {}, warn() {} };
  return fn(jwtShim, fetchImpl || globalThis.fetch, JWT_SECRET, CACHE_MINUTES, quietConsole, ENABLE_BEARER_AUTH, envInt, setIntervalShim);
}

module.exports = { load, jwtShim, extractedSource: () => body };
