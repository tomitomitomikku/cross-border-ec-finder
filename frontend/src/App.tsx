import React, { useState } from 'react';
import { MemoryRouter, Routes, Route, Navigate, Outlet, Link, useNavigate } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import MyPage from './pages/MyPage';
import Help from './pages/Help';
import { PrivacyPolicy } from './pages/PrivacyPolicy';

function isWebAdAllowed(): boolean {
  if (typeof window === 'undefined') return false;
  const protocol = window.location.protocol;
  const hostname = window.location.hostname;

  // Chrome拡張機能やローカルファイル環境では広告を表示しない
  if (protocol === 'chrome-extension:' || protocol === 'moz-extension:' || protocol === 'file:') {
    return false;
  }

  // 本番Webドメイン（item-journal.com / www.item-journal.com）で表示
  return hostname === 'item-journal.com' || hostname === 'www.item-journal.com' || hostname === 'localhost';
}

function PrivacyPolicyRoute() {
  const navigate = useNavigate();
  return <PrivacyPolicy onBack={() => navigate(-1)} />;
}

function LayoutWithAd() {
  const showAd = isWebAdAllowed();

  return (
    <div className="mx-auto max-w-[900px] px-4 pb-6 text-ink">
      <Outlet />
      <footer
        aria-label="フッター"
        className="mt-7 rounded-lg border border-dashed border-navy/50 bg-paper px-4 py-3.5 text-center text-xs text-ink/70 shadow-xs"
      >
        {showAd && (
          <div className="mb-3">
            <div className="mb-2 flex items-center justify-center gap-1.5 text-[11px] font-bold tracking-[0.08em] text-navy">
              <span className="rounded-xs bg-stamp-red px-1.5 py-0.5 text-[10px] text-paper">
                PR
              </span>
              <span>広告枠</span>
            </div>
            <div className="flex min-h-[60px] items-center justify-center rounded-md border border-line bg-white px-3 py-2 text-xs text-ink/70 transition-colors hover:border-navy/60">
              <span>バナー広告プレースホルダー（Google AdSense コード配置用）</span>
            </div>
          </div>
        )}

        <nav className="flex flex-wrap items-center justify-center gap-4 border-t border-line/60 pt-2.5 text-[11px] text-ink/70">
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
    <MemoryRouter>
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
    </MemoryRouter>
  );
}