import React, { useCallback, useEffect, useState } from 'react';
import { Flag, Gamepad2, Minimize2, RotateCcw, X } from 'lucide-react';

type ArcadeGameId = '2048' | 'mines' | 'snake';

interface MiniArcadeOverlayProps {
  turnAlertText?: string | null;
}

// ---------------- 2048 ----------------
function createEmpty2048(): number[][] {
  return Array.from({ length: 4 }, () => [0, 0, 0, 0]);
}

function spawn2048(board: number[][]): number[][] {
  const empty: Array<[number, number]> = [];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      if (board[r][c] === 0) empty.push([r, c]);
    }
  }
  if (empty.length === 0) return board;
  const [r, c] = empty[Math.floor(Math.random() * empty.length)];
  const next = board.map((row) => [...row]);
  next[r][c] = Math.random() < 0.9 ? 2 : 4;
  return next;
}

function init2048(): number[][] {
  return spawn2048(spawn2048(createEmpty2048()));
}

function slideLineLeft(line: number[]): { next: number[]; gained: number } {
  const nonZero = line.filter((v) => v !== 0);
  const out: number[] = [];
  let gained = 0;
  for (let i = 0; i < nonZero.length; i += 1) {
    if (i + 1 < nonZero.length && nonZero[i] === nonZero[i + 1]) {
      const merged = nonZero[i] * 2;
      out.push(merged);
      gained += merged;
      i += 1;
    } else {
      out.push(nonZero[i]);
    }
  }
  while (out.length < 4) out.push(0);
  return { next: out, gained };
}

function move2048(
  board: number[][],
  dir: 'left' | 'right' | 'up' | 'down'
): { board: number[][]; gained: number; moved: boolean } {
  let next = createEmpty2048();
  let gained = 0;
  let moved = false;

  for (let i = 0; i < 4; i += 1) {
    const line: number[] = [];
    for (let j = 0; j < 4; j += 1) {
      if (dir === 'left') line.push(board[i][j]);
      else if (dir === 'right') line.push(board[i][3 - j]);
      else if (dir === 'up') line.push(board[j][i]);
      else line.push(board[3 - j][i]);
    }
    const res = slideLineLeft(line);
    gained += res.gained;
    for (let j = 0; j < 4; j += 1) {
      if (res.next[j] !== line[j]) moved = true;
      if (dir === 'left') next[i][j] = res.next[j];
      else if (dir === 'right') next[i][3 - j] = res.next[j];
      else if (dir === 'up') next[j][i] = res.next[j];
      else next[3 - j][i] = res.next[j];
    }
  }

  if (moved) next = spawn2048(next);
  return { board: next, gained, moved };
}

const TILE_COLORS: Record<number, { bg: string; fg: string }> = {
  0: { bg: 'rgba(255,255,255,0.04)', fg: 'transparent' },
  2: { bg: '#334155', fg: '#f8fafc' },
  4: { bg: '#475569', fg: '#f8fafc' },
  8: { bg: '#b45309', fg: '#fffbeb' },
  16: { bg: '#d97706', fg: '#fffbeb' },
  32: { bg: '#ea580c', fg: '#fff7ed' },
  64: { bg: '#dc2626', fg: '#fef2f2' },
  128: { bg: '#eab308', fg: '#1e293b' },
  256: { bg: '#ca8a04', fg: '#fffbeb' },
  512: { bg: '#16a34a', fg: '#f0fdf4' },
  1024: { bg: '#0d9488', fg: '#f0fdfa' },
  2048: { bg: '#9333ea', fg: '#faf5ff' },
};

