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
  const [message, setMessage] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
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
          setMessage({ text: '登録できました。ログインしてください。', tone: 'success' });
          setIsLoginMode(true);
        }
      } else {
        if (isLoginMode && typeof data.retryAfterSec === 'number' && data.retryAfterSec > 0) {
          setRetryAfterSec(data.retryAfterSec);
        }
        setMessage({ text: data.error || 'エラーが発生しました', tone: 'error' });
      }
    } catch (err) {
      setMessage({ text: '通信エラーが発生しました。', tone: 'error' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const isBlocked = isLoginMode && retryAfterSec > 0;

  return (
    <div className="mx-auto my-6 w-80 max-w-full rounded-xl border border-navy bg-paper p-5 text-ink shadow-xs">
      <h1 className="mb-5 border-b-2 border-navy pb-2 text-center text-xl font-bold tracking-wide text-navy">
        Item Journal
      </h1>

      <form
        onSubmit={handleSubmit}
        className="rounded-lg border border-line bg-white p-4 shadow-2xs"
      >
        <h2 className="mt-0 mb-4 text-base font-bold text-navy">
          {isLoginMode ? 'ログイン' : '新規登録'}
        </h2>

        <input
          type="email"
          placeholder="メールアドレス"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={isBlocked || isSubmitting}
          required
          className="mb-2.5 w-full rounded-md border border-line bg-paper/40 px-3 py-2 text-sm text-ink placeholder:text-ink/40 focus:border-navy focus:bg-white focus:outline-none disabled:opacity-60"
        />
        <input
          type="password"
          placeholder={isLoginMode ? 'パスワード' : 'パスワード（8文字以上）'}
          minLength={isLoginMode ? undefined : 8}
          maxLength={72}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={isBlocked || isSubmitting}
          required
          className="mb-4 w-full rounded-md border border-line bg-paper/40 px-3 py-2 text-sm text-ink placeholder:text-ink/40 focus:border-navy focus:bg-white focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={isBlocked || isSubmitting}
          className={`w-full rounded-md border-0 py-2.5 text-sm font-bold text-paper transition ${
            isBlocked || isSubmitting
              ? 'cursor-not-allowed bg-navy/50'
              : 'cursor-pointer bg-navy hover:bg-stamp-red'
          }`}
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
          <div
            className={`mt-2.5 text-xs font-medium ${
              message.tone === 'success' ? 'text-emerald-800' : 'text-stamp-red'
            }`}
          >
            {message.text}
          </div>
        )}

        {isBlocked && (
          <div className="mt-1.5 text-xs font-medium text-stamp-red">
            試行回数の上限（4回）に達したため、1時間ログインを制限しています。
          </div>
        )}

        <div className="mt-4 text-center text-xs text-ink/70">
          {isLoginMode ? (
            <span>
              アカウントをお持ちでない方は{' '}
              <button
                type="button"
                onClick={() => { setIsLoginMode(false); setMessage(null); setRetryAfterSec(0); }}
                className="cursor-pointer border-0 bg-transparent p-0 font-bold text-navy underline underline-offset-4 transition hover:text-stamp-red"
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
                className="cursor-pointer border-0 bg-transparent p-0 font-bold text-navy underline underline-offset-4 transition hover:text-stamp-red"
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