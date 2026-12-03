import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000';

// --- 型定義 ---
interface SmartItem {
  url: string;
  title: string;
  trust: 'trusted' | 'unknown' | 'risky';
  trustReason?: string;
  trustEvidence?: string[];
  trustAdjusted?: boolean;
  snippet: string;
  region?: 'domestic' | 'overseas';
}

interface MarketPriceResult {
  sufficient: boolean;
  message?: string;
  error?: string;
  releaseDate?: string;
  manufacturer?: string;
  description?: string;
  priceRangeLow?: number;
  priceRangeHigh?: number;
  note?: string;
}

type MiniGameId = 'battle' | 'whack' | 'just' | 'sort' | 'flash';
type DifficultyId = 'normal' | 'hard' | 'veryhard' | 'ex';

const DIFFICULTY_META: { id: DifficultyId; label: string; color: string }[] = [
  { id: 'normal', label: 'NORMAL', color: '#2d6a2d' },
  { id: 'hard', label: 'HARD', color: '#1b2a4a' },
  { id: 'veryhard', label: 'VERYHARD', color: '#b23a2e' },
  { id: 'ex', label: 'EX (限界)', color: '#7b1fa2' }
];

const DIFFICULTY_ORDER: DifficultyId[] = ['normal', 'hard', 'veryhard', 'ex'];

const LOCAL_BEST_STORAGE_KEY = 'item_journal_minigame_best_v2';
const LOCAL_UNLOCK_STORAGE_KEY = 'item_journal_minigame_unlocks_v1';

type BestScoreMap = Partial<Record<MiniGameId, Partial<Record<DifficultyId, number>>>>;
type UnlockMap = Partial<Record<MiniGameId, DifficultyId[]>>;

