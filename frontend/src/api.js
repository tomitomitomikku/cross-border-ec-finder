// API通信クライアント（詳細設計書 4章）
// - 認証は httpOnly のセッションCookieのみ。JWTは localStorage に保存・送信しない（XSSで読まれ、ログアウト後も期限まで使えるため）
// - 応答は文字列で受けてから読む。HTMLのエラーページ（502・504など）や本文なし（204）でも止まらず、非2xxには必ず err.status を付ける
// - 応答待ちに上限時間を設ける（検索・相場チェックは240秒、それ以外は90秒）
const API_ORIGIN = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';
const BASE = `${API_ORIGIN}/api`;

// Renderの再開（約1分）＋ Claude API のタイムアウト（180秒）を待てる長さにする
const DEFAULT_TIMEOUT_MS = 90 * 1000;
const AI_TIMEOUT_MS = 240 * 1000;

// 以前の版が保存していたJWTが残っていれば消す（今後は使わない）
try {
  localStorage.removeItem('authToken');
} catch {
  // localStorage が使えない環境は無視する
}

/**
 * @param {string} path
 * @param {RequestInit & { timeoutMs?: number }} [options]
 * @returns {Promise<any>}
 */
async function request(path, options = {}) {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, headers: extraHeaders, ...fetchOptions } = options;
  const method = (fetchOptions.method || 'GET').toUpperCase();
  const headers = {
    // 状態を変えるリクエストは、本文がなくても application/json を付ける。
    // サーバーは application/json 以外を415で拒否する（CSRF対策、基本設計書 7.2.1節）。
    // GET には付けない（事前確認のリクエストが増えるため）
    ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}),
    ...(extraHeaders || {}),
  };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let res;
  try {
    res = await fetch(BASE + path, {
      credentials: 'include',
      ...fetchOptions,
      method,
      headers,
      signal: controller.signal,
    });
  } catch (e) {
    // サーバーに届かなかった（通信失敗・時間切れ）。err.status は付けない
    const isTimeout = e && e.name === 'AbortError';
    const err = new Error(isTimeout
      ? '応答に時間がかかっています。しばらくしてからもう一度お試しください。'
      : '通信エラーが発生しました。');
    err.timeout = isTimeout;
    throw err;
  } finally {
    clearTimeout(timer);
  }

  const text = await res.text().catch(() => '');
  let data = {};
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = {};
    }
  }

  if (!res.ok) {
    const err = new Error((data && data.error) || `サーバーでエラーが発生しました（${res.status}）`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const api = {
  // 登録用（signup と register の両方で動くようにする）
  signup: (email, password) =>
    request('/signup', { method: 'POST', body: JSON.stringify({ email, password }) }),
  register: (email, password) =>
    request('/signup', { method: 'POST', body: JSON.stringify({ email, password }) }),

  // サーバーがセッションCookieを設定する。応答の token は保存しない
  login: (email, password) =>
    request('/login', { method: 'POST', body: JSON.stringify({ email, password }) }),

  // サーバーがセッションを削除する
  logout: () =>
    request('/logout', { method: 'POST' }),

  me: () =>
    request('/me'),

  smartSearch: (text, scope) =>
    request('/smart-search', { method: 'POST', body: JSON.stringify({ text, scope }), timeoutMs: AI_TIMEOUT_MS }),

  auctionUrls: (keyword, scope) =>
    request(`/search?keyword=${encodeURIComponent(keyword)}&scope=${encodeURIComponent(scope)}`),

  marketPrice: (text) =>
    request('/market-price', { method: 'POST', body: JSON.stringify({ text }), timeoutMs: AI_TIMEOUT_MS }),

  exchangeRate: () =>
    request('/exchange-rate'),

  addFavorite: (keyword, url, siteName) =>
    request('/favorites', { method: 'POST', body: JSON.stringify({ keyword, url, siteName }) }),

  listFavorites: () =>
    request('/favorites'),

  deleteFavorite: (id) =>
    request(`/favorites/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  // ミニゲームの自己ベスト保存・ランキング取得
  submitMiniGameScore: (gameId, difficulty, score) =>
    request('/minigame-scores', { method: 'POST', body: JSON.stringify({ gameId, difficulty, score }) }),

  miniGameRanking: (gameId, difficulty) =>
    request(`/minigame-ranking?gameId=${encodeURIComponent(gameId)}&difficulty=${encodeURIComponent(difficulty)}`)
};