const Game2048: React.FC = () => {
  const [board, setBoard] = useState<number[][]>(() => init2048());
  const [score, setScore] = useState(0);

  const step = useCallback((dir: 'left' | 'right' | 'up' | 'down') => {
    setBoard((prev) => {
      const res = move2048(prev, dir);
      if (res.gained > 0) setScore((s) => s + res.gained);
      return res.moved ? res.board : prev;
    });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        step('left');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        step('right');
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        step('up');
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        step('down');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [step]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 12.5, fontWeight: 700 }}>
          Счёт: <span style={{ color: '#fbbf24' }}>{score}</span>
        </span>
        <button
          type="button"
          className="btn btn-outline"
          style={{ padding: '4px 8px', fontSize: 11.5 }}
          onClick={() => {
            setBoard(init2048());
            setScore(0);
          }}
        >
          <RotateCcw size={12} /> Заново
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(4, 1fr)',
          gap: 6,
          background: 'rgba(0,0,0,0.28)',
          padding: 6,
          borderRadius: 10,
        }}
      >
        {board.flat().map((val, idx) => {
          const style = TILE_COLORS[val] ?? { bg: '#7c3aed', fg: '#ffffff' };
          return (
            <div
              key={idx}
              style={{
                height: 54,
                borderRadius: 7,
                background: style.bg,
                color: style.fg,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontWeight: 800,
                fontSize: val >= 1024 ? 14 : val >= 128 ? 16 : 18,
              }}
            >
              {val > 0 ? val : ''}
            </div>
          );
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
        <button type="button" className="btn btn-outline" style={{ padding: '5px' }} onClick={() => step('left')}>
          ←
        </button>
        <button type="button" className="btn btn-outline" style={{ padding: '5px' }} onClick={() => step('up')}>
          ↑
        </button>
        <button type="button" className="btn btn-outline" style={{ padding: '5px' }} onClick={() => step('down')}>
          ↓
        </button>
        <button type="button" className="btn btn-outline" style={{ padding: '5px' }} onClick={() => step('right')}>
          →
        </button>
      </div>
    </div>
  );
};

// ---------------- Minesweeper ----------------
interface MineCell {
  mine: boolean;
  open: boolean;
  flag: boolean;
  adj: number;
}

const MINE_SIZE = 8;
const MINE_COUNT = 10;

function createMineBoard(): MineCell[][] {
  const grid: MineCell[][] = Array.from({ length: MINE_SIZE }, () =>
    Array.from({ length: MINE_SIZE }, () => ({ mine: false, open: false, flag: false, adj: 0 }))
  );
  let placed = 0;
  while (placed < MINE_COUNT) {
    const r = Math.floor(Math.random() * MINE_SIZE);
    const c = Math.floor(Math.random() * MINE_SIZE);
    if (!grid[r][c].mine) {
      grid[r][c].mine = true;
      placed += 1;
    }
  }
  for (let r = 0; r < MINE_SIZE; r += 1) {
    for (let c = 0; c < MINE_SIZE; c += 1) {
      if (grid[r][c].mine) continue;
      let count = 0;
      for (let dr = -1; dr <= 1; dr += 1) {
        for (let dc = -1; dc <= 1; dc += 1) {
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < MINE_SIZE && nc >= 0 && nc < MINE_SIZE && grid[nr][nc].mine) {
            count += 1;
          }
        }
      }
      grid[r][c].adj = count;
    }
  }
  return grid;
}