function readLocalBestMap(): BestScoreMap {
  try {
    const raw = localStorage.getItem(LOCAL_BEST_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function getLocalBest(gameId: MiniGameId, difficulty: DifficultyId): number | undefined {
  return readLocalBestMap()[gameId]?.[difficulty];
}

function readUnlockedDifficulties(gameId: MiniGameId): DifficultyId[] {
  try {
    const raw = localStorage.getItem(LOCAL_UNLOCK_STORAGE_KEY);
    const map: UnlockMap = raw ? JSON.parse(raw) : {};
    const list = map[gameId] || ['normal'];
    return list.includes('normal') ? list : ['normal', ...list];
  } catch {
    return ['normal'];
  }
}

function unlockDifficulty(gameId: MiniGameId, targetDiff: DifficultyId): DifficultyId[] {
  try {
    const raw = localStorage.getItem(LOCAL_UNLOCK_STORAGE_KEY);
    const map: UnlockMap = raw ? JSON.parse(raw) : {};
    const current = new Set<DifficultyId>(map[gameId] || ['normal']);
    current.add('normal');
    current.add(targetDiff);
    const ordered = DIFFICULTY_ORDER.filter((d) => current.has(d));
    map[gameId] = ordered;
    localStorage.setItem(LOCAL_UNLOCK_STORAGE_KEY, JSON.stringify(map));
    return ordered;
  } catch {
    return ['normal', targetDiff];
  }
}

async function recordMiniGameScore(gameId: MiniGameId, difficulty: DifficultyId, score: number) {
  if (!Number.isFinite(score) || score < 0) return;
  const cleanScore = Math.round(score);

  const currentMap = readLocalBestMap();
  const prevBest = currentMap[gameId]?.[difficulty];
  const isBetter =
    prevBest === undefined
      ? true
      : gameId === 'just'
      ? cleanScore < prevBest
      : cleanScore > prevBest;

  if (isBetter) {
    if (!currentMap[gameId]) currentMap[gameId] = {};
    currentMap[gameId]![difficulty] = cleanScore;
    try {
      localStorage.setItem(LOCAL_BEST_STORAGE_KEY, JSON.stringify(currentMap));
    } catch {
      // ignore
    }
  }

  try {
    await fetch(`${API_BASE_URL}/api/minigame-scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ gameId, difficulty, score: cleanScore })
    });
  } catch {
    // ignore offline/unauthenticated
  }
}

interface GameProps {
  difficulty: DifficultyId;
  onUnlockNext: (nextDiff: DifficultyId) => void;
}

// ==========================================
// 1. 数字ゲートバトル
// ==========================================
interface NumberGate {
  label: string;
  apply: (n: number) => number;
  isGood: boolean;
}

const GOOD_GATES: NumberGate[] = [
  { label: '×3', apply: (n) => n * 3, isGood: true },
  { label: '×2', apply: (n) => n * 2, isGood: true },
  { label: '+40', apply: (n) => n + 40, isGood: true },
  { label: '+25', apply: (n) => n + 25, isGood: true }
];

const TRAP_GATES: NumberGate[] = [
  { label: '-15', apply: (n) => Math.max(1, n - 15), isGood: false },
  { label: '-30', apply: (n) => Math.max(1, n - 30), isGood: false },
  { label: '÷2', apply: (n) => Math.max(1, Math.floor(n / 2)), isGood: false },
  { label: '÷3', apply: (n) => Math.max(1, Math.floor(n / 3)), isGood: false },
  { label: '= 1', apply: () => 1, isGood: false }
];

const BATTLE_CONFIG: Record<
  DifficultyId,
  { timeLimitMs: number; goodCount: number; clearKills: number; enemies: { name: string; power: number }[] }
> = {
  normal: {
    timeLimitMs: 1600,
    goodCount: 3,
    clearKills: 2,
    enemies: [
      { name: '見習いスライム', power: 25 },
      { name: '転売ヤー見習い', power: 90 },
      { name: '怪しいショップ長', power: 300 }
    ]
  },
  hard: {
    timeLimitMs: 1200,
    goodCount: 2,
    clearKills: 3,
    enemies: [
      { name: '見習いスライム軍団', power: 35 },
      { name: '転売ヤーロボ', power: 160 },
      { name: '怪しい激安サイト魔王', power: 700 },
      { name: '巨大ドラゴン', power: 2500 }
    ]
  },
  veryhard: {
    timeLimitMs: 950,
    goodCount: 2,
    clearKills: 4,
    enemies: [
      { name: '見習いスライム軍団', power: 40 },
      { name: '転売ヤーロボ改', power: 220 },
      { name: '怪しい激安サイト魔王', power: 1200 },
      { name: '巨大ドラゴン', power: 5500 },
      { name: '伝説のオーバーロード', power: 20000 }
    ]
  },
  ex: {
    timeLimitMs: 750,
    goodCount: 1,
    clearKills: 5,
    enemies: [
      { name: '真・スライム帝王', power: 50 },
      { name: '極限転売ヤーΩ', power: 300 },
      { name: '深淵の詐欺サイト神', power: 1800 },
      { name: '終焉の破壊竜', power: 10000 },
      { name: '人類限界オーバーロード', power: 50000 }
    ]
  }
};

function pickBattleGates(goodCount: number): NumberGate[] {
  const goods = [...GOOD_GATES].sort(() => Math.random() - 0.5).slice(0, goodCount);
  const traps = [...TRAP_GATES].sort(() => Math.random() - 0.5).slice(0, 4 - goodCount);
  return [...goods, ...traps].sort(() => Math.random() - 0.5);
}

function NumberGateBattleGame({ difficulty, onUnlockNext }: GameProps) {
  const cfg = BATTLE_CONFIG[difficulty];
  const [value, setValue] = useState<number>(1);
  const [step, setStep] = useState<number>(0);
  const [stage, setStage] = useState<number>(0);
  const [best, setBest] = useState<number>(() => getLocalBest('battle', difficulty) ?? 1);
  const [gates, setGates] = useState<NumberGate[]>(() => pickBattleGates(cfg.goodCount));
  const [timeLeftMs, setTimeLeftMs] = useState<number>(cfg.timeLimitMs);
  const [log, setLog] = useState<string>(
    `${(cfg.timeLimitMs / 1000).toFixed(2)}秒以内に選択！（${cfg.clearKills}体撃破でクリア）`
  );
  const [isGameOver, setIsGameOver] = useState<boolean>(false);

  useEffect(() => {
    setValue(1);
    setStep(0);
    setStage(0);
    setBest(getLocalBest('battle', difficulty) ?? 1);
    setGates(pickBattleGates(cfg.goodCount));
    setTimeLeftMs(cfg.timeLimitMs);
    setIsGameOver(false);
    setLog(`${(cfg.timeLimitMs / 1000).toFixed(2)}秒以内に選択！（${cfg.clearKills}体撃破でクリア）`);
  }, [difficulty, cfg.timeLimitMs, cfg.goodCount, cfg.clearKills]);

  const isBattleTurn = step > 0 && step % 3 === 0;
  const currentEnemy = cfg.enemies[stage % cfg.enemies.length];
  const enemyPower = currentEnemy.power * (Math.floor(stage / cfg.enemies.length) + 1);

  useEffect(() => {
    if (isGameOver || isBattleTurn) return;

    setTimeLeftMs(cfg.timeLimitMs);
    const start = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - start;
      const remain = Math.max(0, cfg.timeLimitMs - elapsed);
      setTimeLeftMs(remain);

      if (remain <= 0) {
        window.clearInterval(timer);
        if (difficulty === 'normal') {
          const autoGate = gates[0];
          const nextVal = Math.max(1, autoGate.apply(value));
          setValue(nextVal);
          setStep((prev) => prev + 1);
          setGates(pickBattleGates(cfg.goodCount));
          setLog(`時間切れ自動突入！ ${autoGate.label} → 戦力 ${nextVal}`);
          if (nextVal > best) {
            setBest(nextVal);
            void recordMiniGameScore('battle', difficulty, nextVal);
          }
        } else {
          setIsGameOver(true);
          setLog(`時間切れ！ ${(cfg.timeLimitMs / 1000).toFixed(2)}秒の壁を越えられなかった…`);
        }
      }
    }, 16);

    return () => window.clearInterval(timer);
  }, [step, isGameOver, isBattleTurn, difficulty, cfg.timeLimitMs, cfg.goodCount, gates, value, best]);

  const chooseGate = (gate: NumberGate) => {
    if (isGameOver || isBattleTurn) return;
    const nextValue = Math.max(1, gate.apply(value));
    setValue(nextValue);
    setStep((prev) => prev + 1);
    setGates(pickBattleGates(cfg.goodCount));
    setLog(
      gate.isGood
        ? `ナイス！ ${gate.label} → 戦力 ${nextValue}`
        : `トラップ被弾！ ${gate.label} → 戦力 ${nextValue}`
    );
    if (nextValue > best) {
      setBest(nextValue);
      void recordMiniGameScore('battle', difficulty, nextValue);
    }
  };

  const fightEnemy = () => {
    if (value >= enemyPower) {
      const costRate = difficulty === 'normal' ? 0.15 : difficulty === 'hard' ? 0.25 : 0.35;
      const remain = Math.max(1, value - Math.floor(enemyPower * costRate));
      const nextStage = stage + 1;
      setValue(remain);
      setStage(nextStage);
      setStep((prev) => prev + 1);
      setGates(pickBattleGates(cfg.goodCount));

      if (nextStage === cfg.clearKills) {
        const idx = DIFFICULTY_ORDER.indexOf(difficulty);
        if (idx >= 0 && idx < DIFFICULTY_ORDER.length - 1) {
          const nextDiff = DIFFICULTY_ORDER[idx + 1];
          onUnlockNext(nextDiff);
          setLog(`🎉 ${difficulty.toUpperCase()} クリア！ ${nextDiff.toUpperCase()} 解放！（残り戦力: ${remain}）`);
        } else {
          setLog(`👑 EX完全制覇達成！！ 伝説のプレイヤー誕生！（残り戦力: ${remain}）`);
        }
      } else {
        setLog(`撃破！ ${currentEnemy.name}（${enemyPower}）を討伐！（残り戦力: ${remain}）`);
      }
    } else {
      setIsGameOver(true);
      setLog(`敗北… ${currentEnemy.name}（${enemyPower}）に戦力が足りなかった！`);
    }
  };

  const resetGame = () => {
    setValue(1);
    setStep(0);
    setStage(0);
    setGates(pickBattleGates(cfg.goodCount));
    setTimeLeftMs(cfg.timeLimitMs);
    setIsGameOver(false);
    setLog(`${(cfg.timeLimitMs / 1000).toFixed(2)}秒以内に選択！（${cfg.clearKills}体撃破でクリア）`);
  };

  const timeRatio = Math.max(0, Math.min(100, (timeLeftMs / cfg.timeLimitMs) * 100));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
        <strong style={{ color: '#1b2a4a', fontSize: '0.9em' }}>
          数字ゲートバトル（撃破: {stage}/{cfg.clearKills}）
        </strong>
        <span style={{ fontSize: '0.8em', color: '#706a5a' }}>自己ベスト: {best.toLocaleString()}</span>
      </div>

      {!isGameOver && !isBattleTurn && (
        <div style={{ marginBottom: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75em', color: '#b23a2e', fontWeight: 'bold' }}>
            <span>タイマー</span>
            <span>{(timeLeftMs / 1000).toFixed(2)} 秒</span>
          </div>
          <div style={{ width: '100%', height: '8px', background: '#eee', borderRadius: '4px', overflow: 'hidden', marginTop: '2px' }}>
            <div style={{ width: `${timeRatio}%`, height: '100%', background: timeRatio > 40 ? '#1b2a4a' : '#b23a2e' }} />
          </div>
        </div>
      )}

      <div style={{ textAlign: 'center', margin: '8px 0' }}>
        <div style={{ fontSize: '0.8em', color: '#706a5a' }}>
          次の敵: {currentEnemy.name}（必要戦力: {enemyPower.toLocaleString()}）
        </div>
        <div style={{ fontSize: '1.8em', fontWeight: 'bold', color: '#1b2a4a', margin: '4px 0' }}>
          自分の戦力: {value.toLocaleString()}
        </div>
        <div style={{ fontSize: '0.83em', color: isGameOver ? '#b23a2e' : '#2d6a2d', fontWeight: 'bold' }}>
          {log}
        </div>
      </div>

      {isGameOver ? (
        <div style={{ textAlign: 'center', marginTop: '10px' }}>
          <button
            type="button"
            onClick={resetGame}
            style={{ padding: '10px 24px', fontSize: '0.95em', fontWeight: 'bold', background: '#b23a2e', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
          >
            リトライ
          </button>
        </div>
      ) : isBattleTurn ? (
        <div style={{ textAlign: 'center', marginTop: '10px' }}>
          <button
            type="button"
            onClick={fightEnemy}
            style={{ width: '100%', padding: '12px', fontSize: '1.05em', fontWeight: 'bold', background: value >= enemyPower ? '#b23a2e' : '#555', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
          >
            ⚔️ {currentEnemy.name}（{enemyPower.toLocaleString()}）と戦う！
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginTop: '10px' }}>
          {gates.map((gate, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => chooseGate(gate)}
              style={{ padding: '14px 6px', fontSize: '1.1em', fontWeight: 'bold', background: '#f8fafc', color: '#1b2a4a', border: '2px solid #1b2a4a', borderRadius: '6px', cursor: 'pointer' }}
            >
              {gate.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

// ==========================================
// 2. 偽サイト・転売ヤー叩き
// ==========================================
type MoleTarget = 'reseller' | 'fake' | 'trusted' | null;

const WHACK_CONFIG: Record<
  DifficultyId,
  { spawnIntervalMs: number; clearScore: number; trapRate: number; penalty: number }
> = {
  normal: { spawnIntervalMs: 850, clearScore: 70, trapRate: 0.12, penalty: 10 },
  hard: { spawnIntervalMs: 650, clearScore: 120, trapRate: 0.22, penalty: 15 },
  veryhard: { spawnIntervalMs: 500, clearScore: 170, trapRate: 0.3, penalty: 25 },
  ex: { spawnIntervalMs: 360, clearScore: 230, trapRate: 0.42, penalty: 40 }
};

function ResellerWhackGame({ difficulty, onUnlockNext }: GameProps) {
  const cfg = WHACK_CONFIG[difficulty];
  const [cells, setCells] = useState<MoleTarget[]>(Array(9).fill(null));
  const [score, setScore] = useState<number>(0);
  const [bestScore, setBestScore] = useState<number>(() => getLocalBest('whack', difficulty) ?? 0);
  const [timeLeft, setTimeLeft] = useState<number>(10);
  const [isFinished, setIsFinished] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>(`10秒で${cfg.clearScore}点以上でクリア！`);
  const scoreRef = useRef<number>(0);

  useEffect(() => {
    setScore(0);
    scoreRef.current = 0;
    setBestScore(getLocalBest('whack', difficulty) ?? 0);
    setTimeLeft(10);
    setIsFinished(false);
    setCells(Array(9).fill(null));
    setStatusMsg(`10秒で${cfg.clearScore}点以上でクリア！`);
  }, [difficulty, cfg.clearScore]);

  useEffect(() => {
    scoreRef.current = score;
  }, [score]);

  useEffect(() => {
    if (isFinished) return;

    const countdown = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(countdown);
          setIsFinished(true);
          setCells(Array(9).fill(null));
          const finalScore = scoreRef.current;
          setBestScore((b) => Math.max(b, finalScore));
          void recordMiniGameScore('whack', difficulty, finalScore);

          if (finalScore >= cfg.clearScore) {
            const idx = DIFFICULTY_ORDER.indexOf(difficulty);
            if (idx >= 0 && idx < DIFFICULTY_ORDER.length - 1) {
              const nextDiff = DIFFICULTY_ORDER[idx + 1];
              onUnlockNext(nextDiff);
              setStatusMsg(`🎉 クリア達成！ ${nextDiff.toUpperCase()} 解放！`);
            } else {
              setStatusMsg('👑 EX完全制覇！！人間を超えた反射神経！');
            }
          } else {
            setStatusMsg(`クリアまであと ${cfg.clearScore - finalScore} 点！`);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    const spawner = window.setInterval(() => {
      const nextCells: MoleTarget[] = Array(9).fill(null);
      const count = difficulty === 'ex' ? 3 : Math.random() < 0.5 ? 2 : 3;
      const indices = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort(() => Math.random() - 0.5).slice(0, count);
      indices.forEach((idx) => {
        const r = Math.random();
        if (r < cfg.trapRate) {
          nextCells[idx] = 'trusted';
        } else if (r < cfg.trapRate + (1 - cfg.trapRate) * 0.55) {
          nextCells[idx] = 'reseller';
        } else {
          nextCells[idx] = 'fake';
        }
      });
      setCells(nextCells);
    }, cfg.spawnIntervalMs);

    return () => {
      window.clearInterval(countdown);
      window.clearInterval(spawner);
    };
  }, [isFinished, difficulty, cfg.spawnIntervalMs, cfg.trapRate, cfg.clearScore, onUnlockNext]);

  const hitCell = (idx: number) => {
    if (isFinished) return;
    const target = cells[idx];
    if (!target) return;

    const updated = [...cells];
    updated[idx] = null;
    setCells(updated);

    if (target === 'reseller') {
      setScore((s) => s + 10);
      setStatusMsg('転売ヤー撃退！ +10点');
    } else if (target === 'fake') {
      setScore((s) => s + 15);
      setStatusMsg('偽サイト通報成功！ +15点');
    } else {
      setScore((s) => Math.max(0, s - cfg.penalty));
      setStatusMsg(`誤爆！優良店を叩いてしまった… -${cfg.penalty}点`);
    }
  };

  const restart = () => {
    setScore(0);
    scoreRef.current = 0;
    setTimeLeft(10);
    setIsFinished(false);
    setCells(Array(9).fill(null));
    setStatusMsg(`10秒で${cfg.clearScore}点以上でクリア！`);
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
        <strong style={{ color: '#1b2a4a', fontSize: '0.9em' }}>偽サイト・転売ヤー叩き</strong>
        <span style={{ fontSize: '0.8em', fontWeight: 'bold', color: '#b23a2e' }}>
          残り {timeLeft}秒 / {score}点（自己ベスト: {bestScore}点）
        </span>
      </div>
      <div style={{ textAlign: 'center', fontSize: '0.8em', color: '#706a5a', marginBottom: '8px' }}>{statusMsg}</div>

      {isFinished ? (
        <div style={{ textAlign: 'center', padding: '14px 0' }}>
          <div style={{ fontSize: '1.25em', fontWeight: 'bold', color: '#1b2a4a', marginBottom: '10px' }}>
            最終スコア: {score} 点（目標: {cfg.clearScore}点）
          </div>
          <button
            type="button"
            onClick={restart}
            style={{ padding: '8px 20px', background: '#1b2a4a', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}
          >
            もう一度叩く
          </button>
        </div>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
          {cells.map((cell, idx) => {
            const label =
              cell === 'reseller' ? '🤖 転売ヤー' : cell === 'fake' ? '⚠️ 偽サイト' : cell === 'trusted' ? '🛡️ 優良店' : '・';
            const bg =
              cell === 'reseller' ? '#fbe4e2' : cell === 'fake' ? '#fff3cd' : cell === 'trusted' ? '#e3f0e3' : '#f4f4f4';
            const color =
              cell === 'reseller' ? '#b23a2e' : cell === 'fake' ? '#8a6d1d' : cell === 'trusted' ? '#2d6a2d' : '#bbb';
            return (
              <button
                key={idx}
                type="button"
                onClick={() => hitCell(idx)}
                style={{
                  height: '52px',
                  fontSize: '0.9em',
                  fontWeight: 'bold',
                  background: bg,
                  color,
                  border: '1px solid #ccc',
                  borderRadius: '6px',
                  cursor: cell ? 'pointer' : 'default'
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ==========================================
// 3. 限界タイミング目押し（ジャスト 1.00 秒）
// ==========================================
const JUST_CONFIG: Record<DifficultyId, { hideAfterMs: number; clearToleranceMs: number }> = {
  normal: { hideAfterMs: 750, clearToleranceMs: 90 },
  hard: { hideAfterMs: 600, clearToleranceMs: 50 },
  veryhard: { hideAfterMs: 450, clearToleranceMs: 25 },
  ex: { hideAfterMs: 280, clearToleranceMs: 8 }
};

function JustStopGame({ difficulty, onUnlockNext }: GameProps) {
  const cfg = JUST_CONFIG[difficulty];
  const [running, setRunning] = useState<boolean>(true);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [bestDiff, setBestDiff] = useState<number | null>(() => getLocalBest('just', difficulty) ?? null);
  const [clearNotice, setClearNotice] = useState<string>('');
  const startRef = useRef<number>(Date.now());

  useEffect(() => {
    setElapsedMs(0);
    setBestDiff(getLocalBest('just', difficulty) ?? null);
    setClearNotice('');
    setRunning(true);
    startRef.current = Date.now();
  }, [difficulty]);

  useEffect(() => {
    if (!running) return;
    startRef.current = Date.now();
    const timer = window.setInterval(() => {
      setElapsedMs(Date.now() - startRef.current);
    }, 10);
    return () => window.clearInterval(timer);
  }, [running]);

  const handleStopOrRetry = () => {
    if (running) {
      const finalMs = Date.now() - startRef.current;
      setElapsedMs(finalMs);
      setRunning(false);
      const diff = Math.abs(finalMs - 1000);
      if (bestDiff === null || diff < bestDiff) {
        setBestDiff(diff);
      }
      void recordMiniGameScore('just', difficulty, diff);

      if (diff <= cfg.clearToleranceMs) {
        const idx = DIFFICULTY_ORDER.indexOf(difficulty);
        if (idx >= 0 && idx < DIFFICULTY_ORDER.length - 1) {
          const nextDiff = DIFFICULTY_ORDER[idx + 1];
          onUnlockNext(nextDiff);
          setClearNotice(`🎉 クリア達成！ ${nextDiff.toUpperCase()} 解放！`);
        } else {
          setClearNotice('👑 EX完全制覇！！人間原子時計の称号を獲得！');
        }
      } else {
        setClearNotice(`クリア条件: 誤差 ±${(cfg.clearToleranceMs / 1000).toFixed(3)}秒以内`);
      }
    } else {
      setElapsedMs(0);
      setClearNotice('');
      setRunning(true);
    }
  };

  const currentSec = (elapsedMs / 1000).toFixed(3);
  const diffMs = Math.abs(elapsedMs - 1000);

  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <strong style={{ color: '#1b2a4a', fontSize: '0.9em' }}>ジャスト目押し（目標: 1.000 秒）</strong>
        <span style={{ fontSize: '0.8em', color: '#706a5a' }}>
          自己ベスト: {bestDiff !== null ? `±${(bestDiff / 1000).toFixed(3)}秒` : '-'}
        </span>
      </div>

      <div style={{ fontSize: '2.3em', fontWeight: 'bold', color: running ? '#1b2a4a' : diffMs <= cfg.clearToleranceMs ? '#2d6a2d' : '#b23a2e', margin: '8px 0' }}>
        {running && elapsedMs > cfg.hideAfterMs ? '?.??? 秒' : `${currentSec} 秒`}
      </div>
      <div style={{ fontSize: '0.8em', color: '#706a5a', marginBottom: '10px' }}>
        {running
          ? `${(cfg.hideAfterMs / 1000).toFixed(2)}秒後に表示消失！誤差 ±${(cfg.clearToleranceMs / 1000).toFixed(3)}秒以内でクリア`
          : `結果誤差: ±${(diffMs / 1000).toFixed(3)}秒 / ${clearNotice}`}
      </div>

      <button
        type="button"
        onClick={handleStopOrRetry}
        style={{
          width: '100%',
          padding: '12px',
          fontSize: '1.05em',
          fontWeight: 'bold',
          background: running ? '#b23a2e' : '#1b2a4a',
          color: '#fff',
          border: 'none',
          borderRadius: '6px',
          cursor: 'pointer'
        }}
      >
        {running ? 'ストップ！' : 'もう一回チャレンジ'}
      </button>
    </div>
  );
}

// ==========================================
// 4. 高速仕分けコンボ（国内 vs 海外）
// ==========================================
const SORT_ITEMS = [
  { name: 'ヤフオク!', type: 'domestic' as const },
  { name: 'メルカリ', type: 'domestic' as const },
  { name: '楽天市場', type: 'domestic' as const },
  { name: 'eBay', type: 'overseas' as const },
  { name: 'Etsy', type: 'overseas' as const },
  { name: 'AliExpress', type: 'overseas' as const }
];

const SORT_CONFIG: Record<DifficultyId, { timeLimitMs: number; clearCombo: number }> = {
  normal: { timeLimitMs: 1600, clearCombo: 6 },
  hard: { timeLimitMs: 1150, clearCombo: 10 },
  veryhard: { timeLimitMs: 850, clearCombo: 15 },
  ex: { timeLimitMs: 620, clearCombo: 22 }
};

function FastSortingGame({ difficulty, onUnlockNext }: GameProps) {
  const cfg = SORT_CONFIG[difficulty];
  const [current, setCurrent] = useState(() => SORT_ITEMS[Math.floor(Math.random() * SORT_ITEMS.length)]);
  const [combo, setCombo] = useState<number>(0);
  const [maxCombo, setMaxCombo] = useState<number>(() => getLocalBest('sort', difficulty) ?? 0);
  const [timeLeftMs, setTimeLeftMs] = useState<number>(cfg.timeLimitMs);
  const [isGameOver, setIsGameOver] = useState<boolean>(false);
  const [msg, setMsg] = useState<string>(`${(cfg.timeLimitMs / 1000).toFixed(2)}秒以内に仕分け！（${cfg.clearCombo}コンボでクリア）`);

  useEffect(() => {
    setCombo(0);
    setMaxCombo(getLocalBest('sort', difficulty) ?? 0);
    setTimeLeftMs(cfg.timeLimitMs);
    setIsGameOver(false);
    setCurrent(SORT_ITEMS[Math.floor(Math.random() * SORT_ITEMS.length)]);
    setMsg(`${(cfg.timeLimitMs / 1000).toFixed(2)}秒以内に仕分け！（${cfg.clearCombo}コンボでクリア）`);
  }, [difficulty, cfg.timeLimitMs, cfg.clearCombo]);

  useEffect(() => {
    if (isGameOver) return;
    setTimeLeftMs(cfg.timeLimitMs);
    const start = Date.now();
    const timer = window.setInterval(() => {
      const remain = Math.max(0, cfg.timeLimitMs - (Date.now() - start));
      setTimeLeftMs(remain);
      if (remain <= 0) {
        window.clearInterval(timer);
        setIsGameOver(true);
        setMsg('時間切れ！仕分けスピードが追いつかなかった…');
      }
    }, 16);
    return () => window.clearInterval(timer);
  }, [combo, isGameOver, cfg.timeLimitMs]);

  const answer = (choice: 'domestic' | 'overseas') => {
    if (isGameOver) return;
    if (choice === current.type) {
      const nextCombo = combo + 1;
      setCombo(nextCombo);
      if (nextCombo > maxCombo) {
        setMaxCombo(nextCombo);
        void recordMiniGameScore('sort', difficulty, nextCombo);
      }
      setCurrent(SORT_ITEMS[Math.floor(Math.random() * SORT_ITEMS.length)]);

      if (nextCombo === cfg.clearCombo) {
        const idx = DIFFICULTY_ORDER.indexOf(difficulty);
        if (idx >= 0 && idx < DIFFICULTY_ORDER.length - 1) {
          const nextDiff = DIFFICULTY_ORDER[idx + 1];
          onUnlockNext(nextDiff);
          setMsg(`🎉 クリア達成！ ${nextDiff.toUpperCase()} 解放！（${nextCombo}コンボ継続中）`);
        } else {
          setMsg(`👑 EX完全制覇！！神速ソーター！（${nextCombo}コンボ継続中）`);
        }
      } else {
        setMsg(`正解！ ${nextCombo} / ${cfg.clearCombo} コンボ！`);
      }
    } else {
      setIsGameOver(true);
      setMsg(`ミス！ ${current.name} は「${current.type === 'domestic' ? '国内' : '海外'}」サイトです`);
    }
  };

  const reset = () => {
    setCombo(0);
    setIsGameOver(false);
    setCurrent(SORT_ITEMS[Math.floor(Math.random() * SORT_ITEMS.length)]);
    setMsg(`${(cfg.timeLimitMs / 1000).toFixed(2)}秒以内に仕分け！（${cfg.clearCombo}コンボでクリア）`);
  };

  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
        <strong style={{ color: '#1b2a4a', fontSize: '0.9em' }}>
          高速サイト仕分け（{combo}/{cfg.clearCombo}コンボ）
        </strong>
        <span style={{ fontSize: '0.8em', color: '#706a5a' }}>自己ベスト: {maxCombo}</span>
      </div>

      {!isGameOver && (
        <div style={{ width: '100%', height: '6px', background: '#eee', borderRadius: '4px', overflow: 'hidden', marginBottom: '8px' }}>
          <div style={{ width: `${(timeLeftMs / cfg.timeLimitMs) * 100}%`, height: '100%', background: '#b23a2e' }} />
        </div>
      )}

      <div style={{ fontSize: '1.6em', fontWeight: 'bold', color: '#1b2a4a', margin: '10px 0' }}>
        {current.name}
      </div>
      <div style={{ fontSize: '0.8em', color: isGameOver ? '#b23a2e' : '#2d6a2d', fontWeight: 'bold', marginBottom: '10px' }}>
        {msg}
      </div>

      {isGameOver ? (
        <button
          type="button"
          onClick={reset}
          style={{ padding: '10px 24px', background: '#b23a2e', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}
        >
          リトライ
        </button>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
          <button
            type="button"
            onClick={() => answer('domestic')}
            style={{ padding: '12px', fontSize: '1.05em', fontWeight: 'bold', background: '#f8fafc', color: '#1b2a4a', border: '2px solid #1b2a4a', borderRadius: '6px', cursor: 'pointer' }}
          >
            🇯🇵 国内サイト
          </button>
          <button
            type="button"
            onClick={() => answer('overseas')}
            style={{ padding: '12px', fontSize: '1.05em', fontWeight: 'bold', background: '#f8fafc', color: '#b23a2e', border: '2px solid #b23a2e', borderRadius: '6px', cursor: 'pointer' }}
          >
            🌎 海外サイト
          </button>
        </div>
      )}
    </div>
  );
}

// ==========================================
// 5. 瞬間暗算フラッシュ
// ==========================================
const FLASH_CONFIG: Record<DifficultyId, { flashMs: number; count: number; clearStreak: number }> = {
  normal: { flashMs: 1200, count: 3, clearStreak: 3 },
  hard: { flashMs: 850, count: 3, clearStreak: 4 },
  veryhard: { flashMs: 550, count: 3, clearStreak: 5 },
  ex: { flashMs: 350, count: 4, clearStreak: 5 }
};

function FlashMentalMathGame({ difficulty, onUnlockNext }: GameProps) {
  const cfg = FLASH_CONFIG[difficulty];
  const [nums, setNums] = useState<number[]>([]);
  const [options, setOptions] = useState<number[]>([]);
  const [phase, setPhase] = useState<'flash' | 'answer' | 'result'>('flash');
  const [streak, setStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(() => getLocalBest('flash', difficulty) ?? 0);
  const [feedback, setFeedback] = useState<string>('');

  const startRound = (targetCfg = cfg) => {
    const generated = Array.from({ length: targetCfg.count }, () => Math.floor(Math.random() * 25) + 5);
    const sum = generated.reduce((a, b) => a + b, 0);
    const wrongSet = new Set<number>();
    while (wrongSet.size < 3) {
      const offset = (Math.floor(Math.random() * 7) - 3) * (Math.random() < 0.5 ? 1 : 2);
      if (offset !== 0 && sum + offset > 0) {
        wrongSet.add(sum + offset);
      }
    }
    setNums(generated);
    setOptions([sum, ...Array.from(wrongSet)].sort(() => Math.random() - 0.5));
    setPhase('flash');
    setFeedback('');
  };

  useEffect(() => {
    setStreak(0);
    setBestStreak(getLocalBest('flash', difficulty) ?? 0);
    startRound(cfg);
  }, [difficulty]);

  useEffect(() => {
    if (phase !== 'flash') return;
    const timer = window.setTimeout(() => {
      setPhase('answer');
    }, cfg.flashMs);
    return () => window.clearTimeout(timer);
  }, [phase, nums, cfg.flashMs]);

  const correctSum = nums.reduce((acc, v) => acc + v, 0);

  const chooseAnswer = (val: number) => {
    if (phase !== 'answer') return;
    setPhase('result');
    if (val === correctSum) {
      const nextStreak = streak + 1;
      setStreak(nextStreak);
      if (nextStreak > bestStreak) {
        setBestStreak(nextStreak);
        void recordMiniGameScore('flash', difficulty, nextStreak);
      }

      if (nextStreak === cfg.clearStreak) {
        const idx = DIFFICULTY_ORDER.indexOf(difficulty);
        if (idx >= 0 && idx < DIFFICULTY_ORDER.length - 1) {
          const nextDiff = DIFFICULTY_ORDER[idx + 1];
          onUnlockNext(nextDiff);
          setFeedback(`🎉 クリア達成！ ${nextDiff.toUpperCase()} 解放！（${nums.join(' + ')} = ${correctSum}）`);
        } else {
          setFeedback(`👑 EX完全制覇！！瞬間記憶の天才！（${nums.join(' + ')} = ${correctSum}）`);
        }
      } else {
        setFeedback(`正解！ ${nums.join(' + ')} = ${correctSum}（${nextStreak}/${cfg.clearStreak}連続）`);
      }
    } else {
      setStreak(0);
      setFeedback(`不正解… 正解は ${nums.join(' + ')} = ${correctSum} でした`);
    }
  };

  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <strong style={{ color: '#1b2a4a', fontSize: '0.9em' }}>
          瞬間暗算フラッシュ（{(cfg.flashMs / 1000).toFixed(2)}秒記憶 / {cfg.clearStreak}連続でクリア）
        </strong>
        <span style={{ fontSize: '0.8em', color: '#706a5a' }}>
          連続: {streak}（自己ベスト: {bestStreak}）
        </span>
      </div>

      {phase === 'flash' ? (
        <div style={{ fontSize: '1.75em', fontWeight: 'bold', color: '#b23a2e', padding: '16px 0' }}>
          {nums.join('  +  ')}
        </div>
      ) : phase === 'answer' ? (
        <div>
          <div style={{ fontSize: '0.85em', color: '#706a5a', marginBottom: '10px' }}>
            さっきの{cfg.count}つの数字の合計は？
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px' }}>
            {options.map((opt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => chooseAnswer(opt)}
                style={{ padding: '12px 6px', fontSize: '1.1em', fontWeight: 'bold', background: '#f8fafc', color: '#1b2a4a', border: '2px solid #1b2a4a', borderRadius: '6px', cursor: 'pointer' }}
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div>
          <div style={{ fontSize: '0.9em', fontWeight: 'bold', color: feedback.includes('正解！') || feedback.includes('クリア') || feedback.includes('制覇') ? '#2d6a2d' : '#b23a2e', margin: '10px 0' }}>
            {feedback}
          </div>
          <button
            type="button"
            onClick={() => startRound(cfg)}
            style={{ padding: '8px 20px', background: '#1b2a4a', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer', fontWeight: 'bold' }}
          >
            次の問題へ
          </button>
        </div>
      )}
    </div>
  );
}

// ==========================================
// マリオパーティ風 ルール説明データ
// ==========================================
interface GameRuleInfo {
  title: string;
  rule: string;
  control: string;
  getClearCondition: (difficulty: DifficultyId) => string;
}

const GAME_RULES: Record<MiniGameId, GameRuleInfo> = {
  battle: {
    title: '数字ゲートバトル',
    rule: 'ゲートで戦力を伸ばし、3ターンごとの敵を撃破しよう！',
    control: '4つのゲートボタン（またはバトルボタン）をクリック',
    getClearCondition: (d) => `${BATTLE_CONFIG[d].clearKills}体撃破（制限${(BATTLE_CONFIG[d].timeLimitMs / 1000).toFixed(2)}秒）`
  },
  whack: {
    title: '偽サイト・転売ヤー叩き',
    rule: '転売ヤー（+10点）・偽サイト（+15点）を叩こう！優良店は減点！',
    control: '3×3マスに出たアイコンをクリック',
    getClearCondition: (d) => `10秒間で ${WHACK_CONFIG[d].clearScore}点以上`
  },
  just: {
    title: '1.00秒目押し',
    rule: '途中で消えるタイマーを心の中で数えて、1.000秒ぴったりを狙おう！',
    control: '「ストップ！」ボタンを1回クリック',
    getClearCondition: (d) => `1.000秒との誤差 ±${(JUST_CONFIG[d].clearToleranceMs / 1000).toFixed(3)}秒以内`
  },
  sort: {
    title: '高速仕分け',
    rule: '表示された通販サイトが「国内」か「海外」かを素早く仕分けよう！',
    control: '「🇯🇵 国内サイト」または「🌎 海外サイト」をクリック',
    getClearCondition: (d) => `${SORT_CONFIG[d].clearCombo}コンボ達成`
  },
  flash: {
    title: '瞬間暗算',
    rule: '一瞬だけ表示される数字を覚えて、合計値を4択から選ぼう！',
    control: '数字が消えたあと、合計のボタンをクリック',
    getClearCondition: (d) => `${FLASH_CONFIG[d].clearStreak}問連続正解（表示${(FLASH_CONFIG[d].flashMs / 1000).toFixed(2)}秒）`
  }
};

// ==========================================
// ミニゲーム切り替え＆難易度選択ハブ
// ==========================================
const GAME_TABS: { id: MiniGameId; label: string }[] = [
  { id: 'battle', label: '数字バトル' },
  { id: 'whack', label: '転売ヤー叩き' },
  { id: 'just', label: '1.00秒目押し' },
  { id: 'sort', label: '高速仕分け' },
  { id: 'flash', label: '瞬間暗算' }
];

function WaitingMiniGameHub() {
  const [selectedGame, setSelectedGame] = useState<MiniGameId>('battle');
  const [difficulty, setDifficulty] = useState<DifficultyId>('normal');
  const [unlocked, setUnlocked] = useState<DifficultyId[]>(() => readUnlockedDifficulties('battle'));
  const [secretBanner, setSecretBanner] = useState<string>('');
  const [isRuleScreen, setIsRuleScreen] = useState<boolean>(true);
  const [startCount, setStartCount] = useState<number>(0);

  useEffect(() => {
    const u = readUnlockedDifficulties(selectedGame);
    setUnlocked(u);
    if (!u.includes(difficulty)) {
      setDifficulty('normal');
    }
    setIsRuleScreen(true);
  }, [selectedGame]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.shiftKey && (e.key === 'Z' || e.key === 'z')) {
        let latestUnlocks: DifficultyId[] = ['normal'];
        (['battle', 'whack', 'just', 'sort', 'flash'] as MiniGameId[]).forEach((gId) => {
          const updated = unlockDifficulty(gId, 'ex');
          if (gId === selectedGame) {
            latestUnlocks = updated;
          }
        });
        setUnlocked(latestUnlocks);
        setDifficulty('ex');
        setIsRuleScreen(true);
        setSecretBanner('⚡ 隠しコマンド発動！全ゲームの EX（人類限界モード）が解放されました！');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedGame]);

  const handleUnlockNext = (nextDiff: DifficultyId) => {
    const updated = unlockDifficulty(selectedGame, nextDiff);
    setUnlocked(updated);
  };

  const handleStartGame = () => {
    setStartCount((c) => c + 1);
    setIsRuleScreen(false);
  };

  const ruleInfo = GAME_RULES[selectedGame];

  return (
    <div
      style={{
        marginTop: '14px',
        padding: '14px',
        background: '#ffffff',
        color: '#1b1b1b',
        border: '1px solid #1b2a4a',
        borderRadius: '8px'
      }}
    >
      {secretBanner && (
        <div
          style={{
            background: '#f3e5f5',
            color: '#6a1b9a',
            border: '1px solid #8e24aa',
            padding: '6px 10px',
            borderRadius: '4px',
            fontSize: '0.8em',
            fontWeight: 'bold',
            marginBottom: '10px',
            textAlign: 'center'
          }}
        >
          {secretBanner}
        </div>
      )}

      {/* ゲーム選択タブ */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', borderBottom: '1px solid #ddd', paddingBottom: '8px', marginBottom: '8px' }}>
        {GAME_TABS.map((tab) => {
          const active = selectedGame === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSelectedGame(tab.id)}
              style={{
                padding: '5px 10px',
                fontSize: '0.8em',
                fontWeight: active ? 'bold' : 'normal',
                background: active ? '#1b2a4a' : '#f4f4f4',
                color: active ? '#ffffff' : '#1b1b1b',
                border: '1px solid #1b2a4a',
                borderRadius: '4px',
                cursor: 'pointer'
              }}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 難易度選択バー＋ルール確認ボタン */}
      <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '6px' }}>
          <span style={{ fontSize: '0.75em', color: '#706a5a', fontWeight: 'bold' }}>難易度:</span>
          {DIFFICULTY_META.map((d) => {
            const isUnlocked = unlocked.includes(d.id);
            const isSelected = difficulty === d.id;
            return (
              <button
                key={d.id}
                type="button"
                disabled={!isUnlocked}
                onClick={() => {
                  if (isUnlocked) {
                    setDifficulty(d.id);
                    setIsRuleScreen(true);
                  }
                }}
                title={isUnlocked ? d.label : '前の難易度をクリアすると解放されます'}
                style={{
                  padding: '4px 10px',
                  fontSize: '0.75em',
                  fontWeight: 'bold',
                  background: !isUnlocked ? '#eeeeee' : isSelected ? d.color : '#ffffff',
                  color: !isUnlocked ? '#999999' : isSelected ? '#ffffff' : d.color,
                  border: `1px solid ${!isUnlocked ? '#cccccc' : d.color}`,
                  borderRadius: '4px',
                  cursor: isUnlocked ? 'pointer' : 'not-allowed'
                }}
              >
                {isUnlocked ? d.label : `🔒 ${d.label}`}
              </button>
            );
          })}
        </div>

        {!isRuleScreen && (
          <button
            type="button"
            onClick={() => setIsRuleScreen(true)}
            style={{
              padding: '4px 10px',
              fontSize: '0.75em',
              fontWeight: 'bold',
              background: '#fff8e1',
              color: '#8a6d1d',
              border: '1px solid #d4b45c',
              borderRadius: '4px',
              cursor: 'pointer'
            }}
          >
            📖 ルール確認
          </button>
        )}
      </div>

      {/* マリオパーティ風 ルール説明画面 */}
      {isRuleScreen ? (
        <div
          style={{
            background: '#fdfaf2',
            border: '2px solid #1b2a4a',
            borderRadius: '8px',
            padding: '14px',
            textAlign: 'center'
          }}
        >
          <div style={{ fontSize: '0.75em', fontWeight: 'bold', color: '#b23a2e', marginBottom: '4px' }}>
            MINIGAME GUIDE
          </div>
          <div style={{ fontSize: '1.15em', fontWeight: 'bold', color: '#1b2a4a', marginBottom: '10px' }}>
            {ruleInfo.title}
          </div>

          <div
            style={{
              textAlign: 'left',
              background: '#ffffff',
              border: '1px solid #ddd',
              borderRadius: '6px',
              padding: '10px 12px',
              fontSize: '0.84em',
              lineHeight: 1.6,
              marginBottom: '12px'
            }}
          >
            <div>
              <strong style={{ color: '#1b2a4a' }}>🎯 ルール：</strong>
              {ruleInfo.rule}
            </div>
            <div>
              <strong style={{ color: '#1b2a4a' }}>👆 操作：</strong>
              {ruleInfo.control}
            </div>
            <div>
              <strong style={{ color: '#2d6a2d' }}>🏆 クリア条件：</strong>
              {ruleInfo.getClearCondition(difficulty)}
            </div>
          </div>

          <button
            type="button"
            onClick={handleStartGame}
            style={{
              padding: '10px 28px',
              fontSize: '1em',
              fontWeight: 'bold',
              background: '#b23a2e',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              cursor: 'pointer'
            }}
          >
            ▶ スタート！
          </button>
        </div>
      ) : (
        <div key={`${selectedGame}-${difficulty}-${startCount}`}>
          {selectedGame === 'battle' && <NumberGateBattleGame difficulty={difficulty} onUnlockNext={handleUnlockNext} />}
          {selectedGame === 'whack' && <ResellerWhackGame difficulty={difficulty} onUnlockNext={handleUnlockNext} />}
          {selectedGame === 'just' && <JustStopGame difficulty={difficulty} onUnlockNext={handleUnlockNext} />}
          {selectedGame === 'sort' && <FastSortingGame difficulty={difficulty} onUnlockNext={handleUnlockNext} />}
          {selectedGame === 'flash' && <FlashMentalMathGame difficulty={difficulty} onUnlockNext={handleUnlockNext} />}
        </div>
      )}
    </div>
  );
}

// ==========================================
// メイン Dashboard コンポーネント
// ==========================================
const siteNames: Record<string, string> = {
  yahooAuction: "ヤフオク!",
  ebaySold: "eBay(過去の落札)",
  mercari: "メルカリ",
  amazon: "Amazon",
  rakuten: "楽天市場",
  etsy: "Etsy",
  aliexpress: "AliExpress"
};

const OVERSEAS_SITE_KEYS = ['ebaySold', 'etsy', 'aliexpress'];

const trustLabels: Record<string, string> = {
  trusted: "信頼できるサイト",
  unknown: "情報の少ないサイト",
  risky: "⚠️信頼性の低いサイトの可能性があります"
};

const intentLabels: Record<string, string> = {
  current: "「今すぐ買いたい」の意図と判定し、現行販売タブを表示しています",
  auction: "「相場を知りたい」の意図と判定し、過去の相場タブを表示しています",
  unknown: "意図が明確でないため、現行販売タブを表示しています(過去の相場も確認できます)"
};

export default function Dashboard() {
  const navigate = useNavigate();

  const [viewMode, setViewMode] = useState<'search' | 'game'>('search');
  const [searchDoneNotice, setSearchDoneNotice] = useState<boolean>(false);
  const [marketDoneNotice, setMarketDoneNotice] = useState<boolean>(false);

  const [keyword, setKeyword] = useState<string>('');
  const [exchangeRate, setExchangeRate] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const [smartItems, setSmartItems] = useState<SmartItem[]>([]);
  const [smartError, setSmartError] = useState<boolean>(false);
  const [auctionUrls, setAuctionUrls] = useState<Record<string, string>>({});
  const [intent, setIntent] = useState<string>('unknown');

  const [regionFilter, setRegionFilter] = useState<'all' | 'domestic' | 'overseas'>('all');
  const [activeTab, setActiveTab] = useState<'panelCurrent' | 'panelAuction'>('panelCurrent');

  const [marketResult, setMarketResult] = useState<MarketPriceResult | null>(null);
  const [marketLoading, setMarketLoading] = useState<boolean>(false);

  const [favoritedUrls, setFavoritedUrls] = useState<Set<string>>(new Set());
  const [hasSearched, setHasSearched] = useState<boolean>(false);

  useEffect(() => {
    async function fetchRate() {
      try {
        const res = await fetch(`${API_BASE_URL}/api/exchange-rate`);
        const data = await res.json();
        if (data && data.usdToJpy) {
          setExchangeRate(data.usdToJpy.toFixed(2));
        }
      } catch (err) {
        console.error("為替レートの取得に失敗しました", err);
      }
    }
    fetchRate();
  }, []);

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

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyword.trim()) return;

    setLoading(true);
    setHasSearched(true);
    setSearchDoneNotice(false);
    setSmartItems([]);
    setSmartError(false);
    setAuctionUrls({});
    setMarketResult(null);

    let detectedIntent = 'unknown';
    let items: SmartItem[] = [];
    let auctions: Record<string, string> = {};

    try {
      const smartRes = await fetch(`${API_BASE_URL}/api/smart-search`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: keyword, scope: 'global' }),
        credentials: 'include'
      });
      const smartData = await smartRes.json();
      if (smartRes.ok && Array.isArray(smartData.results)) {
        detectedIntent = smartData.intent || 'unknown';
        items = smartData.results;
      } else {
        setSmartError(true);
      }
    } catch (err) {
      setSmartError(true);
    }

    try {
      const res = await fetch(`${API_BASE_URL}/api/search?keyword=${encodeURIComponent(keyword)}&scope=global`, {
        credentials: 'include'
      });
      auctions = await res.json();
    } catch (err) {
      auctions = {};
    }

    setIntent(detectedIntent);
    setSmartItems(items);
    setAuctionUrls(auctions);
    setLoading(false);
    setActiveTab(detectedIntent === 'auction' ? 'panelAuction' : 'panelCurrent');

    if (viewMode === 'game') {
      setSearchDoneNotice(true);
    }
  };

  const handleMarketCheck = async () => {
    if (!keyword.trim()) return;
    setMarketLoading(true);
    setMarketDoneNotice(false);
    setMarketResult(null);

    try {
      const res = await fetch(`${API_BASE_URL}/api/market-price`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: keyword }),
        credentials: 'include'
      });
      const data = await res.json();
      setMarketResult(data);
    } catch (err) {
      setMarketResult({ sufficient: false, error: '相場の取得に失敗しました。' });
    }
    setMarketLoading(false);

    if (viewMode === 'game') {
      setMarketDoneNotice(true);
    }
  };

  const handleFavorite = async (url: string, siteName: string) => {
    try {
      const res = await fetch(`${API_BASE_URL}/api/favorites`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword, url, siteName }),
        credentials: 'include'
      });
      const data = await res.json();
      if (res.ok || res.status === 409) {
        setFavoritedUrls(prev => new Set(prev).add(url));
        if (res.ok) {
          alert('お気に入りに登録されました！');
        }
      } else {
        alert(data.error || 'お気に入り登録に失敗しました');
      }
    } catch (err) {
      alert('通信エラーが発生しました');
    }
  };

  const matchesFilter = (isOverseas: boolean) => {
    if (regionFilter === 'all') return true;
    return regionFilter === 'overseas' ? isOverseas : !isOverseas;
  };

  const visibleSmartItems = smartItems.filter(item => matchesFilter(item.region === 'overseas'));
  const overseasShown = visibleSmartItems.some(item => item.region === 'overseas');
  const auctionKeys = Object.keys(auctionUrls).filter(key => matchesFilter(OVERSEAS_SITE_KEYS.includes(key)));

  return (
    <div style={{ maxWidth: '900px', margin: '30px auto', padding: '20px', fontFamily: "'Noto Sans JP', sans-serif" }}>
      <nav style={{ display: 'flex', justifyContent: 'flex-end', gap: '15px', marginBottom: '20px', borderBottom: '1px solid #ccc', paddingBottom: '10px' }}>
        <button
          type="button"
          onClick={() => {
            if (viewMode === 'game') {
              setSearchDoneNotice(false);
              setMarketDoneNotice(false);
              setViewMode('search');
            } else {
              setViewMode('game');
            }
          }}
          style={{
            background: viewMode === 'game' ? '#1b2a4a' : 'none',
            color: viewMode === 'game' ? '#fff' : '#0066cc',
            border: 'none',
            padding: viewMode === 'game' ? '4px 10px' : '0',
            borderRadius: '4px',
            cursor: 'pointer',
            fontWeight: viewMode === 'game' ? 'bold' : 'normal'
          }}
        >
          {viewMode === 'game' ? '検索結果・画面へ戻る' : 'ミニゲーム'}
        </button>
        <button onClick={() => navigate('/mypage')} style={{ background: 'none', border: 'none', color: '#0066cc', cursor: 'pointer' }}>マイページ</button>
        <button onClick={() => navigate('/help')} style={{ background: 'none', border: 'none', color: '#0066cc', cursor: 'pointer' }}>ヘルプ</button>
        <button onClick={handleLogout} style={{ background: '#f44336', color: 'white', border: 'none', padding: '5px 10px', borderRadius: '4px', cursor: 'pointer' }}>ログアウト</button>
      </nav>

      <h1>{viewMode === 'game' ? 'ミニゲーム（検索しながらプレイ可能）' : '商品を探す'}</h1>
      {exchangeRate && (
        <div style={{ fontSize: '0.85em', color: '#706a5a', marginBottom: '16px' }}>
          参考為替レート: 1ドル ≒ {exchangeRate}円 (送料・関税別)
        </div>
      )}

      {/* ゲーム中でも裏側で検索・相場調査を実行できるフォーム */}
      <form onSubmit={handleSearch} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '20px' }}>
        <input
          type="text"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="例: ナイキの限定スニーカーが欲しい"
          style={{ flex: '1', minWidth: '250px', padding: '10px', fontSize: '1em', border: '1px solid #ccc', borderRadius: '4px' }}
        />
        <button type="submit" disabled={loading} style={{ padding: '10px 20px', background: '#333', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
          {loading ? '検索中…' : '検索'}
        </button>
        <button type="button" onClick={handleMarketCheck} disabled={marketLoading} style={{ padding: '10px 20px', background: '#b23a2e', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
          {marketLoading ? '調査中…' : '相場'}
        </button>
        <button
          type="button"
          onClick={() => {
            setKeyword('');
            setHasSearched(false);
            setMarketResult(null);
            setSearchDoneNotice(false);
            setMarketDoneNotice(false);
          }}
          style={{ padding: '10px 20px', background: 'none', border: '1px solid #333', borderRadius: '4px', cursor: 'pointer' }}
        >
          リセット
        </button>
      </form>

      {viewMode === 'game' ? (
        <div>
          {(loading || marketLoading) && (
            <div style={{ fontSize: '0.85em', color: '#706a5a', marginBottom: '8px' }}>
              {loading ? '裏側で商品を検索中です…（ゲームはそのまま続けられます）' : '裏側で相場を調査中です…（ゲームはそのまま続けられます）'}
            </div>
          )}

          {!loading && searchDoneNotice && hasSearched && (
            <div style={{ background: '#e3f0e3', border: '1px solid #2d6a2d', padding: '10px 14px', borderRadius: '6px', marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
              <span style={{ color: '#2d6a2d', fontWeight: 'bold', fontSize: '0.9em' }}>
                検索が完了しました！
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchDoneNotice(false);
                  setMarketDoneNotice(false);
                  setViewMode('search');
                }}
                style={{ padding: '6px 14px', background: '#2d6a2d', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
              >
                検索結果を見る
              </button>
            </div>
          )}

          {!marketLoading && marketDoneNotice && marketResult && (
            <div style={{ background: '#e3f0e3', border: '1px solid #2d6a2d', padding: '10px 14px', borderRadius: '6px', marginBottom: '12px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}>
              <span style={{ color: '#2d6a2d', fontWeight: 'bold', fontSize: '0.9em' }}>
                相場調査が完了しました！
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchDoneNotice(false);
                  setMarketDoneNotice(false);
                  setViewMode('search');
                }}
                style={{ padding: '6px 14px', background: '#2d6a2d', color: '#fff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
              >
                相場結果を見る
              </button>
            </div>
          )}

          <WaitingMiniGameHub />
        </div>
      ) : (
        <>
          {marketLoading && (
            <div style={{ margin: '12px 0' }}>
              <div style={{ color: '#706a5a' }}>相場を調査中です、少々お待ちください…</div>
              <WaitingMiniGameHub />
            </div>
          )}

          {marketResult && (
            <div style={{ border: '2px solid #333', background: '#fff', padding: '18px', marginBottom: '20px', borderRadius: '4px' }}>
              {!marketResult.sufficient ? (
                <div style={{ color: '#b23a2e' }}>{marketResult.message || marketResult.error}</div>
              ) : (
                <div>
                  <div style={{ fontSize: '0.85em', color: '#706a5a', marginBottom: '4px' }}>
                    発売時期: {marketResult.releaseDate || '不明'} / 発売元: {marketResult.manufacturer || '不明'}
                  </div>
                  <div style={{ marginBottom: '8px' }}>{marketResult.description || ''}</div>
                  <div style={{ fontSize: '1.4em', color: '#b23a2e', fontWeight: 'bold', margin: '8px 0' }}>
                    {marketResult.priceRangeLow?.toLocaleString()}円 〜 {marketResult.priceRangeHigh?.toLocaleString()}円
                  </div>
                  <div style={{ fontSize: '0.85em', color: '#706a5a' }}>{marketResult.note || ''}</div>
                </div>
              )}
            </div>
          )}

          {loading && (
            <div style={{ margin: '12px 0' }}>
              <div style={{ color: '#706a5a' }}>検索中です、少々お待ちください…</div>
              <WaitingMiniGameHub />
            </div>
          )}

          {hasSearched && !loading && (
            <div>
              <p style={{ fontSize: '0.8em', color: '#706a5a', margin: '8px 0' }}>
                {intentLabels[intent] || intentLabels.unknown}
              </p>

              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', margin: '16px 0' }}>
                <span style={{ fontSize: '0.85em', color: '#706a5a' }}>表示するサイト:</span>
                <div style={{ display: 'inline-flex', border: '1px solid #333', borderRadius: '4px', overflow: 'hidden' }}>
                  {(['all', 'domestic', 'overseas'] as const).map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      onClick={() => setRegionFilter(scope)}
                      style={{
                        padding: '6px 18px',
                        background: regionFilter === scope ? '#333' : 'transparent',
                        color: regionFilter === scope ? '#fff' : '#333',
                        border: 'none',
                        cursor: 'pointer'
                      }}
                    >
                      {scope === 'all' ? '国内外' : scope === 'domestic' ? '国内' : '国外'}
                    </button>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', borderBottom: '2px solid #333', marginTop: '20px' }}>
                <button
                  onClick={() => setActiveTab('panelCurrent')}
                  style={{ padding: '10px 20px', background: 'none', border: 'none', borderBottom: activeTab === 'panelCurrent' ? '3px solid #b23a2e' : '3px solid transparent', fontWeight: activeTab === 'panelCurrent' ? 'bold' : 'normal', cursor: 'pointer' }}
                >
                  現行販売
                </button>
                <button
                  onClick={() => setActiveTab('panelAuction')}
                  style={{ padding: '10px 20px', background: 'none', border: 'none', borderBottom: activeTab === 'panelAuction' ? '3px solid #b23a2e' : '3px solid transparent', fontWeight: activeTab === 'panelAuction' ? 'bold' : 'normal', cursor: 'pointer' }}
                >
                  過去の相場
                </button>
              </div>

              {activeTab === 'panelCurrent' && (
                <div style={{ paddingTop: '16px' }}>
                  {overseasShown && (
                    <div style={{ fontSize: '0.8em', color: '#8a6d1d', background: '#f7f0dc', padding: '8px 12px', marginBottom: '12px' }}>
                      海外サイトは、アクセスすると日本版のサイトに自動で転送される場合があります。転送された場合は、ページ内の国・地域の設定から切り替えてください。
                    </div>
                  )}
                  {smartError ? (
                    <p style={{ color: '#706a5a' }}>検索に失敗しました。</p>
                  ) : visibleSmartItems.length === 0 ? (
                    <p style={{ color: '#706a5a' }}>該当するサイトはありません。</p>
                  ) : (
                    visibleSmartItems.map((item, idx) => {
                      const isRisky = item.trust === 'risky';
                      const isFav = favoritedUrls.has(item.url);
                      return (
                        <div key={idx} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px', border: '1px solid #ccc', borderRadius: '6px', marginBottom: '10px', borderLeft: isRisky ? '4px solid #b23a2e' : '1px solid #ccc' }}>
                          <div>
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => {
                                if (isRisky && !confirm('このサイトは信頼性が低い可能性があります。それでも開きますか？')) {
                                  e.preventDefault();
                                }
                              }}
                              style={{ color: '#0066cc', textDecoration: 'none', fontWeight: 'bold' }}
                            >
                              {item.title}
                            </a>
                            <div style={{ marginTop: '4px' }}>
                              <span style={{ fontSize: '0.75em', padding: '2px 8px', borderRadius: '3px', background: isRisky ? '#fbe4e2' : '#e3f0e3', color: isRisky ? '#b23a2e' : '#2d6a2d' }}>
                                {trustLabels[item.trust] || item.trust}
                              </span>
                              {item.region === 'overseas' && (
                                <span style={{ fontSize: '0.75em', padding: '2px 8px', borderRadius: '3px', marginLeft: '8px', background: '#e6ecf5', color: '#1a365d' }}>海外サイト</span>
                              )}
                            </div>
                            {item.trustReason && <div style={{ fontSize: '0.8em', color: '#706a5a', marginTop: '4px' }}>判定理由: {item.trustReason}</div>}
                            <div style={{ fontSize: '0.85em', color: '#706a5a', marginTop: '4px' }}>{item.snippet}</div>
                          </div>
                          <button
                            onClick={() => handleFavorite(item.url, item.title)}
                            disabled={isFav}
                            style={{ background: 'none', border: 'none', fontSize: '1.5em', cursor: 'pointer', color: isFav ? '#e91e63' : '#ccc' }}
                          >
                            {isFav ? '♥' : '♡'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {activeTab === 'panelAuction' && (
                <div style={{ paddingTop: '16px' }}>
                  {auctionKeys.length === 0 ? (
                    <p style={{ color: '#706a5a' }}>該当するサイトはありません。</p>
                  ) : (
                    auctionKeys.map((key) => {
                      const siteName = siteNames[key] || key;
                      const url = auctionUrls[key];
                      const isFav = favoritedUrls.has(url);
                      return (
                        <div key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px', border: '1px solid #ccc', borderRadius: '6px', marginBottom: '10px' }}>
                          <a href={url} target="_blank" rel="noopener noreferrer" style={{ color: '#0066cc', textDecoration: 'none', fontWeight: 'bold' }}>
                            {siteName} で見る
                          </a>
                          <button
                            onClick={() => handleFavorite(url, siteName)}
                            disabled={isFav}
                            style={{ background: 'none', border: 'none', fontSize: '1.5em', cursor: 'pointer', color: isFav ? '#e91e63' : '#ccc' }}
                          >
                            {isFav ? '♥' : '♡'}
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}