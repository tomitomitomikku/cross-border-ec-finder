import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

function formatRemainingTime(seconds: number): string {
  if (seconds >= 60) {
    const mins = Math.ceil(seconds / 60);
    return `あと約${mins}分（${seconds}秒）`;
  }
  return `あと${seconds}秒`;
}

export default function Login() {
  const navigate = useNavigate();
  const [isLoginMode, setIsLoginMode] = useState<boolean>(true);
  const [email, setEmail] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [message, setMessage] = useState<{ text: string; color: string } | null>(null);
  const [retryAfterSec, setRetryAfterSec] = useState<number>(0);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // ロック中の残り秒数を1秒ごとに減らす
  useEffect(() => {
    if (retryAfterSec <= 0) return;

    const timer = window.setInterval(() => {
      setRetryAfterSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [retryAfterSec]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (isLoginMode && retryAfterSec > 0) return;

    setMessage(null);
    setIsSubmitting(true);
    const endpoint = isLoginMode ? '/api/login' : '/api/signup';

    try {
      const res = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
        credentials: 'include' // セッションクッキーを確実に保持
      });
      const data = await res.json();

      if (res.ok) {
        if (isLoginMode) {
          setRetryAfterSec(0);
          navigate('/dashboard');
        } else {
          setMessage({ text: '登録できました。ログインしてください。', color: 'green' });
          setIsLoginMode(true);
        }
      } else {
        if (isLoginMode && typeof data.retryAfterSec === 'number' && data.retryAfterSec > 0) {
          setRetryAfterSec(data.retryAfterSec);
        }
        setMessage({ text: data.error || 'エラーが発生しました', color: '#B23A2E' });
      }
    } catch (err) {
      setMessage({ text: '通信エラーが発生しました。', color: '#B23A2E' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isBlocked = isLoginMode && retryAfterSec > 0;

  return (
    <div style={{ width: '320px', margin: '20px auto', padding: '20px', fontFamily: 'sans-serif', background: '#F7F3E9', color: '#1B1B1B', borderRadius: '8px', border: '1px solid #1B2A4A', boxSizing: 'border-box' }}>
      <h1 style={{ fontSize: '1.4em', color: '#1B2A4A', textAlign: 'center', marginBottom: '20px' }}>Item Journal</h1>

      <form onSubmit={handleSubmit} style={{ background: '#fff', padding: '16px', borderRadius: '6px', border: '1px solid #ddd' }}>
        <h2 style={{ fontSize: '1.1em', color: '#1B2A4A', marginTop: 0, marginBottom: '15px' }}>
          {isLoginMode ? 'ログイン' : '新規登録'}
        </h2>

        <input
          type="email"
          placeholder="メールアドレス"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={isBlocked || isSubmitting}
          required
          style={{ width: '100%', padding: '8px', marginBottom: '10px', boxSizing: 'border-box', border: '1px solid #ccc', borderRadius: '4px' }}
        />
        <input
          type="password"
          placeholder="パスワード"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={isBlocked || isSubmitting}
          required
          style={{ width: '100%', padding: '8px', marginBottom: '15px', boxSizing: 'border-box', border: '1px solid #ccc', borderRadius: '4px' }}
        />
        <button
          type="submit"
          disabled={isBlocked || isSubmitting}
          style={{
            width: '100%',
            padding: '10px',
            background: isBlocked || isSubmitting ? '#8c96a8' : '#1B2A4A',
            color: '#F7F3E9',
            border: 'none',
            borderRadius: '4px',
            cursor: isBlocked || isSubmitting ? 'not-allowed' : 'pointer',
            fontWeight: 'bold'
          }}
        >
          {isLoginMode
            ? isBlocked
              ? `制限中（${formatRemainingTime(retryAfterSec)}）`
              : isSubmitting
                ? '確認中...'
                : 'ログイン'
            : isSubmitting
              ? '登録中...'
              : '登録する'}
        </button>

        {message && (
          <div style={{ marginTop: '10px', fontSize: '0.85em', color: message.color }}>
            {message.text}
          </div>
        )}

        {isBlocked && (
          <div style={{ marginTop: '6px', fontSize: '0.8em', color: '#B23A2E' }}>
            試行回数の上限（4回）に達したため、1時間ログインを制限しています。
          </div>
        )}

        <div style={{ marginTop: '15px', fontSize: '0.85em', textAlign: 'center', color: '#706a5a' }}>
          {isLoginMode ? (
            <span>
              アカウントをお持ちでない方は{' '}
              <button
                type="button"
                onClick={() => { setIsLoginMode(false); setMessage(null); setRetryAfterSec(0); }}
                style={{ background: 'none', border: 'none', color: '#1B2A4A', cursor: 'pointer', textDecoration: 'underline', padding: 0, font: 'inherit' }}
              >
                新規登録
              </button>
            </span>
          ) : (
            <span>
              すでにアカウントをお持ちの方は{' '}
              <button
                type="button"
                onClick={() => { setIsLoginMode(true); setMessage(null); }}
                style={{ background: 'none', border: 'none', color: '#1B2A4A', cursor: 'pointer', textDecoration: 'underline', padding: 0, font: 'inherit' }}
              >
                ログイン
              </button>
            </span>
          )}
        </div>
      </form>
    </div>
  );
}