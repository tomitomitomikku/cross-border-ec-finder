import React, { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet, Link, useNavigate } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import MyPage from './pages/MyPage';
import Help from './pages/Help';
import { PrivacyPolicy } from './pages/PrivacyPolicy';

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
  // 常にログイン済みとして扱う（拡張機能やデモ用）
  const [isAuthenticated] = useState<boolean>(true);

  return (
    <BrowserRouter>
      <Routes>
        {/* ログイン画面（広告なし） */}
        <Route path="/login" element={<Login />} />

        {/* 共通レイアウト配下のページ群 */}
        <Route element={<LayoutWithAd />}>
          <Route
            path="/mypage"
            element={isAuthenticated ? <MyPage /> : <Navigate to="/login" replace />}
          />
          <Route path="/help" element={<Help />} />
          <Route path="/privacy" element={<PrivacyPolicyRoute />} />
          <Route
            path="/dashboard"
            element={isAuthenticated ? <Dashboard /> : <Navigate to="/login" replace />}
          />
          <Route
            path="/"
            element={isAuthenticated ? <Dashboard /> : <Navigate to="/login" replace />}
          />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}