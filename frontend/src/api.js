const API_ORIGIN = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';
const BASE = `${API_ORIGIN}/api`;
const AUTH_TOKEN_KEY = 'authToken';

export function getAuthToken() {
  return localStorage.getItem(AUTH_TOKEN_KEY);
}

export function setAuthToken(token) {
  if (token) {
    localStorage.setItem(AUTH_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(AUTH_TOKEN_KEY);
  }
}

async function request(path, options = {}) {
  const token = getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(BASE + path, {
    credentials: 'include',
    ...options,
    headers,
  });

  const data = await res.json();
  if (!res.ok) {
    const err = new Error(data.error || 'エラーが発生しました');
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

  login: async (email, password) => {
    const data = await request('/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    if (data && data.token) {
      setAuthToken(data.token);
    }
    return data;
  },

  logout: async () => {
    try {
      return await request('/logout', { method: 'POST' });
    } finally {
      setAuthToken(null);
    }
  },

  me: () =>
    request('/me'),

  smartSearch: (text, scope) =>
    request('/smart-search', { method: 'POST', body: JSON.stringify({ text, scope }) }),

  auctionUrls: (keyword, scope) =>
    request(`/search?keyword=${encodeURIComponent(keyword)}&scope=${scope}`),

  marketPrice: (text) =>
    request('/market-price', { method: 'POST', body: JSON.stringify({ text }) }),

  exchangeRate: () =>
    request('/exchange-rate'),

  addFavorite: (keyword, url, siteName) =>
    request('/favorites', { method: 'POST', body: JSON.stringify({ keyword, url, siteName }) }),

  listFavorites: () =>
    request('/favorites'),

  deleteFavorite: (id) =>
    request(`/favorites/${id}`, { method: 'DELETE' })
};