import React, { useState } from 'react';
import { MemoryRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import MyPage from './pages/MyPage';
import Help from './pages/Help';

function LayoutWithAd() {
  return (
    <div className="mx-auto max-w-[900px] px-4 pb-6 text-ink">
      <Outlet />
      <footer
        aria-label="広告エリア"
        className="mt-7 rounded-lg border border-dashed border-navy/50 bg-paper px-4 py-3.5 text-center text-xs text-ink/70 shadow-xs"
      >
        <div className="mb-2 flex items-center justify-center gap-1.5 text-[11px] font-bold tracking-[0.08em] text-navy">
          <span className="rounded-xs bg-stamp-red px-1.5 py-0.5 text-[10px] text-paper">
            PR
          </span>
          <span>広告枠</span>
        </div>
        <div className="flex min-h-[60px] items-center justify-center rounded-md border border-line bg-white px-3 py-2 text-xs text-ink/70 transition-colors hover:border-navy/60">
          <span>バナー広告プレースホルダー（ここに広告タグ・バナーを配置）</span>
        </div>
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

        {/* 広告枠を共通表示するページ群 */}
        <Route element={<LayoutWithAd />}>
          <Route
            path="/mypage"
            element={isAuthenticated ? <MyPage /> : <Navigate to="/login" replace />}
          />
          <Route path="/help" element={<Help />} />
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