import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { safeHref } from '../utils/url';

interface FavoriteItem {
  id: number;
  keyword: string;
  url: string;
  site_name: string;
  created_at: string;
}

type MiniGameId = 'battle' | 'whack' | 'just' | 'sort' | 'flash';
type DifficultyId = 'normal' | 'hard' | 'veryhard' | 'ex';

interface RankingEntry {
  rank: number;
  userId: number;
  displayName: string;
  score: number;
  difficulty?: DifficultyId;
  updatedAt: string;
}

type BestScoreMapV2 = Partial<Record<MiniGameId, Partial<Record<DifficultyId, number>>>>;

const LOCAL_BEST_STORAGE_KEY_V2 = 'item_journal_minigame_best_v2';
const LOCAL_BEST_STORAGE_KEY_V1 = 'item_journal_minigame_best_v1';

const GAME_META: { id: MiniGameId; label: string; unit: string }[] = [
  { id: 'battle', label: '数字バトル', unit: '戦力' },
  { id: 'whack', label: '転売ヤー叩き', unit: '点' },
  { id: 'just', label: '1.00秒目押し', unit: 'ms差' },
  { id: 'sort', label: '高速仕分け', unit: 'コンボ' },
  { id: 'flash', label: '瞬間暗算', unit: '連続' }
];

const DIFFICULTY_META: {
  id: DifficultyId;
  label: string;
  badgeClass: string;
  activeBtnClass: string;
  idleBtnClass: string;
}[] = [
  {
    id: 'normal',
    label: 'NORMAL',
    badgeClass: 'bg-emerald-800 text-white',
    activeBtnClass: 'border-emerald-800 bg-emerald-800 text-white',
    idleBtnClass: 'border-emerald-800 bg-paper text-emerald-800 hover:bg-emerald-50',
  },
  {
    id: 'hard',
    label: 'HARD',
    badgeClass: 'bg-navy text-paper',
    activeBtnClass: 'border-navy bg-navy text-paper',
    idleBtnClass: 'border-navy bg-paper text-navy hover:bg-navy/10',
  },
  {
    id: 'veryhard',
    label: 'VERYHARD',
    badgeClass: 'bg-stamp-red text-paper',
    activeBtnClass: 'border-stamp-red bg-stamp-red text-paper',
    idleBtnClass: 'border-stamp-red bg-paper text-stamp-red hover:bg-stamp-red/10',
  },
  {
    id: 'ex',
    label: 'EX (限界)',
    badgeClass: 'bg-purple-800 text-white',
    activeBtnClass: 'border-purple-800 bg-purple-800 text-white',
    idleBtnClass: 'border-purple-800 bg-paper text-purple-800 hover:bg-purple-50',
  },
];

function formatScoreValue(gameId: MiniGameId, score: number | undefined): string {
  if (score === undefined || score === null) return '未記録';
  if (gameId === 'just') return `±${(score / 1000).toFixed(3)}秒`;
  if (gameId === 'battle') return `${score.toLocaleString()}`;
  if (gameId === 'whack') return `${score}点`;
  if (gameId === 'sort') return `${score}コンボ`;
  return `${score}連続`;
}

function readLocalBestV2(): BestScoreMapV2 {
  try {
    const rawV2 = localStorage.getItem(LOCAL_BEST_STORAGE_KEY_V2);
    if (rawV2) {
      return JSON.parse(rawV2);
    }

    const rawV1 = localStorage.getItem(LOCAL_BEST_STORAGE_KEY_V1);
    if (!rawV1) return {};
    const parsedV1: Partial<Record<MiniGameId, number>> = JSON.parse(rawV1);
    const migrated: BestScoreMapV2 = {};
    (Object.keys(parsedV1) as MiniGameId[]).forEach((gId) => {
      const val = parsedV1[gId];
      if (typeof val === 'number') {
        migrated[gId] = { normal: val };
      }
    });
    return migrated;
  } catch {
    return {};
  }
}