const MinesweeperGame: React.FC = () => {
  const [grid, setGrid] = useState<MineCell[][]>(() => createMineBoard());
  const [flagMode, setFlagMode] = useState(false);
  const [status, setStatus] = useState<'playing' | 'won' | 'lost'>('playing');

  const revealCell = (r: number, c: number) => {
    if (status !== 'playing') return;
    setGrid((prev) => {
      const next = prev.map((row) => row.map((cell) => ({ ...cell })));
      const cell = next[r][c];
      if (cell.open) return prev;

      if (flagMode) {
        cell.flag = !cell.flag;
        return next;
      }
      if (cell.flag) return prev;

      if (cell.mine) {
        for (const row of next) {
          for (const item of row) {
            if (item.mine) item.open = true;
          }
        }
        setStatus('lost');
        return next;
      }

      const queue: Array<[number, number]> = [[r, c]];
      while (queue.length > 0) {
        const [cr, cc] = queue.shift()!;
        const cur = next[cr][cc];
        if (cur.open || cur.flag) continue;
        cur.open = true;
        if (cur.adj === 0) {
          for (let dr = -1; dr <= 1; dr += 1) {
            for (let dc = -1; dc <= 1; dc += 1) {
              const nr = cr + dr;
              const nc = cc + dc;
              if (nr >= 0 && nr < MINE_SIZE && nc >= 0 && nc < MINE_SIZE && !next[nr][nc].open) {
                queue.push([nr, nc]);
              }
            }
          }
        }
      }

      const closedSafe = next.flat().filter((item) => !item.mine && !item.open).length;
      if (closedSafe === 0) setStatus('won');
      return next;
    });
  };

  const toggleFlag = (e: React.MouseEvent, r: number, c: number) => {
    e.preventDefault();
    if (status !== 'playing') return;
    setGrid((prev) => {
      if (prev[r][c].open) return prev;
      const next = prev.map((row) => row.map((cell) => ({ ...cell })));
      next[r][c].flag = !next[r][c].flag;
      return next;
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <button
          type="button"
          className={`btn ${flagMode ? 'btn-primary' : 'btn-outline'}`}
          style={{ padding: '4px 8px', fontSize: 11.5 }}
          onClick={() => setFlagMode((v) => !v)}
        >
          <Flag size={12} /> {flagMode ? 'Флажки' : 'Открывать'}
        </button>
        <span style={{ fontSize: 12, fontWeight: 700, color: status === 'won' ? '#34d399' : status === 'lost' ? '#f87171' : 'var(--muted)' }}>
          {status === 'won' ? 'Победа!' : status === 'lost' ? 'Бум!' : `Мин: ${MINE_COUNT}`}
        </span>
        <button
          type="button"
          className="btn btn-outline"
          style={{ padding: '4px 8px', fontSize: 11.5 }}
          onClick={() => {
            setGrid(createMineBoard());
            setStatus('playing');
          }}
        >
          <RotateCcw size={12} />
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${MINE_SIZE}, 1fr)`,
          gap: 3,
          background: 'rgba(0,0,0,0.28)',
          padding: 5,
          borderRadius: 10,
        }}
      >
        {grid.map((row, r) =>
          row.map((cell, c) => (
            <button
              key={`${r}-${c}`}
              type="button"
              onClick={() => revealCell(r, c)}
              onContextMenu={(e) => toggleFlag(e, r, c)}
              style={{
                height: 30,
                borderRadius: 5,
                border: '1px solid rgba(255,255,255,0.08)',
                background: cell.open
                  ? cell.mine
                    ? 'rgba(239, 68, 68, 0.35)'
                    : 'rgba(255,255,255,0.04)'
                  : 'rgba(255,255,255,0.12)',
                color:
                  cell.adj === 1
                    ? '#60a5fa'
                    : cell.adj === 2
                      ? '#34d399'
                      : cell.adj >= 3
                        ? '#f87171'
                        : '#f8fafc',
                fontWeight: 700,
                fontSize: 12,
                cursor: 'pointer',
                padding: 0,
              }}
            >
              {cell.open
                ? cell.mine
                  ? '💣'
                  : cell.adj > 0
                    ? cell.adj
                    : ''
                : cell.flag
                  ? '🚩'
                  : ''}
            </button>
          ))
        )}
      </div>
    </div>
  );
};

// ---------------- Snake ----------------
const SNAKE_GRID = 12;
type Pt = { x: number; y: number };

function randomFood(snake: Pt[]): Pt {
  while (true) {
    const pt = {
      x: Math.floor(Math.random() * SNAKE_GRID),
      y: Math.floor(Math.random() * SNAKE_GRID),
    };
    if (!snake.some((s) => s.x === pt.x && s.y === pt.y)) return pt;
  }
}

const SnakeGame: React.FC = () => {
  const [snake, setSnake] = useState<Pt[]>([
    { x: 5, y: 6 },
    { x: 4, y: 6 },
    { x: 3, y: 6 },
  ]);
  const [dir, setDir] = useState<Pt>({ x: 1, y: 0 });
  const [food, setFood] = useState<Pt>({ x: 9, y: 6 });
  const [dead, setDead] = useState(false);

  const reset = () => {
    const init = [
      { x: 5, y: 6 },
      { x: 4, y: 6 },
      { x: 3, y: 6 },
    ];
    setSnake(init);
    setDir({ x: 1, y: 0 });
    setFood(randomFood(init));
    setDead(false);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowUp' || e.key === 'w') setDir((d) => (d.y === 1 ? d : { x: 0, y: -1 }));
      else if (e.key === 'ArrowDown' || e.key === 's') setDir((d) => (d.y === -1 ? d : { x: 0, y: 1 }));
      else if (e.key === 'ArrowLeft' || e.key === 'a') setDir((d) => (d.x === 1 ? d : { x: -1, y: 0 }));
      else if (e.key === 'ArrowRight' || e.key === 'd') setDir((d) => (d.x === -1 ? d : { x: 1, y: 0 }));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (dead) return;
    const timer = setInterval(() => {
      setSnake((prev) => {
        const head = { x: prev[0].x + dir.x, y: prev[0].y + dir.y };
        if (
          head.x < 0 ||
          head.x >= SNAKE_GRID ||
          head.y < 0 ||
          head.y >= SNAKE_GRID ||
          prev.some((s) => s.x === head.x && s.y === head.y)
        ) {
          setDead(true);
          return prev;
        }
        const ate = head.x === food.x && head.y === food.y;
        const next = ate ? [head, ...prev] : [head, ...prev.slice(0, -1)];
        if (ate) setFood(randomFood(next));
        return next;
      });
    }, 190);
    return () => clearInterval(timer);
  }, [dead, dir, food]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span style={{ fontSize: 12.5, fontWeight: 700 }}>
          Длина: <span style={{ color: '#34d399' }}>{snake.length}</span>
          {dead ? <span style={{ color: '#f87171', marginLeft: 8 }}>Врезались!</span> : null}
        </span>
        <button type="button" className="btn btn-outline" style={{ padding: '4px 8px', fontSize: 11.5 }} onClick={reset}>
          <RotateCcw size={12} /> Заново
        </button>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${SNAKE_GRID}, 1fr)`,
          gap: 2,
          background: 'rgba(0,0,0,0.32)',
          padding: 5,
          borderRadius: 10,
        }}
      >
        {Array.from({ length: SNAKE_GRID * SNAKE_GRID }).map((_, idx) => {
          const x = idx % SNAKE_GRID;
          const y = Math.floor(idx / SNAKE_GRID);
          const isHead = snake[0].x === x && snake[0].y === y;
          const isBody = snake.some((s, i) => i > 0 && s.x === x && s.y === y);
          const isFood = food.x === x && food.y === y;
          return (
            <div
              key={idx}
              style={{
                height: 18,
                borderRadius: 3,
                background: isHead
                  ? '#34d399'
                  : isBody
                    ? '#059669'
                    : isFood
                      ? '#f59e0b'
                      : 'rgba(255,255,255,0.03)',
              }}
            />
          );
        })}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 4 }}>
        <button type="button" className="btn btn-outline" style={{ padding: '5px' }} onClick={() => setDir((d) => (d.x === 1 ? d : { x: -1, y: 0 }))}>
          ←
        </button>
        <button type="button" className="btn btn-outline" style={{ padding: '5px' }} onClick={() => setDir((d) => (d.y === 1 ? d : { x: 0, y: -1 }))}>
          ↑
        </button>
        <button type="button" className="btn btn-outline" style={{ padding: '5px' }} onClick={() => setDir((d) => (d.y === -1 ? d : { x: 0, y: 1 }))}>
          ↓
        </button>
        <button type="button" className="btn btn-outline" style={{ padding: '5px' }} onClick={() => setDir((d) => (d.x === -1 ? d : { x: 1, y: 0 }))}>
          →
        </button>
      </div>
    </div>
  );
};

