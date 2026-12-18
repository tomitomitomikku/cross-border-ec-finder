// ⚠ 未使用・ビルド対象外（指摘事項_31 SEC-06）。vite.config.js の入力にも popup.html にも含まれず、配布物には入らない。
// 今後の課題「タブタイトル取得を React 版ポップアップへ統合」（基本設計書 13.4節）の参考として残している。
// 統合するときは、このファイルの処理をそのまま使わず、frontend/src/api.js（接続先・上限時間・応答の検証）と
// URL の検証（frontend/src/utils/url.ts）を通す形に書き直すこと。下の API_BASE のハードコードも使わない。
const API_BASE = 'https://cross-border-ec-finder.onrender.com';

const siteNames: Record<string, string> = {
  yahooAuction: "ヤフオク!",
  ebaySold: "eBay(過去の落札)",
  mercari: "メルカリ",
  amazon: "Amazon",
  rakuten: "楽天市場"
};

interface MarketPriceResponse {
  sufficient: boolean;
  message?: string;
  error?: string;
  releaseDate?: string;
  manufacturer?: string;
  description?: string;
  priceRangeLow?: number;
  priceRangeHigh?: number;
  note?: string;
}

// ---- DOM ヘルパー（innerHTML を使わず textContent で組み立てる） ----

/** http: / https: のURLだけを返す。それ以外（javascript: 等）は null */
function toSafeHttpUrl(value: string): string | null {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
  } catch {
    return null;
  }
}

function createDiv(className: string | null, text: string): HTMLDivElement {
  const div = document.createElement('div');
  if (className) div.className = className;
  div.textContent = text;
  return div;
}

function createPriceError(text: string): HTMLDivElement {
  return createDiv('priceCard priceError', text);
}

async function addFavorite(button: HTMLButtonElement, keyword: string, targetUrl: string, siteName: string) {
  try {
    const favRes = await fetch(`${API_BASE}/api/favorites`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ keyword, url: targetUrl, siteName })
    });

    if (favRes.ok) {
      button.textContent = '♥';
      button.disabled = true;
    } else if (favRes.status === 401) {
      const loginNotice = document.getElementById('loginNotice');
      if (loginNotice) loginNotice.style.display = 'block';
    } else {
      const data = await favRes.json().catch(() => null);
      alert((data && typeof data.error === 'string' && data.error) || 'エラーが発生しました');
    }
  } catch (err) {
    alert('通信エラーが発生しました');
  }
}

// 現在のタブのタイトルを取得し、検索キーワードとして綺麗に整形してセット
chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
  let rawTitle = tabs[0]?.title || '';
  
  let cleanedTitle = rawTitle;
  // Amazonの検索結果ページ等のタイトル（例: "Amazon.co.jp : スニーカー"）から純粋なキーワードを抽出
  if (rawTitle.includes('Amazon.co.jp :')) {
    cleanedTitle = rawTitle.replace(/.*Amazon\.co\.jp\s*:\s*/, '');
  }
  // その他の不要なサフィックスを削除
  cleanedTitle = cleanedTitle.replace(/ - Amazon\.co\.jp$/, '').replace(/ [-\vert{}].*$/, '').trim();

  const pageTitleEl = document.getElementById('pageTitle');
  const keywordEl = document.getElementById('keyword') as HTMLInputElement | null;

  if (pageTitleEl) pageTitleEl.textContent = `対象ページ: ${rawTitle}`;
  if (keywordEl) keywordEl.value = cleanedTitle || rawTitle;
});

// ---- 検索ボタン ----
document.getElementById('searchBtn')?.addEventListener('click', async () => {
  const keywordEl = document.getElementById('keyword') as HTMLInputElement | null;
  const keyword = keywordEl?.value || '';
  if (!keyword) return;

  try {
    const res = await fetch(`${API_BASE}/api/search?keyword=${encodeURIComponent(keyword)}`, {
      credentials: 'include'
    });
    
    if (!res.ok) {
      throw new Error('検索APIの応答がありません');
    }

    const urls: Record<string, unknown> = await res.json();

    const resultsDiv = document.getElementById('results');
    if (!resultsDiv) return;
    resultsDiv.replaceChildren();

    for (const key in urls) {
      const siteName = siteNames[key] || key;
      const rawUrl = urls[key];
      const safeUrl = typeof rawUrl === 'string' ? toSafeHttpUrl(rawUrl) : null;

      const card = document.createElement('div');
      card.className = 'card';

      if (!safeUrl) {
        // http/https 以外のURLはリンクにしない
        const label = document.createElement('span');
        label.textContent = siteName;
        card.appendChild(label);
        resultsDiv.appendChild(card);
        continue;
      }

      const link = document.createElement('a');
      link.href = safeUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = siteName;

      const heartBtn = document.createElement('button');
      heartBtn.className = 'heartBtn';
      heartBtn.type = 'button';
      heartBtn.textContent = '♡';
      heartBtn.addEventListener('click', () => addFavorite(heartBtn, keyword, safeUrl, siteName));

      card.append(link, heartBtn);
      resultsDiv.appendChild(card);
    }
  } catch (err) {
    alert('検索処理に失敗しました');
  }
});

// ---- 相場チェック ----
document.getElementById('marketBtn')?.addEventListener('click', async () => {
  const keywordEl = document.getElementById('keyword') as HTMLInputElement | null;
  const keyword = keywordEl?.value || '';
  if (!keyword) return;

  const marketBtn = document.getElementById('marketBtn') as HTMLButtonElement | null;
  const priceResultDiv = document.getElementById('priceResult');
  if (!marketBtn || !priceResultDiv) return;

  marketBtn.classList.add('loading');
  marketBtn.textContent = '調査中…';
  marketBtn.disabled = true;
  priceResultDiv.replaceChildren();

  try {
    const res = await fetch(`${API_BASE}/api/market-price`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ text: keyword })
    });
    const data: unknown = await res.json().catch(() => null);
    const body = (data && typeof data === 'object' ? data : {}) as Partial<MarketPriceResponse>;

    if (!res.ok) {
      // サーバーエラー（500等）は「相場不足」と区別して表示する
      priceResultDiv.replaceChildren(
        createPriceError(body.error || `相場の取得に失敗しました（${res.status}）。`)
      );
    } else if (body.sufficient !== true) {
      priceResultDiv.replaceChildren(
        createPriceError(body.message || body.error || '相場情報を取得できませんでした。')
      );
    } else {
      const low = typeof body.priceRangeLow === 'number' ? body.priceRangeLow.toLocaleString() : '0';
      const high = typeof body.priceRangeHigh === 'number' ? body.priceRangeHigh.toLocaleString() : '0';

      const card = document.createElement('div');
      card.className = 'priceCard';
      card.append(
        createDiv('priceMeta', `発売時期: ${body.releaseDate || '不明'} / 発売元: ${body.manufacturer || '不明'}`),
        createDiv(null, body.description || ''),
        createDiv('priceRange', `${low}円 〜 ${high}円`),
        createDiv('priceMeta', body.note || '')
      );
      priceResultDiv.replaceChildren(card);
    }
  } catch (err) {
    priceResultDiv.replaceChildren(createPriceError('相場の取得に失敗しました。'));
  }

  marketBtn.classList.remove('loading');
  marketBtn.textContent = '相場';
  marketBtn.disabled = false;
});