import React, { useEffect, useState } from 'react';
import { BrowserRouter, MemoryRouter, Routes, Route, Navigate, Outlet, Link, useNavigate, useLocation } from 'react-router-dom';
import { api } from './api';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import MyPage from './pages/MyPage';
import Help from './pages/Help';
import { PrivacyPolicy } from './pages/PrivacyPolicy';

// ルーターの切り替え（詳細設計書 5.2節、基本設計書 9.2節）。
// 拡張機能（chrome-extension://）のポップアップは URL が popup.html のまま変わらないため MemoryRouter、
// Web版は URL・戻る・進むが使える BrowserRouter（Vercel のリロード対策は vercel.json の rewrite）
const Router = window.location.protocol === 'chrome-extension:' ? MemoryRouter : BrowserRouter;

// 認証ガード（Redmine #3547）：/api/me でログイン状態を確認し、未ログインなら /login へ移動する。
// /mypage と /dashboard の間を移動したときは同じガードが使い回されるため、パスが変わるたびに確認し直す
function RequireAuth({ children }: { children: React.ReactElement }) {
  const location = useLocation();
  const [status, setStatus] = useState<'checking' | 'ok' | 'ng'>('checking');

  useEffect(() => {
    let alive = true;
    setStatus('checking');
    api.me()
      .then(() => { if (alive) setStatus('ok'); })
      .catch(() => { if (alive) setStatus('ng'); });
    return () => { alive = false; };
  }, [location.pathname]);

  if (status === 'checking') {
    return <p className="py-10 text-center text-sm text-ink/70">確認中...</p>;
  }
  if (status === 'ng') return <Navigate to="/login" replace />;
  return children;
}

function PrivacyPolicyRoute() {
  const navigate = useNavigate();
  return <PrivacyPolicy onBack={() => navigate(-1)} />;
}

function LayoutWithAd() {
  return (
    <div className="mx-auto max-w-[900px] px-4 pb-6 text-ink">
      <Outlet />
      <footer
        aria-label="フッター"
        className="mt-7 rounded-lg border border-line bg-paper px-4 py-3.5 text-center text-xs text-ink/70 shadow-xs"
      >
        <nav className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-ink/70">
          <Link to="/help" className="underline hover:text-navy">
            ヘルプ・使い方
          </Link>
          <Link to="/privacy" className="underline hover:text-navy">
            プライバシーポリシー・免責事項
          </Link>
          <span>© 2026 Item Journal</span>
        </nav>
      </footer>
    </div>
  );
}

export default function App() {
  return (
    <Router>
      <Routes>
        {/* ログイン画面（広告なし） */}
        <Route path="/login" element={<Login />} />

        {/* 共通レイアウト配下のページ群 */}
        <Route element={<LayoutWithAd />}>
          <Route
            path="/mypage"
            element={<RequireAuth><MyPage /></RequireAuth>}
          />
          <Route path="/help" element={<Help />} />
          <Route path="/privacy" element={<PrivacyPolicyRoute />} />
          <Route
            path="/dashboard"
            element={<RequireAuth><Dashboard /></RequireAuth>}
          />
          {/* トップは公開（要件定義書 FR-09 v1.1）。解説記事・検索・相場チェック・ミニゲームはログインなしで使える */}
          <Route path="/" element={<Dashboard />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Router>
  );
}
