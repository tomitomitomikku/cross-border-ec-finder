import React, { useState } from 'react';
import { MemoryRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import MyPage from './pages/MyPage';
import Help from './pages/Help';

function LayoutWithAd() {
  return (
    <div style={{ maxWidth: '900px', margin: '0 auto', paddingBottom: '24px' }}>
      <Outlet />
      <footer
        aria-label="広告エリア"
        style={{
          marginTop: '28px',
          padding: '12px 16px',
          backgroundColor: '#F7F3E9',
          border: '1px dashed #1B2A4A',
          borderRadius: '6px',
          textAlign: 'center',
          color: '#706a5a',
          fontSize: '0.8em',
        }}
      >
        <div
          style={{
            fontSize: '0.72em',
            letterSpacing: '0.06em',
            marginBottom: '6px',
            color: '#1B2A4A',
            fontWeight: 'bold',
          }}
        >
          広告枠（PR）
        </div>
        <div
          style={{
            minHeight: '60px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#FFFFFF',
            border: '1px solid #E5E0D5',
            borderRadius: '4px',
            padding: '8px',
          }}
        >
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