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

// ==========================================
// 1. 限界0.85秒バトル（既存ゲーム）
// ==========================================
interface NumberGate {
  label: string;
  apply: (n: number) => number;
  isGood: boolean;
}

const GOOD_GATES: NumberGate[] = [
  { label: '×3', apply: (n) => n * 3, isGood: true },
  { label: '×2', apply: (n) => n * 2, isGood: true },
  { label: '+35', apply: (n) => n + 35, isGood: true },
  { label: '+20', apply: (n) => n + 20, isGood: true }
];

const TRAP_GATES: NumberGate[] = [
  { label: '-15', apply: (n) => Math.max(1, n - 15), isGood: false },
  { label: '-30', apply: (n) => Math.max(1, n - 30), isGood: false },
  { label: '÷2', apply: (n) => Math.max(1, Math.floor(n / 2)), isGood: false },
  { label: '÷3', apply: (n) => Math.max(1, Math.floor(n / 3)), isGood: false },
  { label: '= 1', apply: () => 1, isGood: false }
];

const ENEMIES = [
  { name: '見習いスライム軍団', power: 35 },
  { name: '転売ヤーロボ', power: 200 },
  { name: '怪しい激安サイト魔王', power: 1200 },
  { name: '巨大ドラゴン', power: 6500 },
  { name: '伝説のオーバーロード', power: 35000 }
];

const TURN_LIMIT_MS = 850;

function pickLimitGates(): NumberGate[] {
  const oneGood = GOOD_GATES[Math.floor(Math.random() * GOOD_GATES.length)];
  const threeTraps = [...TRAP_GATES].sort(() => Math.random() - 0.5).slice(0, 3);
  return [oneGood, ...threeTraps].sort(() => Math.random() - 0.5);
}