export default function MyPage() {
  const navigate = useNavigate();
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [favoritesError, setFavoritesError] = useState<string>('');

  const [localBestMap, setLocalBestMap] = useState<BestScoreMapV2>(() => readLocalBestV2());
  const [selectedGame, setSelectedGame] = useState<MiniGameId>('battle');
  const [selectedDifficulty, setSelectedDifficulty] = useState<DifficultyId>('normal');
  const [ranking, setRanking] = useState<RankingEntry[]>([]);
  const [rankingLoading, setRankingLoading] = useState<boolean>(false);
  // ランキングを取得できなかったときの案内（「まだ登録スコアがない」と区別して表示する）
  const [rankingError, setRankingError] = useState<string>('');
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);

  useEffect(() => {
    async function loadFavorites() {
      try {
        const data = await api.listFavorites();
        setFavorites(Array.isArray(data) ? data : []);
      } catch (err: any) {
        if (err?.status === 401) {
          // 未ログイン（セッション切れ）のときだけログイン画面へ
          alert('ログインが必要です');
          navigate('/login');
          return;
        }
        // 500 など 401 以外のエラー・通信失敗・時間切れはこの画面でエラーを表示する
        console.error('お気に入りの取得に失敗しました:', err);
        setFavoritesError(
          err?.status
            ? `お気に入りを読み込めませんでした（${err.status}）。時間をおいて再度お試しください。`
            : 'お気に入りを読み込めませんでした。通信状況を確認してください。'
        );
      } finally {
        setLoading(false);
      }
    }

    async function loadMe() {
      try {
        const data = await api.me();
        setCurrentUserId(typeof data?.userId === 'number' ? data.userId : null);
      } catch {
        // ignore
      }
    }

    setLocalBestMap(readLocalBestV2());
    void loadFavorites();
    void loadMe();
  }, [navigate]);

  useEffect(() => {
    let active = true;
    async function fetchRanking() {
      setRankingLoading(true);
      setRankingError('');
      try {
        const data = await api.miniGameRanking(selectedGame, selectedDifficulty);
        if (active) {
          const list: RankingEntry[] = Array.isArray(data.ranking) ? data.ranking : [];
          const filtered = list.filter(
            (entry) => !entry.difficulty || entry.difficulty === selectedDifficulty
          );
          setRanking(filtered);
        }
      } catch (err: any) {
        console.error('ランキング取得エラー:', err);
        if (active) {
          setRanking([]);
          setRankingError(
            err?.status
              ? `ランキングを読み込めませんでした（${err.status}）。時間をおいて再度お試しください。`
              : 'ランキングを読み込めませんでした。通信状況を確認してください。'
          );
        }
      } finally {
        if (active) setRankingLoading(false);
      }
    }
    void fetchRanking();
    return () => {
      active = false;
    };
  }, [selectedGame, selectedDifficulty]);

  const handleDelete = async (id: number) => {
    // #3845: 押し間違いで消さないよう、削除の前に確認する
    if (!window.confirm('このお気に入りを削除しますか？')) return;
    try {
      await api.deleteFavorite(id);
      alert('お気に入りから削除しました');
      setFavorites(prev => prev.filter(item => item.id !== id));
    } catch (err: any) {
      if (err?.status) {
        alert('削除に失敗しました');
      } else {
        console.error('通信エラー:', err);
      }
    }
  };

  const handleLogout = async () => {
    try {
      await api.logout(); // サーバーがセッションを削除する
    } catch (err) {
      console.error('ログアウトエラー:', err);
    }
    navigate('/login');
  };

  const activeDiffMeta = DIFFICULTY_META.find((d) => d.id === selectedDifficulty) || DIFFICULTY_META[0];

  return (
    <div className="mx-auto my-6 max-w-md rounded-xl border border-line bg-paper p-4 text-ink shadow-xs">
      <nav className="mb-4 flex items-center justify-between border-b border-line pb-2.5 text-sm">
        <button
          type="button"
          onClick={() => navigate('/dashboard')}
          className="cursor-pointer border-0 bg-transparent p-0 font-medium text-navy underline underline-offset-4 transition hover:text-stamp-red"
        >
          « 検索画面に戻る
        </button>
        <button
          type="button"
          onClick={handleLogout}
          className="cursor-pointer border-0 bg-transparent p-0 font-bold text-stamp-red underline underline-offset-4 transition hover:opacity-80"
        >
          ログアウト
        </button>
      </nav>

      <h1 className="mb-4 border-b-2 border-navy pb-1.5 text-xl font-bold text-navy">
        Item Journal - マイページ
      </h1>

      {/* 自分の自己ベスト記録帳 */}
      <section className="mb-5 rounded-xl border border-navy/30 bg-white p-3.5 shadow-xs">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="m-0 text-sm font-bold text-navy">
            自分の自己ベスト記録
          </h2>
          <span
            className={`rounded-sm px-2 py-0.5 text-[11px] font-bold ${activeDiffMeta.badgeClass}`}
          >
            {activeDiffMeta.label}
          </span>
        </div>

        {/* 難易度切り替えタブ（自己ベスト・ランキング共通） */}
        <div className="mb-2.5 flex flex-wrap gap-1">
          {DIFFICULTY_META.map((d) => {
            const active = selectedDifficulty === d.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setSelectedDifficulty(d.id)}
                className={`cursor-pointer rounded-md border px-2 py-1 text-xs font-bold transition ${
                  active ? d.activeBtnClass : d.idleBtnClass
                }`}
              >
                {d.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col gap-1.5">
          {GAME_META.map((g) => (
            <div
              key={g.id}
              className="flex items-center justify-between rounded-md border border-line/60 bg-paper/70 px-2.5 py-1.5 text-xs"
            >
              <span className="font-bold text-navy">{g.label}</span>
              <span className="font-bold text-stamp-red">
                {formatScoreValue(g.id, localBestMap[g.id]?.[selectedDifficulty])}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 全ユーザーランキング */}
      <section className="mb-5 rounded-xl border border-navy/30 bg-white p-3.5 shadow-xs">
        <h2 className="m-0 mb-2 text-sm font-bold text-navy">
          全ユーザーランキング（TOP5 / {activeDiffMeta.label}）
        </h2>

        <div className="mb-2.5 flex flex-wrap gap-1">
          {GAME_META.map((g) => {
            const active = selectedGame === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedGame(g.id)}
                className={`cursor-pointer rounded-md border px-2 py-1 text-xs transition ${
                  active
                    ? 'border-navy bg-navy font-bold text-paper'
                    : 'border-navy bg-paper text-navy hover:bg-navy/10'
                }`}
              >
                {g.label}
              </button>
            );
          })}
        </div>

        {rankingLoading ? (
          <p className="m-0 text-xs text-ink/70">ランキングを読み込み中...</p>
        ) : rankingError ? (
          <p className="m-0 text-xs font-bold text-stamp-red">{rankingError}</p>
        ) : ranking.length === 0 ? (
          <p className="m-0 text-xs text-ink/70">
            {activeDiffMeta.label} の登録スコアはまだありません。
          </p>
        ) : (
          <div className="flex flex-col gap-1.5">
            {ranking.map((entry) => {
              const isMe = currentUserId !== null && entry.userId === currentUserId;
              return (
                <div
                  key={`${selectedGame}-${selectedDifficulty}-${entry.userId}-${entry.rank}`}
                  className={`flex items-center justify-between rounded-md border px-2.5 py-1.5 text-xs ${
                    isMe
                      ? 'border-stamp-red bg-amber-100/80'
                      : 'border-line/70 bg-paper/40'
                  }`}
                >
                  <span className="text-ink">
                    <strong className="text-navy">#{entry.rank}</strong> {entry.displayName}
                    {isMe && (
                      <span className="ml-1.5 text-[11px] font-bold text-stamp-red">
                        (自分)
                      </span>
                    )}
                  </span>
                  <span className="font-bold text-navy">
                    {formatScoreValue(selectedGame, entry.score)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* お気に入り一覧 */}
      <h2 className="mb-2 text-sm font-bold text-navy">お気に入り一覧</h2>

      {loading && <p className="text-xs text-ink/70">読み込み中...</p>}

      {!loading && favoritesError && (
        <p className="text-xs font-bold text-stamp-red">{favoritesError}</p>
      )}

      {!loading && !favoritesError && favorites.length === 0 && (
        <p className="text-xs text-ink/70">まだお気に入りがありません。</p>
      )}

      <div className="flex flex-col gap-2">
        {favorites.map((fav) => (
          <div
            key={fav.id}
            className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-navy/60 bg-white px-3 py-2 text-xs shadow-2xs transition hover:border-navy"
          >
            <div className="flex min-w-0 flex-1 flex-col pr-2">
              <a
                href={safeHref(fav.url)}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all font-bold text-navy no-underline hover:text-stamp-red hover:underline"
              >
                {fav.site_name || fav.url}
              </a>
              <span className="mt-0.5 text-[11px] text-ink/70">
                検索キーワード: {fav.keyword}
              </span>
            </div>
            <button
              type="button"
              onClick={() => handleDelete(fav.id)}
              className="shrink-0 cursor-pointer border-0 bg-transparent p-1 text-base leading-none text-stamp-red transition hover:opacity-75"
            >
              ☓
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}