import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api';
import { safeHref } from '../utils/url';

// サーバーへ送る検索範囲。常に 'global'（国内外すべて取得）で固定する。
// 国内／国外の絞り込みは画面側の regionFilter で行い、サーバーには送らない（Redmine #3557）
const SEARCH_SCOPE = 'global';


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

// 検索語の上限（サーバーの searchTextError と同じ 200 文字。指摘事項_17 ERR-05）
const SEARCH_TEXT_MAX = 200;

const MARKET_FALLBACK_MESSAGE = '相場情報を取得できませんでした。';

const optionalString = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);
const optionalNumber = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) ? v : undefined;

/** API応答を MarketPriceResult に正規化する。オブジェクトでない・sufficient が真偽値でない応答は「取得失敗」として扱う */
function toMarketPriceResult(data: unknown): MarketPriceResult {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { sufficient: false, error: MARKET_FALLBACK_MESSAGE };
  }
  const d = data as Record<string, unknown>;
  return {
    sufficient: d.sufficient === true,
    message: optionalString(d.message),
    error: optionalString(d.error),
    releaseDate: optionalString(d.releaseDate),
    manufacturer: optionalString(d.manufacturer),
    description: optionalString(d.description),
    priceRangeLow: optionalNumber(d.priceRangeLow),
    priceRangeHigh: optionalNumber(d.priceRangeHigh),
    note: optionalString(d.note)
  };
}

type MiniGameId = 'battle' | 'whack' | 'just' | 'sort' | 'flash';
type DifficultyId = 'normal' | 'hard' | 'veryhard' | 'ex';

