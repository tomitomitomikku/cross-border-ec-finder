const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

interface FavoriteItem {
  id: number;
  keyword: string;
  url: string;
  site_name: string;
  created_at: string;
}

type MiniGameId = 'battle' | 'whack' | 'just' | 'sort' | 'flash';

interface RankingEntry {
  rank: number;
  userId: number;
  displayName: string;
  score: number;
  updatedAt: string;
}

const LOCAL_BEST_STORAGE_KEY = 'item_journal_minigame_best_v1';

const GAME_META: { id: MiniGameId; label: string; unit: string }[] = [
  { id: 'battle', label: '0.85秒バトル', unit: '戦力' },
  { id: 'whack', label: '転売ヤー叩き', unit: '点' },
  { id: 'just', label: '1.00秒目押し', unit: 'ms差' },
  { id: 'sort', label: '高速仕分け', unit: 'コンボ' },
  { id: 'flash', label: '瞬間暗算', unit: '連続' }
];

function formatScoreValue(gameId: MiniGameId, score: number | undefined): string {
  if (score === undefined || score === null) return '未記録';
  if (gameId === 'just') return `±${(score / 1000).toFixed(2)}秒`;
  if (gameId === 'battle') return `${score.toLocaleString()}`;
  if (gameId === 'whack') return `${score}点`;
  if (gameId === 'sort') return `${score}コンボ`;
  return `${score}連続`;
}

