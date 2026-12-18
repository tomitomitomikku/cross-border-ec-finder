import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';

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

  // ロック中の残り秒数を1秒ごとに減らす。
  // 依存は「数えているかどうか」だけにし、毎秒タイマーを作り直さない（指摘事項_17 ERR-05）
  const isCountingDown = retryAfterSec > 0;
  useEffect(() => {
    if (!isCountingDown) return;

    const timer = window.setInterval(() => {
      setRetryAfterSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);

    return () => window.clearInterval(timer);
  }, [isCountingDown]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (isLoginMode && retryAfterSec > 0) return;

    setMessage(null);
    setIsSubmitting(true);

    try {
      if (isLoginMode) {
        await api.login(email, password); // サーバーがセッションCookieを設定する（JWTは保存しない）
        setRetryAfterSec(0);
        navigate('/dashboard');
      } else {
        await api.signup(email, password);
        setMessage({ text: '登録できました。ログインしてください。', tone: 'success' });
        setIsLoginMode(true);
      }
    } catch (err: any) {
      // 429（ログインの試行回数の超過）の場合は、残り秒数でログインを止める
      if (isLoginMode && typeof err?.data?.retryAfterSec === 'number' && err.data.retryAfterSec > 0) {
        setRetryAfterSec(err.data.retryAfterSec);
      }
      // err.status がある場合はサーバーからのエラー、ない場合は通信失敗（err.timeout は時間切れ）
      setMessage({
        text: err?.status
          ? (err.message || 'エラーが発生しました')
          : err?.timeout
            ? err.message
            : '通信エラーが発生しました。',
        tone: 'error'
      });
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
            {/* 制限の理由（同じアドレスで4回／同じ回線から1時間30回）はサーバーの文で上に出す（指摘事項_23 ERR-02） */}
            ログイン試行回数の上限に達したため、一時的にログインを制限しています。
          </div>
        )}

        <div className="mt-4 text-center text-xs text-ink/70">
          {isLoginMode ? (
            <span>
              アカウントをお持ちでない方は{' '}
              <button
                type="button"
                onClick={() => { setIsLoginMode(false); setMessage(null); /* 制限の残り時間は消さない（新規登録から戻っても続く） */ }}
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