const DIFFICULTY_META: {
  id: DifficultyId;
  label: string;
  activeClass: string;
  idleClass: string;
}[] = [
  {
    id: 'normal',
    label: 'NORMAL',
    activeClass: 'border-emerald-800 bg-emerald-800 text-white',
    idleClass: 'border-emerald-800 bg-white text-emerald-800 hover:bg-emerald-50',
  },
  {
    id: 'hard',
    label: 'HARD',
    activeClass: 'border-navy bg-navy text-paper',
    idleClass: 'border-navy bg-white text-navy hover:bg-navy/5',
  },
  {
    id: 'veryhard',
    label: 'VERYHARD',
    activeClass: 'border-stamp-red bg-stamp-red text-paper',
    idleClass: 'border-stamp-red bg-white text-stamp-red hover:bg-stamp-red/5',
  },
  {
    id: 'ex',
    label: 'EX (限界)',
    activeClass: 'border-purple-800 bg-purple-800 text-white',
    idleClass: 'border-purple-800 bg-white text-purple-800 hover:bg-purple-50',
  },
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

// サーバーが保存できるスコアの上限（score 列の INTEGER の上限。サーバーの MAX_SCORE と同じ）
const MAX_SCORE = 2147483647;

async function recordMiniGameScore(gameId: MiniGameId, difficulty: DifficultyId, score: number) {
  if (!Number.isFinite(score) || score < 0) return;
  // 数字バトルは ×3 を選び続けると上限なく増えるため、上限で止めて送る（超えると400で保存されない）
  const cleanScore = Math.min(Math.round(score), MAX_SCORE);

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
    await api.submitMiniGameScore(gameId, difficulty, cleanScore);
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
  // リセットのたびに増やし、同じ step のままでもタイマーを張り直すためのカウンタ
  const [round, setRound] = useState<number>(0);

  // タイマーのコールバックから最新値を読むための ref（依存配列に入れず、タイマーを作り直さない）
  const gatesRef = useRef<NumberGate[]>(gates);
  const valueRef = useRef<number>(value);
  const bestRef = useRef<number>(best);
  gatesRef.current = gates;
  valueRef.current = value;
  bestRef.current = best;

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
          const autoGate = gatesRef.current[0];
          if (!autoGate) return;
          const nextVal = Math.min(MAX_SCORE, Math.max(1, autoGate.apply(valueRef.current)));
          valueRef.current = nextVal;
          setValue(nextVal);
          setStep((prev) => prev + 1);
          setGates(pickBattleGates(cfg.goodCount));
          setLog(`時間切れ自動突入！ ${autoGate.label} → 戦力 ${nextVal}`);
          if (nextVal > bestRef.current) {
            bestRef.current = nextVal;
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
    // gates / value / best は ref 経由で読むので依存配列に入れない（入れると更新のたびにタイマーがリセットされる）
  }, [step, round, isGameOver, isBattleTurn, difficulty, cfg.timeLimitMs, cfg.goodCount]);

  const chooseGate = (gate: NumberGate) => {
    if (isGameOver || isBattleTurn) return;
    // 戦力は上限（MAX_SCORE）で止める。止めないとスコアが保存されず、表示の数字も精度を失う
    const nextValue = Math.min(MAX_SCORE, Math.max(1, gate.apply(value)));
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
    setRound((prev) => prev + 1);
    setLog(`${(cfg.timeLimitMs / 1000).toFixed(2)}秒以内に選択！（${cfg.clearKills}体撃破でクリア）`);
  };

  const timeRatio = Math.max(0, Math.min(100, (timeLeftMs / cfg.timeLimitMs) * 100));

  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <strong className="text-sm font-bold text-navy">
          数字ゲートバトル（撃破: {stage}/{cfg.clearKills}）
        </strong>
        <span className="text-xs text-ink/70">自己ベスト: {best.toLocaleString()}</span>
      </div>

      {!isGameOver && !isBattleTurn && (
        <div className="mb-2">
          <div className="flex justify-between text-xs font-bold text-stamp-red">
            <span>タイマー</span>
            <span>{(timeLeftMs / 1000).toFixed(2)} 秒</span>
          </div>
          <div className="mt-0.5 h-2 w-full overflow-hidden rounded-full bg-paper">
            <div
              className={`h-full transition-all duration-75 ${timeRatio > 40 ? 'bg-navy' : 'bg-stamp-red'}`}
              style={{ width: `${timeRatio}%` }}
            />
          </div>
        </div>
      )}

      <div className="my-2 text-center">
        <div className="text-xs text-ink/70">
          次の敵: {currentEnemy.name}（必要戦力: {enemyPower.toLocaleString()}）
        </div>
        <div className="my-1 text-3xl font-bold text-navy">
          自分の戦力: {value.toLocaleString()}
        </div>
        <div className={`text-xs font-bold ${isGameOver ? 'text-stamp-red' : 'text-emerald-800'}`}>
          {log}
        </div>
      </div>

      {isGameOver ? (
        <div className="mt-2.5 text-center">
          <button
            type="button"
            onClick={resetGame}
            className="cursor-pointer rounded-md border-0 bg-stamp-red px-6 py-2.5 text-sm font-bold text-paper transition hover:opacity-90"
          >
            リトライ
          </button>
        </div>
      ) : isBattleTurn ? (
        <div className="mt-2.5 text-center">
          <button
            type="button"
            onClick={fightEnemy}
            className={`w-full cursor-pointer rounded-md border-0 py-3 text-base font-bold text-paper transition ${
              value >= enemyPower ? 'bg-stamp-red hover:opacity-90' : 'bg-neutral-600'
            }`}
          >
            ⚔️ {currentEnemy.name}（{enemyPower.toLocaleString()}）と戦う！
          </button>
        </div>
      ) : (
        <div className="mt-2.5 grid grid-cols-4 gap-2">
          {gates.map((gate, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => chooseGate(gate)}
              className="cursor-pointer rounded-md border-2 border-navy bg-paper/60 px-1.5 py-3.5 text-lg font-bold text-navy transition hover:bg-navy hover:text-paper"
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
      <div className="mb-1.5 flex items-center justify-between">
        <strong className="text-sm font-bold text-navy">偽サイト・転売ヤー叩き</strong>
        <span className="text-xs font-bold text-stamp-red">
          残り {timeLeft}秒 / {score}点（自己ベスト: {bestScore}点）
        </span>
      </div>
      <div className="mb-2 text-center text-xs text-ink/70">{statusMsg}</div>

      {isFinished ? (
        <div className="py-3.5 text-center">
          <div className="mb-2.5 text-xl font-bold text-navy">
            最終スコア: {score} 点（目標: {cfg.clearScore}点）
          </div>
          <button
            type="button"
            onClick={restart}
            className="cursor-pointer rounded-md border-0 bg-navy px-5 py-2 text-sm font-bold text-paper transition hover:opacity-90"
          >
            もう一度叩く
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-2">
          {cells.map((cell, idx) => {
            const label =
              cell === 'reseller' ? '🤖 転売ヤー' : cell === 'fake' ? '⚠️ 偽サイト' : cell === 'trusted' ? '🛡️ 優良店' : '・';
            const styleClass =
              cell === 'reseller'
                ? 'border-stamp-red/40 bg-stamp-red/10 text-stamp-red cursor-pointer'
                : cell === 'fake'
                ? 'border-amber-500/50 bg-amber-100/80 text-amber-900 cursor-pointer'
                : cell === 'trusted'
                ? 'border-emerald-700/40 bg-emerald-100 text-emerald-800 cursor-pointer'
                : 'border-line bg-paper/50 text-ink/30 cursor-default';
            return (
              <button
                key={idx}
                type="button"
                onClick={() => hitCell(idx)}
                className={`h-[52px] rounded-md border text-sm font-bold transition ${styleClass}`}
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
    <div className="text-center">
      <div className="mb-2 flex items-center justify-between">
        <strong className="text-sm font-bold text-navy">ジャスト目押し（目標: 1.000 秒）</strong>
        <span className="text-xs text-ink/70">
          自己ベスト: {bestDiff !== null ? `±${(bestDiff / 1000).toFixed(3)}秒` : '-'}
        </span>
      </div>

      <div
        className={`my-2 text-4xl font-bold ${
          running ? 'text-navy' : diffMs <= cfg.clearToleranceMs ? 'text-emerald-800' : 'text-stamp-red'
        }`}
      >
        {running && elapsedMs > cfg.hideAfterMs ? '?.??? 秒' : `${currentSec} 秒`}
      </div>
      <div className="mb-2.5 text-xs text-ink/70">
        {running
          ? `${(cfg.hideAfterMs / 1000).toFixed(2)}秒後に表示消失！誤差 ±${(cfg.clearToleranceMs / 1000).toFixed(3)}秒以内でクリア`
          : `結果誤差: ±${(diffMs / 1000).toFixed(3)}秒 / ${clearNotice}`}
      </div>

      <button
        type="button"
        onClick={handleStopOrRetry}
        className={`w-full cursor-pointer rounded-md border-0 py-3 text-base font-bold text-paper transition hover:opacity-90 ${
          running ? 'bg-stamp-red' : 'bg-navy'
        }`}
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
    <div className="text-center">
      <div className="mb-1.5 flex items-center justify-between">
        <strong className="text-sm font-bold text-navy">
          高速サイト仕分け（{combo}/{cfg.clearCombo}コンボ）
        </strong>
        <span className="text-xs text-ink/70">自己ベスト: {maxCombo}</span>
      </div>

      {!isGameOver && (
        <div className="mb-2 h-1.5 w-full overflow-hidden rounded-full bg-paper">
          <div
            className="h-full bg-stamp-red transition-all duration-75"
            style={{ width: `${(timeLeftMs / cfg.timeLimitMs) * 100}%` }}
          />
        </div>
      )}

      <div className="my-2.5 text-2xl font-bold text-navy">
        {current.name}
      </div>
      <div className={`mb-2.5 text-xs font-bold ${isGameOver ? 'text-stamp-red' : 'text-emerald-800'}`}>
        {msg}
      </div>

      {isGameOver ? (
        <button
          type="button"
          onClick={reset}
          className="cursor-pointer rounded-md border-0 bg-stamp-red px-6 py-2.5 text-sm font-bold text-paper transition hover:opacity-90"
        >
          リトライ
        </button>
      ) : (
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => answer('domestic')}
            className="cursor-pointer rounded-md border-2 border-navy bg-paper/60 py-3 text-base font-bold text-navy transition hover:bg-navy hover:text-paper"
          >
            🇯🇵 国内サイト
          </button>
          <button
            type="button"
            onClick={() => answer('overseas')}
            className="cursor-pointer rounded-md border-2 border-stamp-red bg-paper/60 py-3 text-base font-bold text-stamp-red transition hover:bg-stamp-red hover:text-paper"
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
    <div className="text-center">
      <div className="mb-2 flex items-center justify-between">
        <strong className="text-sm font-bold text-navy">
          瞬間暗算フラッシュ（{(cfg.flashMs / 1000).toFixed(2)}秒記憶 / {cfg.clearStreak}連続でクリア）
        </strong>
        <span className="text-xs text-ink/70">
          連続: {streak}（自己ベスト: {bestStreak}）
        </span>
      </div>

      {phase === 'flash' ? (
        <div className="py-4 text-3xl font-bold text-stamp-red">
          {nums.join('  +  ')}
        </div>
      ) : phase === 'answer' ? (
        <div>
          <div className="mb-2.5 text-sm text-ink/70">
            さっきの{cfg.count}つの数字の合計は？
          </div>
          <div className="grid grid-cols-4 gap-2">
            {options.map((opt, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => chooseAnswer(opt)}
                className="cursor-pointer rounded-md border-2 border-navy bg-paper/60 px-1.5 py-3 text-lg font-bold text-navy transition hover:bg-navy hover:text-paper"
              >
                {opt}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div>
          <div
            className={`my-2.5 text-sm font-bold ${
              feedback.includes('正解！') || feedback.includes('クリア') || feedback.includes('制覇')
                ? 'text-emerald-800'
                : 'text-stamp-red'
            }`}
          >
            {feedback}
          </div>
          <button
            type="button"
            onClick={() => startRound(cfg)}
            className="cursor-pointer rounded-md border-0 bg-navy px-5 py-2 text-sm font-bold text-paper transition hover:opacity-90"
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

  // 隠しコマンド（Shift + Z）：全ゲームの EX を解放する動作確認用。本番ビルドでは無効にする
  useEffect(() => {
    if (!import.meta.env.DEV) return;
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
    <div className="mt-3.5 rounded-xl border border-navy/30 bg-white p-3.5 text-ink shadow-xs">
      {secretBanner && (
        <div className="mb-2.5 rounded-md border border-purple-700 bg-purple-50 px-3 py-1.5 text-center text-xs font-bold text-purple-900">
          {secretBanner}
        </div>
      )}

      {/* ゲーム選択タブ */}
      <div className="mb-2 flex flex-wrap gap-1.5 border-b border-line pb-2">
        {GAME_TABS.map((tab) => {
          const active = selectedGame === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSelectedGame(tab.id)}
              className={`cursor-pointer rounded-md border px-2.5 py-1 text-xs transition ${
                active
                  ? 'border-navy bg-navy font-bold text-paper'
                  : 'border-line bg-paper/60 text-ink hover:border-navy'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* 難易度選択バー＋ルール確認ボタン */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-bold text-ink/70">難易度:</span>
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
                className={`rounded-md border px-2.5 py-1 text-xs font-bold transition ${
                  !isUnlocked
                    ? 'cursor-not-allowed border-line bg-paper/80 text-ink/40'
                    : isSelected
                    ? `cursor-pointer ${d.activeClass}`
                    : `cursor-pointer ${d.idleClass}`
                }`}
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
            className="cursor-pointer rounded-md border border-amber-500/60 bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-900 transition hover:bg-amber-100"
          >
            📖 ルール確認
          </button>
        )}
      </div>

      {/* マリオパーティ風 ルール説明画面 */}
      {isRuleScreen ? (
        <div className="rounded-xl border-2 border-navy bg-paper/60 p-3.5 text-center">
          <div className="mb-1 text-[11px] font-bold tracking-wider text-stamp-red">
            MINIGAME GUIDE
          </div>
          <div className="mb-2.5 text-lg font-bold text-navy">
            {ruleInfo.title}
          </div>

          <div className="mb-3 rounded-lg border border-line bg-white px-3 py-2.5 text-left text-xs leading-relaxed text-ink">
            <div>
              <strong className="text-navy">🎯 ルール：</strong>
              {ruleInfo.rule}
            </div>
            <div>
              <strong className="text-navy">👆 操作：</strong>
              {ruleInfo.control}
            </div>
            <div>
              <strong className="text-emerald-800">🏆 クリア条件：</strong>
              {ruleInfo.getClearCondition(difficulty)}
            </div>
          </div>

          <button
            type="button"
            onClick={handleStartGame}
            className="cursor-pointer rounded-md border-0 bg-stamp-red px-7 py-2.5 text-sm font-bold text-paper transition hover:opacity-90"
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
// AdSense審査対策：トップ解説セクション
// ==========================================
function EditorialGuideSection() {
  const navigate = useNavigate();

  return (
    <section
      aria-label="越境EC比較ガイド"
      className="mt-7 space-y-5 rounded-xl border border-line bg-paper p-5 shadow-2xs"
    >
      <div className="border-b-2 border-navy pb-2.5">
        <h2 className="m-0 text-lg font-bold text-navy">
          Item Journal とは — 国内外ECの比較と個人輸入ガイド
        </h2>
        <p className="m-0 mt-1 text-xs leading-relaxed text-ink/75">
          国内のフリマ・通販サイトと海外EC・オークションの情報をまとめて探し、相場感や販売元の信頼性を確認しながら買い物をするための比較ツールです。
        </p>
      </div>

      <div className="grid gap-3.5 md:grid-cols-3">
        <article className="rounded-lg border border-line bg-white p-3.5">
          <h3 className="m-0 mb-1.5 text-sm font-bold text-navy">
            1. 検索と「相場」ボタンの使い分け
          </h3>
          <p className="m-0 text-xs leading-relaxed text-ink/85">
            欲しい商品名や型番を入力して「検索」を押すと、現行販売の候補や過去の取引情報を確認できます。「相場」ボタンでは発売時期・発売元・参考価格帯の目安を素早く把握できるため、高値掴みや割高な出品の見極めに役立ちます。
          </p>
        </article>

        <article className="rounded-lg border border-line bg-white p-3.5">
          <h3 className="m-0 mb-1.5 text-sm font-bold text-navy">
            2. 海外EC利用時の送料・関税チェック
          </h3>
          <p className="m-0 text-xs leading-relaxed text-ink/85">
            海外サイトから商品を取り寄せる際は、商品価格に加えて国際送料・為替レート・関税や消費税が別途かかる場合があります。日本直送に対応していないショップでは転送サービスの利用や禁制品の事前確認も重要です。
          </p>
        </article>

        <article className="rounded-lg border border-line bg-white p-3.5">
          <h3 className="m-0 mb-1.5 text-sm font-bold text-navy">
            3. 怪しいショップを避けるポイント
          </h3>
          <p className="m-0 text-xs leading-relaxed text-ink/85">
            相場より極端に安い価格設定、不自然な日本語表記、会社情報や問い合わせ先の不備、極端な決済手段の制限などが見られるサイトには注意が必要です。購入前には必ず販売元のURLや決済方法を落ち着いて確認しましょう。
          </p>
        </article>
      </div>

      {/* 読み物コンテンツ（AdSense審査向けの独自解説） */}
      <div className="space-y-4 rounded-lg border border-line bg-white p-4 text-xs leading-relaxed text-ink/85">
        <article>
          <h3 className="m-0 mb-1.5 text-sm font-bold text-navy">
            個人輸入で押さえたい関税・消費税と「16,666円」の目安
          </h3>
          <p className="m-0">
            海外通販サイトや海外オークションで個人使用目的の商品を購入する際、商品代金そのものだけでなく、国際配送料・保険料・為替レート、さらに輸入時の関税や消費税・地方消費税が総額に影響します。日本の個人輸入では、課税価格（原則として海外小売価格の60%などに換算された金額）の合計が1万円以下（目安として商品価格16,666円以下）の場合、関税や消費税が免税になるケースが多いとされています（品目や酒類・革製品などの例外を除く）。
          </p>
          <p className="m-0 mt-1.5">
            複数点まとめて注文すると免税枠を超えたり、配送業者ごとの通関手数料（数百円〜千円程度）が上乗せされたりすることがあります。購入前に「商品価格＋送料＋手数料＋税金」の合計金額を見積もり、国内の中古市場やフリマ相場と比較してから注文すると納得感のある買い物がしやすくなります。
          </p>
        </article>

        <article className="border-t border-line pt-3.5">
          <h3 className="m-0 mb-1.5 text-sm font-bold text-navy">
            海外転送サービスを使うときの流れと注意点
          </h3>
          <p className="m-0">
            海外ECサイトが日本への直接配送に対応していない場合や、送料が割高な場合には、海外倉庫を経由する転送サービスの利用が一般的です。基本の流れは、まず転送サービスに登録して現地の受取用住所と専用IDを取得し、海外ショップの配送先住所にその住所を指定して購入します。荷物が倉庫に到着したら、実寸や重量をもとに国際送料を支払い、日本国内の住所へ発送してもらう形になります。
          </p>
          <p className="m-0 mt-1.5">
            リチウムイオン電池を含む機器、スプレー缶・可燃物、動植物由来の素材、ブランド品や著作権に関わるアイテムなどは、航空輸送の制限や輸入禁制品・規制対象に該当することがあります。利用前には各サービスや税関の案内で対象品目を確認し、梱包の補強オプションや補償の有無もあわせてチェックしておきましょう。
          </p>
        </article>

        <article className="border-t border-line pt-3.5">
          <h3 className="m-0 mb-1.5 text-sm font-bold text-navy">
            越境EC・フリマ比較で失敗しないための確認ステップ
          </h3>
          <p className="m-0">
            限定品や生産終了アイテムを探すときは、国内のフリマ・オークションと海外マーケットプレイスで価格差や在庫状況が大きく変わることがあります。まずは型番や正式名称で検索して基準となる相場をつかみ、出品者の評価件数や直近の取引実績、商品の状態説明（傷・付属品・動作確認の有無）を丁寧に確認することが大切です。
          </p>
          <p className="m-0 mt-1.5">
            また、初めて利用する海外サイトや決済手段では、銀行振込のみを強く促す画面や極端に短い期限の割引表示に急かされないよう注意が必要です。Item Journal の検索結果や信頼度ラベルはあくまで参考情報の一つとして活用し、最終的な購入判断は公式ページや販売元の規約を確認したうえで行ってください。
          </p>
        </article>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-navy/20 bg-white px-4 py-2.5 text-xs">
        <span className="text-ink/80">
          関税の目安やよく使う英語表現・転送サービスの手順はヘルプページでもまとめています。
        </span>
        <div className="flex gap-3">
          <button
            type="button"
            onClick={() => navigate('/help')}
            className="cursor-pointer border-0 bg-transparent p-0 font-bold text-navy underline hover:text-stamp-red"
          >
            ヘルプ・使い方を見る
          </button>
          <button
            type="button"
            onClick={() => navigate('/privacy')}
            className="cursor-pointer border-0 bg-transparent p-0 font-bold text-navy underline hover:text-stamp-red"
          >
            プライバシーポリシー・免責事項
          </button>
        </div>
      </div>
    </section>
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
  rakuten: "楽天市場"
};

// 海外の相場サイト（FR-04 の対象は5サイト。Etsy・AliExpress は対象外、#3555）
const OVERSEAS_SITE_KEYS = ['ebaySold'];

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
  // 非同期の検索・相場チェックの終わりで「いまの画面」を判定するための ref（指摘事項_17 ERR-01）。
  // state の viewMode は関数を呼んだ時点の値のままなので、待ち時間中にミニゲームへ切り替えても通知が出なかった
  const viewModeRef = useRef<'search' | 'game'>(viewMode);
  viewModeRef.current = viewMode;
  // ログイン状態（指摘事項_17 CON-05）。null は確認中。トップ（/）は未ログインでも開けるため、ボタンを出し分ける
  const [isLoggedIn, setIsLoggedIn] = useState<boolean | null>(null);
  const [searchDoneNotice, setSearchDoneNotice] = useState<boolean>(false);
  const [marketDoneNotice, setMarketDoneNotice] = useState<boolean>(false);

  const [keyword, setKeyword] = useState<string>('');
  const [exchangeRate, setExchangeRate] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(false);

  const [smartItems, setSmartItems] = useState<SmartItem[]>([]);
  const [smartError, setSmartError] = useState<boolean>(false);
  // 検索に失敗したときの案内。400・429 はサーバーの文をそのまま出す（入力の誤りを「通信状況」のせいにしない）
  const [smartErrorMessage, setSmartErrorMessage] = useState<string>('');
  const [auctionUrls, setAuctionUrls] = useState<Record<string, string>>({});
  const [intent, setIntent] = useState<string>('unknown');

  const [regionFilter, setRegionFilter] = useState<'all' | 'domestic' | 'overseas'>('all');
  const [activeTab, setActiveTab] = useState<'panelCurrent' | 'panelAuction'>('panelCurrent');

  const [marketResult, setMarketResult] = useState<MarketPriceResult | null>(null);
  const [marketLoading, setMarketLoading] = useState<boolean>(false);

  const [favoritedUrls, setFavoritedUrls] = useState<Set<string>>(new Set());
  const [hasSearched, setHasSearched] = useState<boolean>(false);
  // #3844: お気に入り登録時に送るキーワード。入力欄の現在の値ではなく、検索を実行した時点の語を保持する。
  const [searchedKeyword, setSearchedKeyword] = useState<string>('');
  // 検索リクエストの通し番号。最新の番号と一致しない応答は捨てる（リセット時も進めて無効化する）
  const searchRequestIdRef = useRef<number>(0);

  useEffect(() => {
    let active = true;
    api.me()
      .then((data: any) => { if (active) setIsLoggedIn(typeof data?.userId === 'number'); })
      .catch(() => { if (active) setIsLoggedIn(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    async function fetchRate() {
      try {
        const data = await api.exchangeRate();
        if (data && typeof data.usdToJpy === 'number') {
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
      await api.logout(); // サーバーがセッションを削除する
    } catch (err) {
      console.error('ログアウトエラー:', err);
    }
    navigate('/login');
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    await runSearch();
  };

  // #3906: 検索失敗時の「もう一度検索する」ボタンからも呼べるよう、検索処理本体を分離
  // targetKeyword：検索する語。「もう一度検索する」からは、失敗した検索の語（searchedKeyword）を渡す。
  // 失敗のあとで入力欄を書き換えたり消したりしても、同じ語でやり直せるようにする（指摘事項_31 ERR-01）
  // 検索範囲（scope）は画面全体で固定の SEARCH_SCOPE（'global'）を使い、再検索でも同じ。
  // 地域フィルター（国内・国外・国内外）は、取得した結果の表示だけを絞り込む（再検索で変わらない）
  const runSearch = async (targetKeyword: string = keyword) => {
    // 入力欄の state（keyword）と混同しないよう、この関数の中では searchText だけを使う（指摘事項_31 の再確認）
    const searchText = targetKeyword;
    if (!searchText.trim()) return;

    // 古いリクエストの応答で新しい結果を上書きしないよう、実行ごとにIDを振る
    const requestId = ++searchRequestIdRef.current;
    const isLatest = () => requestId === searchRequestIdRef.current;

    setSearchedKeyword(searchText);
    setLoading(true);
    setHasSearched(true);
    setSearchDoneNotice(false);
    setSmartItems([]);
    setSmartError(false);
    setSmartErrorMessage('');
    setAuctionUrls({});
    setMarketResult(null);

    let detectedIntent = 'unknown';
    let items: SmartItem[] = [];
    let auctions: Record<string, string> = {};
    const favoritesLoading = loadFavoritedUrls(); // #3846: 検索と並行して読み込む
    // 「過去の相場」のリンクはすぐ作れるため、AI検索の完了を待たずに並行して取りに行く（指摘事項_23 ERR-04）。
    // 非2xx は例外になる。2xx でも error キーを含む応答は採用しない（#3544）
    const auctionsLoading: Promise<Record<string, string>> = api.auctionUrls(searchText, SEARCH_SCOPE)
      .then((data: any) => (data && typeof data === 'object' && !Array.isArray(data) && !('error' in data) ? data : {}))
      .catch(() => ({}));

    try {
      // 非2xx・通信失敗・時間切れ（240秒）の場合 api.smartSearch は例外を投げる
      const smartData = await api.smartSearch(searchText, SEARCH_SCOPE);
      if (!isLatest()) return;
      if (Array.isArray(smartData.results)) {
        detectedIntent = smartData.intent || 'unknown';
        items = smartData.results;
      } else {
        setSmartError(true);
      }
    } catch (err: any) {
      if (!isLatest()) return;
      setSmartError(true);
      if ((err?.status === 400 || err?.status === 429) && typeof err?.data?.error === 'string') {
        setSmartErrorMessage(err.data.error);
      }
    }
    if (!isLatest()) return;

    auctions = await auctionsLoading;
    if (!isLatest()) return;

    setIntent(detectedIntent);
    setSmartItems(items);
    setAuctionUrls(auctions);
    // AI検索の結果があるときだけ、♥ の反映を待つ（失敗時は「過去の相場」のリンクだけを先に出す。指摘事項_17 ERR-06）
    if (items.length > 0) {
      await favoritesLoading;
    }
    if (!isLatest()) return;
    setLoading(false);
    setActiveTab(detectedIntent === 'auction' ? 'panelAuction' : 'panelCurrent');

    if (viewModeRef.current === 'game') {
      setSearchDoneNotice(true);
    }
  };

  const handleMarketCheck = async () => {
    if (!keyword.trim()) return;
    setMarketLoading(true);
    setMarketDoneNotice(false);
    setMarketResult(null);

    try {
      const data = await api.marketPrice(keyword);
      setMarketResult(toMarketPriceResult(data));
    } catch (err: any) {
      // サーバーのエラー（400・429・500など）はその文を、通信失敗・時間切れは api.js の文を表示する
      setMarketResult({
        sufficient: false,
        error: err?.data?.message || err?.data?.error || (err?.timeout ? err.message : '相場の取得に失敗しました。')
      });
    }
    setMarketLoading(false);

    if (viewModeRef.current === 'game') {
      setMarketDoneNotice(true);
    }
  };

  // #3846: 登録済みのお気に入りのURLを読み込み、検索結果の ♥ に反映する
  const loadFavoritedUrls = async () => {
    try {
      const rows = await api.listFavorites(); // 未ログイン（401）などは例外になり、今の表示のまま
      if (Array.isArray(rows)) {
        setFavoritedUrls(new Set(rows.map((row: { url: string }) => row.url)));
      }
    } catch (err) {
      // 読み込めなくても、検索結果はそのまま表示する
    }
  };

  const handleFavorite = async (url: string, siteName: string) => {
    try {
      // 検索した語を送る（未検索の場合のみ入力欄の値。#3844）
      await api.addFavorite(searchedKeyword || keyword, url, siteName);
      setFavoritedUrls(prev => new Set(prev).add(url));
      alert('お気に入りに登録されました！');
    } catch (err: any) {
      if (err?.status === 409) {
        // 登録済み（重複）の場合も登録済みとして表示する
        setFavoritedUrls(prev => new Set(prev).add(url));
      } else if (err?.status) {
        alert(err.message || 'お気に入り登録に失敗しました');
      } else {
        alert(err?.timeout ? err.message : '通信エラーが発生しました');
      }
    }
  };

  const matchesFilter = (isOverseas: boolean) => {
    if (regionFilter === 'all') return true;
    return regionFilter === 'overseas' ? isOverseas : !isOverseas;
  };

  const visibleSmartItems = smartItems.filter(item => matchesFilter(item.region === 'overseas'));
  const overseasShown = visibleSmartItems.some(item => item.region === 'overseas');
  const auctionKeys = Object.keys(auctionUrls).filter(key => matchesFilter(OVERSEAS_SITE_KEYS.includes(key)));

  const renderAuctionLinks = (keys: string[]) =>
    keys.map((key) => {
      const siteName = siteNames[key] || key;
      const url = auctionUrls[key];
      const isFav = favoritedUrls.has(url);
      return (
        <div
          key={key}
          className="mb-2.5 flex items-center justify-between gap-3 rounded-lg border border-line bg-white p-3.5 shadow-xs transition hover:border-navy/50"
        >
          <a
            href={safeHref(url)}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-bold text-navy no-underline hover:text-stamp-red hover:underline"
          >
            {siteName} で見る
          </a>
          <button
            type="button"
            onClick={() => handleFavorite(url, siteName)}
            disabled={isFav}
            className={`cursor-pointer border-0 bg-transparent text-2xl leading-none transition ${
              isFav ? 'text-stamp-red' : 'text-line hover:text-stamp-red'
            }`}
          >
            {isFav ? '♥' : '♡'}
          </button>
        </div>
      );

    });

  return (
    <div className="mx-auto my-6 max-w-[900px] px-4 py-3 text-ink">
      <nav className="mb-5 flex flex-wrap items-center justify-end gap-3 border-b border-line pb-3 text-sm">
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
          className={`cursor-pointer rounded-md border-0 transition ${
            viewMode === 'game'
              ? 'bg-navy px-3 py-1 font-bold text-paper'
              : 'bg-transparent px-0 py-0 font-medium text-navy underline underline-offset-4 hover:text-stamp-red'
          }`}
        >
          {viewMode === 'game' ? '検索結果・画面へ戻る' : 'ミニゲーム'}
        </button>
        <button
          type="button"
          onClick={() => navigate('/mypage')}
          className="cursor-pointer border-0 bg-transparent p-0 font-medium text-navy underline underline-offset-4 transition hover:text-stamp-red"
        >
          マイページ
        </button>
        <button
          type="button"
          onClick={() => navigate('/help')}
          className="cursor-pointer border-0 bg-transparent p-0 font-medium text-navy underline underline-offset-4 transition hover:text-stamp-red"
        >
          ヘルプ
        </button>
        {isLoggedIn === true && (
          <button
            type="button"
            onClick={handleLogout}
            className="cursor-pointer rounded-md border-0 bg-stamp-red px-3 py-1 text-xs font-bold text-paper transition hover:opacity-90"
          >
            ログアウト
          </button>
        )}
        {isLoggedIn === false && (
          <button
            type="button"
            onClick={() => navigate('/login')}
            className="cursor-pointer rounded-md border-0 bg-navy px-3 py-1 text-xs font-bold text-paper transition hover:opacity-90"
          >
            ログイン
          </button>
        )}
      </nav>

      <h1 className="mb-3 border-b-2 border-navy pb-2 text-2xl font-bold text-navy">
        {viewMode === 'game' ? 'ミニゲーム（検索しながらプレイ可能）' : '商品を探す'}
      </h1>
      {exchangeRate && (
        <div className="mb-4 text-xs text-ink/70">
          参考為替レート: 1ドル ≒ {exchangeRate}円 (送料・関税別)
        </div>
      )}

      {/* ゲーム中でも裏側で検索・相場調査を実行できるフォーム */}
      <form onSubmit={handleSearch} className="mb-5 flex flex-wrap gap-2.5">
        <input
          type="text"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          maxLength={SEARCH_TEXT_MAX}
          placeholder="例: ナイキの限定スニーカーが欲しい"
          className="min-w-[240px] flex-1 rounded-md border border-line bg-white px-3.5 py-2.5 text-sm text-ink placeholder:text-ink/40 focus:border-navy focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="cursor-pointer rounded-md border-0 bg-navy px-5 py-2.5 text-sm font-bold text-paper transition hover:opacity-90 disabled:opacity-50"
        >
          {loading ? '検索中…' : '検索'}
        </button>
        <button
          type="button"
          onClick={handleMarketCheck}
          disabled={marketLoading}
          className="cursor-pointer rounded-md border-0 bg-stamp-red px-5 py-2.5 text-sm font-bold text-paper transition hover:opacity-90 disabled:opacity-50"
        >
          {marketLoading ? '調査中…' : '相場'}
        </button>
        <button
          type="button"
          onClick={() => {
            // 入力欄・検索結果・検索した語・相場の結果・通知をすべて初期状態に戻す（詳細設計書 6.2節）
            searchRequestIdRef.current += 1; // 実行中の検索の応答を無効にする
            setLoading(false);
            setKeyword('');
            setHasSearched(false);
            setSmartItems([]);
            setSmartError(false);
            setSmartErrorMessage('');
            setAuctionUrls({});
            setIntent('unknown');
            setSearchedKeyword('');
            setMarketResult(null);
            setSearchDoneNotice(false);
            setMarketDoneNotice(false);
          }}
          className="cursor-pointer rounded-md border border-navy bg-white px-4 py-2.5 text-sm font-medium text-navy transition hover:bg-paper"
        >
          リセット
        </button>
      </form>

      {viewMode === 'game' ? (
        <div>
          {(loading || marketLoading) && (
            <div className="mb-2 text-xs text-ink/70">
              {loading ? '裏側で商品を検索中です…（ゲームはそのまま続けられます）' : '裏側で相場を調査中です…（ゲームはそのまま続けられます）'}
            </div>
          )}

          {!loading && searchDoneNotice && hasSearched && (
            <div className="mb-3 flex items-center justify-between gap-2.5 rounded-lg border border-emerald-700 bg-emerald-50 px-3.5 py-2.5">
              <span className="text-sm font-bold text-emerald-800">
                検索が完了しました！
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchDoneNotice(false);
                  setMarketDoneNotice(false);
                  setViewMode('search');
                }}
                className="cursor-pointer rounded-md border-0 bg-emerald-800 px-3.5 py-1.5 text-xs font-bold text-white transition hover:opacity-90"
              >
                検索結果を見る
              </button>
            </div>
          )}

          {!marketLoading && marketDoneNotice && marketResult && (
            <div className="mb-3 flex items-center justify-between gap-2.5 rounded-lg border border-emerald-700 bg-emerald-50 px-3.5 py-2.5">
              <span className="text-sm font-bold text-emerald-800">
                相場調査が完了しました！
              </span>
              <button
                type="button"
                onClick={() => {
                  setSearchDoneNotice(false);
                  setMarketDoneNotice(false);
                  setViewMode('search');
                }}
                className="cursor-pointer rounded-md border-0 bg-emerald-800 px-3.5 py-1.5 text-xs font-bold text-white transition hover:opacity-90"
              >
                相場結果を見る
              </button>
            </div>
          )}

          <WaitingMiniGameHub />
        </div>
      ) : (
        <>
          {/* 待ち時間のミニゲームは1つだけ表示する。検索と相場チェックを両方押しても2つ並ばないようにし、
              片方が先に終わっても、遊んでいるゲームが消えないようにする（同じ位置に1つだけ置く） */}
          {(loading || marketLoading) && (
            <div className="my-3">
              {marketLoading && (
                <div className="text-sm text-ink/70">相場を調査中です、少々お待ちください…</div>
              )}
              {!marketLoading && loading && marketResult && (
                <div className="text-sm text-ink/70">相場の調査が終わりました（結果はゲームの下に表示しています）。</div>
              )}
              {loading && (
                <div className="text-sm text-ink/70">検索中です、少々お待ちください…</div>
              )}
              <WaitingMiniGameHub />
            </div>
          )}

          {marketResult && (
            <div className="mb-5 rounded-xl border-2 border-navy bg-white p-4 shadow-xs">
              {!marketResult.sufficient ? (
                <div className="text-sm font-bold text-stamp-red">
                  {marketResult.message || marketResult.error || MARKET_FALLBACK_MESSAGE}
                </div>
              ) : (
                <div>
                  <div className="mb-1 text-xs text-ink/70">
                    発売時期: {marketResult.releaseDate || '不明'} / 発売元: {marketResult.manufacturer || '不明'}
                  </div>
                  <div className="mb-2 text-sm text-ink">{marketResult.description || ''}</div>
                  <div className="my-2 text-2xl font-bold text-stamp-red">
                    {marketResult.priceRangeLow?.toLocaleString()}円 〜 {marketResult.priceRangeHigh?.toLocaleString()}円
                  </div>
                  <div className="text-xs text-ink/70">{marketResult.note || ''}</div>
                  {/* FR-12（Redmine #3556）：価格帯はAIによる目安で、円換算や商品の状態は保証しない */}
                  <p className="mt-2 border-t border-line pt-2 text-[11px] leading-relaxed text-ink/60">
                    ※ 価格帯は AI が調べた目安です。商品の状態（新品・中古、付属品の有無など）や時期によって大きく変わります。海外の価格をもとにした場合、円への換算が正確でないことがあります。購入前に、各サイトで実際の価格を確かめてください。
                  </p>
                </div>
              )}
            </div>
          )}

          {/* #3906: 検索に失敗したときは、意図の判定の文・地域フィルター・タブを出さず、エラーとやり直しの案内を表示する（過去の相場のリンクはこの下に一覧で出す） */}
          {hasSearched && !loading && smartError && (
            <div
              role="alert"
              className="my-4 rounded-xl border-2 border-stamp-red/40 bg-white p-4 shadow-xs"
            >
              <p className="text-sm font-bold text-stamp-red">検索に失敗しました。</p>
              <p className="mt-1 text-xs text-ink/70">
                {smartErrorMessage || '通信状況を確認して、しばらくしてからもう一度お試しください。'}
              </p>
              <button
                type="button"
                onClick={() => runSearch(searchedKeyword || keyword)}
                className="mt-3 cursor-pointer rounded-md border-0 bg-navy px-4 py-1.5 text-xs font-bold text-paper transition hover:opacity-90"
              >
                もう一度検索する
              </button>
            </div>
          )}

          {/* 指摘事項_17 ERR-06：AI検索に失敗しても、各サイトの検索リンク（過去の相場）は表示する */}
          {hasSearched && !loading && smartError && Object.keys(auctionUrls).length > 0 && (
            <div className="mb-4">
              <p className="mb-2 text-xs text-ink/70">各サイトの検索結果（過去の相場）は、こちらから確認できます。</p>
              {renderAuctionLinks(Object.keys(auctionUrls))}
            </div>
          )}

          {hasSearched && !loading && !smartError && (
            <div>
              <p className="wrap-phrase my-2 text-xs text-ink/70">
                {intentLabels[intent] || intentLabels.unknown}
              </p>

              <div className="my-4 flex flex-wrap items-center gap-2.5">
                <span className="text-xs text-ink/70">表示するサイト:</span>
                <div className="inline-flex overflow-hidden rounded-md border border-navy bg-white">
                  {(['all', 'domestic', 'overseas'] as const).map((scope) => (
                    <button
                      key={scope}
                      type="button"
                      onClick={() => setRegionFilter(scope)}
                      className={`cursor-pointer border-0 px-4 py-1.5 text-xs font-medium transition ${
                        regionFilter === scope
                          ? 'bg-navy font-bold text-paper'
                          : 'bg-transparent text-navy hover:bg-paper'
                      }`}
                    >
                      {scope === 'all' ? '国内外' : scope === 'domestic' ? '国内' : '国外'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5 flex border-b-2 border-navy">
                <button
                  type="button"
                  onClick={() => setActiveTab('panelCurrent')}
                  className={`cursor-pointer border-0 border-b-4 bg-transparent px-5 py-2.5 text-sm transition ${
                    activeTab === 'panelCurrent'
                      ? 'border-stamp-red font-bold text-navy'
                      : 'border-transparent text-ink/60 hover:text-navy'
                  }`}
                >
                  現行販売
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('panelAuction')}
                  className={`cursor-pointer border-0 border-b-4 bg-transparent px-5 py-2.5 text-sm transition ${
                    activeTab === 'panelAuction'
                      ? 'border-stamp-red font-bold text-navy'
                      : 'border-transparent text-ink/60 hover:text-navy'
                  }`}
                >
                  過去の相場
                </button>
              </div>

              {activeTab === 'panelCurrent' && (
                <div className="pt-4">
                  {overseasShown && (
                    <div className="wrap-phrase mb-3 rounded-md border border-amber-500/40 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      海外サイトは、アクセスすると日本版のサイトに自動で転送される場合があります。転送された場合は、ページ内の国・地域の設定から切り替えてください。
                    </div>
                  )}
                  {visibleSmartItems.length === 0 ? (
                    <p className="text-sm text-ink/70">該当するサイトはありません。</p>
                  ) : (
                    visibleSmartItems.map((item, idx) => {
                      const isRisky = item.trust === 'risky';
                      const isFav = favoritedUrls.has(item.url);
                      return (
                        <div
                          key={`${idx}-${item.url}`}
                          className={`mb-2.5 flex items-center justify-between gap-3 rounded-lg border bg-white p-3.5 shadow-xs transition hover:border-navy/50 ${
                            isRisky ? 'border-line border-l-4 border-l-stamp-red' : 'border-line'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <a
                              href={safeHref(item.url)}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => {
                                if (isRisky && !confirm('このサイトは信頼性が低い可能性があります。それでも開きますか？')) {
                                  e.preventDefault();
                                }
                              }}
                              className="text-sm font-bold text-navy no-underline hover:text-stamp-red hover:underline"
                            >
                              {item.title}
                            </a>
                            <div className="mt-1 flex flex-wrap items-center gap-2">
                              <span
                                className={`wrap-phrase rounded-sm px-2 py-0.5 text-xs font-medium ${
                                  isRisky
                                    ? 'bg-stamp-red/10 font-bold text-stamp-red'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                {trustLabels[item.trust] || item.trust}
                              </span>
                              {item.region === 'overseas' && (
                                <span className="rounded-sm bg-navy/10 px-2 py-0.5 text-xs font-medium text-navy">
                                  海外サイト
                                </span>
                              )}
                            </div>
                            {item.trustReason && (
                              <div className="wrap-phrase mt-1 text-xs text-ink/70">判定理由: {item.trustReason}</div>
                            )}
                            {/* #3843: 客観指標で risky に引き上げた場合は、その旨と根拠を表示する */}
                            {item.trustAdjusted && (
                              <div className="wrap-phrase mt-1 rounded-sm bg-stamp-red/5 px-2 py-1 text-xs text-stamp-red">
                                <div className="font-bold">客観的な指標から「信頼性の低いサイト」に引き上げました</div>
                                {Array.isArray(item.trustEvidence) && item.trustEvidence.length > 0 && (
                                  <ul className="mt-0.5 list-disc pl-4">
                                    {item.trustEvidence.map((ev, i) => (
                                      <li key={i}>{ev}</li>
                                    ))}
                                  </ul>
                                )}
                              </div>
                            )}
                            <div className="mt-1 text-xs text-ink/80">{item.snippet}</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleFavorite(item.url, item.title)}
                            disabled={isFav}
                            className={`cursor-pointer border-0 bg-transparent text-2xl leading-none transition ${
                              isFav ? 'text-stamp-red' : 'text-line hover:text-stamp-red'
                            }`}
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
                <div className="pt-4">
                  {auctionKeys.length === 0 ? (
                    <p className="text-sm text-ink/70">該当するサイトはありません。</p>
                  ) : (
                    renderAuctionLinks(auctionKeys)
                  )}
                </div>
              )}
            </div>
          )}

          {!loading && !marketLoading && <EditorialGuideSection />}
        </>
      )}
    </div>
  );
}