function readLocalBest(): Partial<Record<MiniGameId, number>> {
  try {
    const raw = localStorage.getItem(LOCAL_BEST_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export default function MyPage() {
  const navigate = useNavigate();
  const [favorites, setFavorites] = useState<FavoriteItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);

  const [localBest, setLocalBest] = useState<Partial<Record<MiniGameId, number>>>(() => readLocalBest());
  const [selectedRankingGame, setSelectedRankingGame] = useState<MiniGameId>('battle');
  const [ranking, setRanking] = useState<RankingEntry[]>([]);
  const [rankingLoading, setRankingLoading] = useState<boolean>(false);
  const [currentUserId, setCurrentUserId] = useState<number | null>(null);

  useEffect(() => {
    async function loadFavorites() {
      try {
        const res = await fetch(`${API_BASE_URL}/api/favorites`, {
          credentials: 'include'
        });
        if (!res.ok) {
          alert('ログインが必要です');
          navigate('/login');
          return;
        }
        const data = await res.json();
        setFavorites(data);
      } catch (err) {
        console.error('通信エラー:', err);
      } finally {
        setLoading(false);
      }
    }

    async function loadMe() {
      try {
        const res = await fetch(`${API_BASE_URL}/api/me`, { credentials: 'include' });
        if (res.ok) {
          const data = await res.json();
          setCurrentUserId(data.userId ?? null);
        }
      } catch {
        // ignore
      }
    }

    setLocalBest(readLocalBest());
    void loadFavorites();
    void loadMe();
  }, [navigate]);

  useEffect(() => {
    let active = true;
    async function fetchRanking() {
      setRankingLoading(true);
      try {
        const res = await fetch(
          `${API_BASE_URL}/api/minigame-ranking?gameId=${encodeURIComponent(selectedRankingGame)}`,
          { credentials: 'include' }
        );
        if (res.ok && active) {
          const data = await res.json();
          setRanking(Array.isArray(data.ranking) ? data.ranking : []);
        }
      } catch (err) {
        console.error('ランキング取得エラー:', err);
      } finally {
        if (active) setRankingLoading(false);
      }
    }
    void fetchRanking();
    return () => {
      active = false;
    };
  }, [selectedRankingGame]);

  const handleDelete = async (id: number) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/favorites/${id}`, {
        method: 'DELETE',
        credentials: 'include'
      });
      if (res.ok) {
        alert('お気に入りから削除しました');
        setFavorites(prev => prev.filter(item => item.id !== id));
      } else {
        alert('削除に失敗しました');
      }
    } catch (err) {
      console.error('通信エラー:', err);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch(`${API_BASE_URL}/api/logout`, {
        method: 'POST',
        credentials: 'include'
      });
      navigate('/login');
    } catch (err) {
      console.error('ログアウトエラー:', err);
      navigate('/login');
    }
  };

  return (
    <div style={{ maxWidth: '420px', margin: '30px auto', padding: '16px', fontFamily: 'sans-serif', background: '#F7F3E9', color: '#1B1B1B', borderRadius: '8px' }}>
      <nav style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '15px' }}>
        <button
          onClick={() => navigate('/dashboard')}
          style={{ background: 'none', border: 'none', color: '#1B2A4A', cursor: 'pointer', padding: 0, fontSize: '0.9em', textDecoration: 'underline' }}
        >
          &laquo; 検索画面に戻る
        </button>
        <button
          onClick={handleLogout}
          style={{ background: 'none', border: 'none', color: '#B23A2E', cursor: 'pointer', padding: 0, fontSize: '0.9em', textDecoration: 'underline', fontWeight: 'bold' }}
        >
          ログアウト
        </button>
      </nav>

      <h1 style={{ fontSize: '1.2em', color: '#1B2A4A', marginBottom: '15px', borderBottom: '1px solid #1B2A4A', paddingBottom: '5px' }}>
        Item Journal - マイページ
      </h1>

      {/* 自分の自己ベスト記録帳 */}
      <section style={{ marginBottom: '20px', background: '#fff', border: '1px solid #1B2A4A', borderRadius: '6px', padding: '12px' }}>
        <h2 style={{ fontSize: '0.95em', color: '#1B2A4A', margin: '0 0 10px 0' }}>
          自分の自己ベスト記録
        </h2>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          {GAME_META.map((g) => (
            <div
              key={g.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '6px 8px',
                background: '#F7F3E9',
                borderRadius: '4px',
                fontSize: '0.82em'
              }}
            >
              <span style={{ fontWeight: 'bold', color: '#1B2A4A' }}>{g.label}</span>
              <span style={{ fontWeight: 'bold', color: '#B23A2E' }}>
                {formatScoreValue(g.id, localBest[g.id])}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* 全ユーザーランキング */}
      <section style={{ marginBottom: '20px', background: '#fff', border: '1px solid #1B2A4A', borderRadius: '6px', padding: '12px' }}>
        <h2 style={{ fontSize: '0.95em', color: '#1B2A4A', margin: '0 0 8px 0' }}>
          全ユーザーランキング（TOP5）
        </h2>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '10px' }}>
          {GAME_META.map((g) => {
            const active = selectedRankingGame === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => setSelectedRankingGame(g.id)}
                style={{
                  padding: '4px 8px',
                  fontSize: '0.75em',
                  fontWeight: active ? 'bold' : 'normal',
                  background: active ? '#1B2A4A' : '#F7F3E9',
                  color: active ? '#fff' : '#1B2A4A',
                  border: '1px solid #1B2A4A',
                  borderRadius: '4px',
                  cursor: 'pointer'
                }}
              >
                {g.label}
              </button>
            );
          })}
        </div>

        {rankingLoading ? (
          <p style={{ fontSize: '0.8em', color: '#706a5a', margin: 0 }}>ランキングを読み込み中...</p>
        ) : ranking.length === 0 ? (
          <p style={{ fontSize: '0.8em', color: '#706a5a', margin: 0 }}>まだ登録スコアがありません。</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
            {ranking.map((entry) => {
              const isMe = currentUserId !== null && entry.userId === currentUserId;
              return (
                <div
                  key={`${entry.userId}-${entry.rank}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '6px 8px',
                    fontSize: '0.82em',
                    borderRadius: '4px',
                    background: isMe ? '#fff3cd' : '#f9f9f9',
                    border: isMe ? '1px solid #b23a2e' : '1px solid #e5e5e5'
                  }}
                >
                  <span>
                    <strong>#{entry.rank}</strong> {entry.displayName}
                    {isMe && <span style={{ marginLeft: '6px', fontSize: '0.75em', color: '#B23A2E', fontWeight: 'bold' }}>(自分)</span>}
                  </span>
                  <span style={{ fontWeight: 'bold', color: '#1B2A4A' }}>
                    {formatScoreValue(selectedRankingGame, entry.score)}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* お気に入り一覧 */}
      <h2 style={{ fontSize: '0.95em', color: '#1B2A4A', marginBottom: '8px' }}>お気に入り一覧</h2>

      {loading && <p style={{ fontSize: '0.85em', color: '#706a5a' }}>読み込み中...</p>}

      {!loading && favorites.length === 0 && (
        <p style={{ fontSize: '0.85em', color: '#706a5a' }}>まだお気に入りがありません。</p>
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
        {favorites.map((fav) => (
          <div
            key={fav.id}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              border: '1px dashed #1B2A4A',
              background: '#fff',
              padding: '8px 10px',
              fontSize: '0.85em'
            }}
          >
            <div style={{ display: 'flex', flexDirection: 'column', overflow: 'hidden', paddingRight: '8px' }}>
              <a href={fav.url} target="_blank" rel="noopener noreferrer" style={{ color: '#1B2A4A', textDecoration: 'none', fontWeight: 'bold', wordBreak: 'break-all' }}>
                {fav.site_name || fav.url}
              </a>
              <span style={{ fontSize: '0.8em', color: '#706a5a', marginTop: '2px' }}>
                検索キーワード: {fav.keyword}
              </span>
            </div>
            <button
              onClick={() => handleDelete(fav.id)}
              style={{ background: 'none', border: 'none', color: '#B23A2E', fontSize: '1.1em', cursor: 'pointer', flex: 'none', padding: '4px' }}
            >
              ☓
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}