function NumberGateBattleGame() {
  const [value, setValue] = useState<number>(1);
  const [step, setStep] = useState<number>(0);
  const [stage, setStage] = useState<number>(0);
  const [best, setBest] = useState<number>(1);
  const [gates, setGates] = useState<NumberGate[]>(() => pickLimitGates());
  const [timeLeftMs, setTimeLeftMs] = useState<number>(TURN_LIMIT_MS);
  const [log, setLog] = useState<string>('0.85秒以内に唯一の正解ゲートを射抜け！');
  const [isGameOver, setIsGameOver] = useState<boolean>(false);

  const isBattleTurn = step > 0 && step % 3 === 0;
  const currentEnemy = ENEMIES[stage % ENEMIES.length];
  const enemyPower = currentEnemy.power * (Math.floor(stage / ENEMIES.length) + 1);

  useEffect(() => {
    if (isGameOver || isBattleTurn) return;

    setTimeLeftMs(TURN_LIMIT_MS);
    const start = Date.now();
    const timer = window.setInterval(() => {
      const elapsed = Date.now() - start;
      const remain = Math.max(0, TURN_LIMIT_MS - elapsed);
      setTimeLeftMs(remain);

      if (remain <= 0) {
        window.clearInterval(timer);
        setIsGameOver(true);
        setLog('時間切れ！ 0.85秒の壁を越えられなかった…');
      }
    }, 16);

    return () => window.clearInterval(timer);
  }, [step, isGameOver, isBattleTurn]);

  const chooseGate = (gate: NumberGate) => {
    if (isGameOver || isBattleTurn) return;
    const nextValue = Math.max(1, gate.apply(value));
    setValue(nextValue);
    setStep((prev) => prev + 1);
    setGates(pickLimitGates());
    setLog(
      gate.isGood
        ? `神反応！ ${gate.label} → 戦力 ${nextValue}`
        : `トラップ被弾！ ${gate.label} → 戦力 ${nextValue}`
    );
    if (nextValue > best) setBest(nextValue);
  };

  const fightEnemy = () => {
    if (value >= enemyPower) {
      const remain = Math.max(1, value - Math.floor(enemyPower * 0.4));
      setValue(remain);
      setStage((prev) => prev + 1);
      setStep((prev) => prev + 1);
      setGates(pickLimitGates());
      setLog(`撃破！ ${currentEnemy.name}（${enemyPower}）を討伐！（残り戦力: ${remain}）`);
    } else {
      setIsGameOver(true);
      setLog(`敗北… ${currentEnemy.name}（${enemyPower}）に戦力が足りなかった！`);
    }
  };

  const resetGame = () => {
    setValue(1);
    setStep(0);
    setStage(0);
    setGates(pickLimitGates());
    setTimeLeftMs(TURN_LIMIT_MS);
    setIsGameOver(false);
    setLog('0.85秒以内に唯一の正解ゲートを射抜け！');
  };

  const timeRatio = Math.max(0, Math.min(100, (timeLeftMs / TURN_LIMIT_MS) * 100));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <strong style={{ color: '#1b2a4a', fontSize: '0.9em' }}>限界0.85秒バトル（撃破数: {stage}）</strong>
        <span style={{ fontSize: '0.8em', color: '#706a5a' }}>最大戦力: {best}</span>
      </div>

      {!isGameOver && !isBattleTurn && (
        <div style={{ marginBottom: '8px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75em', color: '#b23a2e', fontWeight: 'bold' }}>
            <span>限界タイマー</span>
            <span>{(timeLeftMs / 1000).toFixed(2)} 秒</span>
          </div>
          <div style={{ width: '100%', height: '8px', background: '#eee', borderRadius: '4px', overflow: 'hidden', marginTop: '2px' }}>
            <div style={{ width: `${timeRatio}%`, height: '100%', background: timeRatio > 40 ? '#1b2a4a' : '#b23a2e' }} />
          </div>
        </div>
      )}

      <div style={{ textAlign: 'center', margin: '8px 0' }}>
        <div style={{ fontSize: '0.8em', color: '#706a5a' }}>
          次の敵: {currentEnemy.name}（必要戦力: {enemyPower}）
        </div>
        <div style={{ fontSize: '1.8em', fontWeight: 'bold', color: '#1b2a4a', margin: '4px 0' }}>
          自分の戦力: {value}
        </div>
        <div style={{ fontSize: '0.85em', color: isGameOver ? '#b23a2e' : '#2d6a2d', fontWeight: 'bold' }}>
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
            即リトライ
          </button>
        </div>
      ) : isBattleTurn ? (
        <div style={{ textAlign: 'center', marginTop: '10px' }}>
          <button
            type="button"
            onClick={fightEnemy}
            style={{ width: '100%', padding: '12px', fontSize: '1.05em', fontWeight: 'bold', background: value >= enemyPower ? '#b23a2e' : '#555', color: '#fff', border: 'none', borderRadius: '6px', cursor: 'pointer' }}
          >
            ⚔️ {currentEnemy.name}（{enemyPower}）と戦う！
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
// 2. 偽サイト・転売ヤー叩き（もぐら叩き風）
// ==========================================
type MoleTarget = 'reseller' | 'fake' | 'trusted' | null;

function ResellerWhackGame() {
  const [cells, setCells] = useState<MoleTarget[]>(Array(9).fill(null));
  const [score, setScore] = useState<number>(0);
  const [timeLeft, setTimeLeft] = useState<number>(10);
  const [isFinished, setIsFinished] = useState<boolean>(false);
  const [statusMsg, setStatusMsg] = useState<string>('「転売ヤー」「偽サイト」を叩け！（優良店は叩くな！）');

  useEffect(() => {
    if (isFinished) return;

    const countdown = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(countdown);
          setIsFinished(true);
          setCells(Array(9).fill(null));
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    const spawner = window.setInterval(() => {
      const nextCells: MoleTarget[] = Array(9).fill(null);
      const count = Math.random() < 0.5 ? 2 : 3;
      const indices = [0, 1, 2, 3, 4, 5, 6, 7, 8].sort(() => Math.random() - 0.5).slice(0, count);
      indices.forEach((idx) => {
        const r = Math.random();
        nextCells[idx] = r < 0.45 ? 'reseller' : r < 0.8 ? 'fake' : 'trusted';
      });
      setCells(nextCells);
    }, 550);

    return () => {
      window.clearInterval(countdown);
      window.clearInterval(spawner);
    };
  }, [isFinished]);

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
      setScore((s) => Math.max(0, s - 20));
      setStatusMsg('誤爆！優良ショップを叩いてしまった… -20点');
    }
  };

  const restart = () => {
    setScore(0);
    setTimeLeft(10);
    setIsFinished(false);
    setCells(Array(9).fill(null));
    setStatusMsg('「転売ヤー」「偽サイト」を叩け！（優良店は叩くな！）');
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
        <strong style={{ color: '#1b2a4a', fontSize: '0.9em' }}>偽サイト・転売ヤー叩き</strong>
        <span style={{ fontSize: '0.85em', fontWeight: 'bold', color: '#b23a2e' }}>
          残り {timeLeft}秒 / スコア: {score}点
        </span>
      </div>
      <div style={{ textAlign: 'center', fontSize: '0.8em', color: '#706a5a', marginBottom: '8px' }}>{statusMsg}</div>

      {isFinished ? (
        <div style={{ textAlign: 'center', padding: '16px 0' }}>
          <div style={{ fontSize: '1.3em', fontWeight: 'bold', color: '#1b2a4a', marginBottom: '10px' }}>
            最終スコア: {score} 点！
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
function JustStopGame() {
  const [running, setRunning] = useState<boolean>(true);
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [bestDiff, setBestDiff] = useState<number | null>(null);
  const startRef = useRef<number>(Date.now());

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
    } else {
      setElapsedMs(0);
      setRunning(true);
    }
  };

  const currentSec = (elapsedMs / 1000).toFixed(2);
  const diffMs = Math.abs(elapsedMs - 1000);
  const rank =
    diffMs <= 10
      ? '神業！誤差 ±0.01秒以内！'
      : diffMs <= 30
      ? '超人レベル！ほぼジャスト！'
      : diffMs <= 80
      ? '惜しい！あと少し！'
      : 'ズレすぎ！もう一度挑戦しよう';

  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <strong style={{ color: '#1b2a4a', fontSize: '0.9em' }}>限界ジャスト目押し（目標: 1.00 秒）</strong>
        <span style={{ fontSize: '0.8em', color: '#706a5a' }}>
          自己ベスト誤差: {bestDiff !== null ? `±${(bestDiff / 1000).toFixed(2)}秒` : '-'}
        </span>
      </div>

      <div style={{ fontSize: '2.4em', fontWeight: 'bold', color: running ? '#1b2a4a' : diffMs <= 30 ? '#b23a2e' : '#333', margin: '10px 0' }}>
        {running && elapsedMs > 550 ? '?.?? 秒' : `${currentSec} 秒`}
      </div>
      <div style={{ fontSize: '0.8em', color: '#706a5a', marginBottom: '12px' }}>
        {running ? '0.55秒を過ぎると表示が隠れる！体内時計で 1.00秒 を狙え！' : `${rank}（誤差 ${(diffMs / 1000).toFixed(2)}秒）`}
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

function FastSortingGame() {
  const [current, setCurrent] = useState(() => SORT_ITEMS[Math.floor(Math.random() * SORT_ITEMS.length)]);
  const [combo, setCombo] = useState<number>(0);
  const [maxCombo, setMaxCombo] = useState<number>(0);
  const [timeLeftMs, setTimeLeftMs] = useState<number>(900);
  const [isGameOver, setIsGameOver] = useState<boolean>(false);
  const [msg, setMsg] = useState<string>('0.9秒以内に「国内」か「海外」へ仕分けろ！');

  useEffect(() => {
    if (isGameOver) return;
    setTimeLeftMs(900);
    const start = Date.now();
    const timer = window.setInterval(() => {
      const remain = Math.max(0, 900 - (Date.now() - start));
      setTimeLeftMs(remain);
      if (remain <= 0) {
        window.clearInterval(timer);
        setIsGameOver(true);
        setMsg('時間切れ！仕分けスピードが追いつかなかった…');
      }
    }, 16);
    return () => window.clearInterval(timer);
  }, [combo, isGameOver]);

  const answer = (choice: 'domestic' | 'overseas') => {
    if (isGameOver) return;
    if (choice === current.type) {
      const nextCombo = combo + 1;
      setCombo(nextCombo);
      if (nextCombo > maxCombo) setMaxCombo(nextCombo);
      setCurrent(SORT_ITEMS[Math.floor(Math.random() * SORT_ITEMS.length)]);
      setMsg(`正解！ ${nextCombo} 連続コンボ！`);
    } else {
      setIsGameOver(true);
      setMsg(`ミス！ ${current.name} は「${current.type === 'domestic' ? '国内' : '海外'}」サイトです`);
    }
  };

  const reset = () => {
    setCombo(0);
    setIsGameOver(false);
    setCurrent(SORT_ITEMS[Math.floor(Math.random() * SORT_ITEMS.length)]);
    setMsg('0.9秒以内に「国内」か「海外」へ仕分けろ！');
  };

  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
        <strong style={{ color: '#1b2a4a', fontSize: '0.9em' }}>高速サイト仕分け（{combo} コンボ）</strong>
        <span style={{ fontSize: '0.8em', color: '#706a5a' }}>最大コンボ: {maxCombo}</span>
      </div>

      {!isGameOver && (
        <div style={{ width: '100%', height: '6px', background: '#eee', borderRadius: '4px', overflow: 'hidden', marginBottom: '8px' }}>
          <div style={{ width: `${(timeLeftMs / 900) * 100}%`, height: '100%', background: '#b23a2e' }} />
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
          即リトライ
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
// 5. 瞬間暗算フラッシュ（0.6秒記憶＆4択）
// ==========================================
function FlashMentalMathGame() {
  const [nums, setNums] = useState<number[]>([]);
  const [options, setOptions] = useState<number[]>([]);
  const [phase, setPhase] = useState<'flash' | 'answer' | 'result'>('flash');
  const [streak, setStreak] = useState<number>(0);
  const [feedback, setFeedback] = useState<string>('');

  const startRound = () => {
    const a = Math.floor(Math.random() * 25) + 5;
    const b = Math.floor(Math.random() * 25) + 5;
    const c = Math.floor(Math.random() * 25) + 5;
    const sum = a + b + c;
    const wrongSet = new Set<number>();
    while (wrongSet.size < 3) {
      const offset = (Math.floor(Math.random() * 7) - 3) * (Math.random() < 0.5 ? 1 : 2);
      if (offset !== 0 && sum + offset > 0) {
        wrongSet.add(sum + offset);
      }
    }
    setNums([a, b, c]);
    setOptions([sum, ...Array.from(wrongSet)].sort(() => Math.random() - 0.5));
    setPhase('flash');
    setFeedback('');
  };

  useEffect(() => {
    startRound();
  }, []);

  useEffect(() => {
    if (phase !== 'flash') return;
    const timer = window.setTimeout(() => {
      setPhase('answer');
    }, 600);
    return () => window.clearTimeout(timer);
  }, [phase, nums]);

  const correctSum = nums.reduce((acc, v) => acc + v, 0);

  const chooseAnswer = (val: number) => {
    if (phase !== 'answer') return;
    setPhase('result');
    if (val === correctSum) {
      setStreak((s) => s + 1);
      setFeedback(`正解！ ${nums.join(' + ')} = ${correctSum}`);
    } else {
      setStreak(0);
      setFeedback(`不正解… 正解は ${nums.join(' + ')} = ${correctSum} でした`);
    }
  };

  return (
    <div style={{ textAlign: 'center' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <strong style={{ color: '#1b2a4a', fontSize: '0.9em' }}>瞬間暗算フラッシュ（0.6秒記憶）</strong>
        <span style={{ fontSize: '0.8em', color: '#706a5a' }}>連続正解: {streak}</span>
      </div>

      {phase === 'flash' ? (
        <div style={{ fontSize: '1.8em', fontWeight: 'bold', color: '#b23a2e', padding: '16px 0' }}>
          {nums.join('   +   ')}
        </div>
      ) : phase === 'answer' ? (
        <div>
          <div style={{ fontSize: '0.85em', color: '#706a5a', marginBottom: '10px' }}>さっきの3つの数字の合計は？</div>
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
          <div style={{ fontSize: '0.95em', fontWeight: 'bold', color: feedback.startsWith('正解') ? '#2d6a2d' : '#b23a2e', margin: '10px 0' }}>
            {feedback}
          </div>
          <button
            type="button"
            onClick={startRound}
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
// ミニゲーム切り替えコンテナ
// ==========================================
type MiniGameId = 'battle' | 'whack' | 'just' | 'sort' | 'flash';

const GAME_TABS: { id: MiniGameId; label: string }[] = [
  { id: 'battle', label: '0.85秒バトル' },
  { id: 'whack', label: '転売ヤー叩き' },
  { id: 'just', label: '1.00秒目押し' },
  { id: 'sort', label: '高速仕分け' },
  { id: 'flash', label: '瞬間暗算' }
];

function WaitingMiniGameHub() {
  const [selectedGame, setSelectedGame] = useState<MiniGameId>('battle');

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
      {/* ゲーム切り替えタブ */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', borderBottom: '1px solid #ddd', paddingBottom: '10px', marginBottom: '12px' }}>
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

      {selectedGame === 'battle' && <NumberGateBattleGame />}
      {selectedGame === 'whack' && <ResellerWhackGame />}
      {selectedGame === 'just' && <JustStopGame />}
      {selectedGame === 'sort' && <FastSortingGame />}
      {selectedGame === 'flash' && <FlashMentalMathGame />}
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
  };

  const handleMarketCheck = async () => {
    if (!keyword.trim()) return;
    setMarketLoading(true);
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
        <button onClick={() => navigate('/mypage')} style={{ background: 'none', border: 'none', color: '#0066cc', cursor: 'pointer' }}>マイページ</button>
        <button onClick={() => navigate('/help')} style={{ background: 'none', border: 'none', color: '#0066cc', cursor: 'pointer' }}>ヘルプ</button>
        <button onClick={handleLogout} style={{ background: '#f44336', color: 'white', border: 'none', padding: '5px 10px', borderRadius: '4px', cursor: 'pointer' }}>ログアウト</button>
      </nav>

      <h1>商品を探す</h1>
      {exchangeRate && (
        <div style={{ fontSize: '0.85em', color: '#706a5a', marginBottom: '16px' }}>
          参考為替レート: 1ドル ≒ {exchangeRate}円 (送料・関税別)
        </div>
      )}

      <form onSubmit={handleSearch} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '20px' }}>
        <input
          type="text"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
          placeholder="例: ナイキの限定スニーカーが欲しい"
          style={{ flex: '1', minWidth: '250px', padding: '10px', fontSize: '1em', border: '1px solid #ccc', borderRadius: '4px' }}
        />
        <button type="submit" style={{ padding: '10px 20px', background: '#333', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>検索</button>
        <button type="button" onClick={handleMarketCheck} disabled={marketLoading} style={{ padding: '10px 20px', background: '#b23a2e', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
          {marketLoading ? '調査中…' : '相場'}
        </button>
        <button type="button" onClick={() => { setKeyword(''); setHasSearched(false); setMarketResult(null); }} style={{ padding: '10px 20px', background: 'none', border: '1px solid #333', borderRadius: '4px', cursor: 'pointer' }}>リセット</button>
      </form>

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
    </div>
  );
}