// ---------------- Floating Overlay ----------------
export const MiniArcadeOverlay: React.FC<MiniArcadeOverlayProps> = ({ turnAlertText }) => {
  const [open, setOpen] = useState(false);
  const [activeGame, setActiveGame] = useState<ArcadeGameId>('2048');

  if (!open) {
    return (
      <button
        type="button"
        className={`btn ${turnAlertText ? 'btn-primary' : 'btn-outline'}`}
        onClick={() => setOpen(true)}
        style={{
          position: 'fixed',
          right: 14,
          bottom: 14,
          zIndex: 55,
          padding: '9px 14px',
          borderRadius: 999,
          boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
          backdropFilter: 'blur(8px)',
        }}
      >
        <Gamepad2 size={16} />
        Мини-игры
        {turnAlertText && (
          <span className="badge badge-amber" style={{ marginLeft: 4, fontSize: 10.5 }}>
            {turnAlertText}
          </span>
        )}
      </button>
    );
  }

  return (
    <div
      className="card"
      style={{
        position: 'fixed',
        right: 12,
        bottom: 12,
        zIndex: 60,
        width: 318,
        maxWidth: 'calc(100vw - 24px)',
        padding: 12,
        boxShadow: '0 16px 40px rgba(0,0,0,0.65)',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 700 }}>
          <Gamepad2 size={15} color="#fbbf24" />
          Мини-аркада
          {turnAlertText && (
            <span className="badge badge-amber" style={{ fontSize: 10 }}>
              {turnAlertText}
            </span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 4 }}>
          <button
            type="button"
            className="btn btn-outline"
            style={{ padding: '4px 6px' }}
            title="Свернуть"
            onClick={() => setOpen(false)}
          >
            <Minimize2 size={13} />
          </button>
          <button
            type="button"
            className="btn btn-outline"
            style={{ padding: '4px 6px' }}
            title="Закрыть"
            onClick={() => setOpen(false)}
          >
            <X size={13} />
          </button>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 4 }}>
        {(
          [
            { id: '2048', label: '2048' },
            { id: 'mines', label: 'Сапёр' },
            { id: 'snake', label: 'Змейка' },
          ] as const
        ).map((g) => (
          <button
            key={g.id}
            type="button"
            className={`btn ${activeGame === g.id ? 'btn-primary' : 'btn-outline'}`}
            style={{ flex: 1, padding: '5px 6px', fontSize: 12 }}
            onClick={() => setActiveGame(g.id)}
          >
            {g.label}
          </button>
        ))}
      </div>

      {activeGame === '2048' && <Game2048 />}
      {activeGame === 'mines' && <MinesweeperGame />}
      {activeGame === 'snake' && <SnakeGame />}
    </div>
  );
};
