import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";

// ---------------------------------------------
// Sudoku Types & Utilities
// ---------------------------------------------

type Cell = number; // 0..9 (0 = empty)
type Board = Cell[][]; // 9x9

type Difficulty = "Easy" | "Medium" | "Hard" | "Expert";

type Theme = "kawaii" | "adventure";

// Deep clone a 9x9 board
const cloneBoard = (b: Board): Board => b.map((row) => [...row]);

const range9 = [...Array(9).keys()];

function emptyBoard(): Board {
  return Array.from({ length: 9 }, () => Array<Cell>(9).fill(0));
}

// Check if placing num at (r,c) is valid for current partial board
function isSafe(board: Board, r: number, c: number, num: number): boolean {
  // Row and column
  for (let i = 0; i < 9; i++) {
    if (board[r][i] === num) return false;
    if (board[i][c] === num) return false;
  }
  // Subgrid 3x3
  const r0 = Math.floor(r / 3) * 3;
  const c0 = Math.floor(c / 3) * 3;
  for (let dr = 0; dr < 3; dr++) {
    for (let dc = 0; dc < 3; dc++) {
      if (board[r0 + dr][c0 + dc] === num) return false;
    }
  }
  return true;
}

// Backtracking solver (returns true if solved in-place)
function solve(board: Board): boolean {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c] === 0) {
        const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
        for (const num of nums) {
          if (isSafe(board, r, c, num)) {
            board[r][c] = num;
            if (solve(board)) return true;
            board[r][c] = 0;
          }
        }
        return false; // No valid number
      }
    }
  }
  return true; // No empty cells -> solved
}

// Create a full, valid solved grid
function createSolvedBoard(): Board {
  const b = emptyBoard();
  // Seed diagonal 3x3 boxes to speed up solving
  for (let box = 0; box < 3; box++) {
    const nums = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const r0 = box * 3;
    const c0 = box * 3;
    let k = 0;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        b[r0 + r][c0 + c] = nums[k++];
      }
    }
  }
  solve(b);
  return b;
}

// Remove cells to create a puzzle. We keep symmetry for aesthetics.
function makePuzzle(solved: Board, difficulty: Difficulty): Board {
  const holesByDifficulty: Record<Difficulty, number> = {
    Easy: 40,
    Medium: 50,
    Hard: 56,
    Expert: 60,
  };
  const holes = holesByDifficulty[difficulty];
  const puzzle = cloneBoard(solved);
  let removed = 0;
  const coords = shuffle(
    range9.flatMap((r) => range9.map((c) => ({ r, c })))
  );
  for (const { r, c } of coords) {
    if (removed >= holes) break;
    const rc = 8 - r;
    const cc = 8 - c; // symmetrical counterpart
    if (puzzle[r][c] === 0) continue;
    const backup1 = puzzle[r][c];
    const backup2 = puzzle[rc][cc];
    puzzle[r][c] = 0;
    puzzle[rc][cc] = 0;
    removed += r === rc && c === cc ? 1 : 2;
  }
  return puzzle;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---------------------------------------------
// Scoring / Persistence
// ---------------------------------------------

const AUTOSAVE_KEY = "sudoku_autosave_v1";
const SAVES_KEY = "sudoku_saves_v1";
const STATS_KEY = "sudoku_stats_v1";

interface SaveState {
  timestamp: number;
  difficulty: Difficulty;
  theme: Theme;
  board: Board;
  solution: Board;
  givens: boolean[][]; // which cells were original givens
  timeSeconds: number;
  mistakes: number;
  hints: number;
}

interface StatsState {
  wins: number;
  losses: number;
  bestTimeSeconds: number | null;
}

function loadStats(): StatsState {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) return { wins: 0, losses: 0, bestTimeSeconds: null };
    const parsed = JSON.parse(raw) as StatsState;
    return {
      wins: parsed.wins ?? 0,
      losses: parsed.losses ?? 0,
      bestTimeSeconds: parsed.bestTimeSeconds ?? null,
    };
  } catch {
    return { wins: 0, losses: 0, bestTimeSeconds: null };
  }
}

function saveStats(s: StatsState) {
  localStorage.setItem(STATS_KEY, JSON.stringify(s));
}

// ---------------------------------------------
// WebAudio: Beep SFX (error/success/complete)
// ---------------------------------------------

function useBeep() {
  const ctxRef = useRef<AudioContext | null>(null);

  const ensure = () => {
    if (!ctxRef.current) ctxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    return ctxRef.current!;
  };

  const play = useCallback((freq: number, duration = 0.08) => {
    const ctx = ensure();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.value = freq;
    gain.gain.value = 0.04; // quiet
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }, []);

  return {
    error: () => play(220),
    success: () => play(660),
    complete: () => {
      // little arpeggio
      play(523.25, 0.1);
      setTimeout(() => play(659.25, 0.1), 120);
      setTimeout(() => play(783.99, 0.14), 240);
    },
  };
}

// ---------------------------------------------
// UI Helpers
// ---------------------------------------------

function classNames(...xs: Array<string | false | null | undefined>): string {
  return xs.filter(Boolean).join(" ");
}

function formatTime(secs: number): string {
  const m = Math.floor(secs / 60)
    .toString()
    .padStart(2, "0");
  const s = (secs % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

// ---------------------------------------------
// Main Component
// ---------------------------------------------

export default function SudokuApp() {
  // Theme & difficulty
  const [theme, setTheme] = useState<Theme>((localStorage.getItem("sudoku_theme") as Theme) || "kawaii");
  const [difficulty, setDifficulty] = useState<Difficulty>((localStorage.getItem("sudoku_diff") as Difficulty) || "Easy");

  // Game state
  const [board, setBoard] = useState<Board>(() => emptyBoard());
  const [solution, setSolution] = useState<Board>(() => emptyBoard());
  const [givens, setGivens] = useState<boolean[][]>(() => Array.from({ length: 9 }, () => Array(9).fill(false)));
  const [selected, setSelected] = useState<{ r: number; c: number } | null>(null);
  const [timeSeconds, setTimeSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [hints, setHints] = useState(0);

  const [showSaves, setShowSaves] = useState(false);
  const [saves, setSaves] = useState<SaveState[]>(() => {
    try {
      const raw = localStorage.getItem(SAVES_KEY);
      return raw ? (JSON.parse(raw) as SaveState[]) : [];
    } catch {
      return [];
    }
  });

  const [stats, setStats] = useState<StatsState>(() => loadStats());

  const beeps = useBeep();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [musicOn, setMusicOn] = useState(false);
  const [musicSrc, setMusicSrc] = useState<string | undefined>(() => {
    // Attempt to use attached music if accessible in this environment
    return "/mnt/data/02. Determination - Father's Message.flac"; // Fallback to user-provided file path
  });

  // Derived score: 1000 - time - 10*mistakes - 20*hints (hint counts as 2 mistakes)
  const score = Math.max(0, 1000 - timeSeconds - mistakes * 10 - hints * 20);

  // Timer
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setTimeSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [running]);

  // Autosave every 30s
  useEffect(() => {
    const id = setInterval(() => doAutosave(), 30000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, solution, givens, timeSeconds, mistakes, hints, difficulty, theme]);

  function doAutosave() {
    const save: SaveState = {
      timestamp: Date.now(),
      difficulty,
      theme,
      board,
      solution,
      givens,
      timeSeconds,
      mistakes,
      hints,
    };
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(save));
  }

  function doManualSave() {
    const save: SaveState = {
      timestamp: Date.now(),
      difficulty,
      theme,
      board,
      solution,
      givens,
      timeSeconds,
      mistakes,
      hints,
    };
    const next = [save, ...saves].slice(0, 20);
    setSaves(next);
    localStorage.setItem(SAVES_KEY, JSON.stringify(next));
  }

  function loadFromSave(s: SaveState) {
    setDifficulty(s.difficulty);
    setTheme(s.theme);
    setBoard(cloneBoard(s.board));
    setSolution(cloneBoard(s.solution));
    setGivens(s.givens.map((r) => [...r]));
    setTimeSeconds(s.timeSeconds);
    setMistakes(s.mistakes);
    setHints(s.hints);
    setRunning(true);
  }

  // New puzzle
  const newGame = useCallback(
    (d: Difficulty = difficulty) => {
      const solved = createSolvedBoard();
      const puzzle = makePuzzle(solved, d);
      const givenFlags = puzzle.map((row) => row.map((v) => v !== 0));
      setBoard(puzzle);
      setSolution(solved);
      setGivens(givenFlags);
      setSelected(null);
      setTimeSeconds(0);
      setMistakes(0);
      setHints(0);
      setRunning(true);
      localStorage.setItem("sudoku_diff", d);
    },
    [difficulty]
  );

  useEffect(() => {
    // Try to restore from autosave if present
    try {
      const raw = localStorage.getItem(AUTOSAVE_KEY);
      if (raw) {
        const s = JSON.parse(raw) as SaveState;
        loadFromSave(s);
        return;
      }
    } catch {}
    newGame(difficulty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Input handlers
  const placeNumber = (n: number) => {
    if (!selected) return;
    const { r, c } = selected;
    if (givens[r][c]) return; // cannot change givens

    // If number is 0 -> erase
    if (n === 0) {
      setBoard((b) => {
        const next = cloneBoard(b);
        next[r][c] = 0;
        return next;
      });
      return;
    }

    if (solution[r][c] === n) {
      setBoard((b) => {
        const next = cloneBoard(b);
        next[r][c] = n;
        return next;
      });
      beeps.success();
    } else {
      setMistakes((m) => m + 1);
      beeps.error();
    }
  };

  // Check completion
  useEffect(() => {
    if (!running) return;
    const done = board.every((row, r) => row.every((v, c) => v !== 0 && v === solution[r][c]));
    if (done) {
      setRunning(false);
      beeps.complete();
      const newStats: StatsState = { ...stats, wins: stats.wins + 1 };
      if (newStats.bestTimeSeconds == null || timeSeconds < newStats.bestTimeSeconds) {
        newStats.bestTimeSeconds = timeSeconds;
      }
      setStats(newStats);
      saveStats(newStats);
    }
  }, [board, running, solution, stats, timeSeconds, beeps]);

  // Keyboard controls
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!selected) return;
      const { r, c } = selected;
      if (e.key >= "1" && e.key <= "9") {
        placeNumber(parseInt(e.key, 10));
      } else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") {
        placeNumber(0);
      } else if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
        e.preventDefault();
        const move: Record<string, [number, number]> = {
          ArrowUp: [-1, 0],
          ArrowDown: [1, 0],
          ArrowLeft: [0, -1],
          ArrowRight: [0, 1],
        };
        const [dr, dc] = move[e.key];
        const nr = Math.max(0, Math.min(8, r + dr));
        const nc = Math.max(0, Math.min(8, c + dc));
        setSelected({ r: nr, c: nc });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected]);

  // Hint: fill random empty cell
  const giveHint = () => {
    const empties: Array<{ r: number; c: number }> = [];
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if (board[r][c] === 0) empties.push({ r, c });
    if (!empties.length) return;
    const { r, c } = empties[Math.floor(Math.random() * empties.length)];
    setBoard((b) => {
      const next = cloneBoard(b);
      next[r][c] = solution[r][c];
      return next;
    });
    setHints((h) => h + 1);
  };

  // Music control
  const toggleMusic = async () => {
    try {
      if (!audioRef.current) return;
      if (!musicOn) {
        await audioRef.current.play();
        setMusicOn(true);
      } else {
        audioRef.current.pause();
        setMusicOn(false);
      }
    } catch (e) {
      console.warn("Music could not autoplay. User gesture required.", e);
    }
  };

  const onMusicFile = (file: File | null) => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setMusicSrc(url);
    setTimeout(() => {
      if (audioRef.current) {
        audioRef.current.load();
      }
    }, 0);
  };

  // Theme persistence
  useEffect(() => {
    localStorage.setItem("sudoku_theme", theme);
  }, [theme]);

  // UI theme styles
  const themeBg = theme === "kawaii"
    ? "bg-gradient-to-br from-pink-100 via-rose-100 to-pink-200"
    : "bg-gradient-to-br from-sky-100 via-blue-100 to-indigo-200";
  const themeAccent = theme === "kawaii" ? "rose" : "blue";

  // ---------------------------------------------
  // Render
  // ---------------------------------------------

  return (
    <div className={classNames("min-h-screen p-3 sm:p-6", themeBg)}>
      {/* Floating theme emojis for atmosphere */}
      <FloatingTheme deco={theme} />

      <div className="max-w-5xl mx-auto">
        <header className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-4">
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-gray-800 drop-shadow">Sudoku — {difficulty}</h1>

          <div className="flex flex-wrap items-center gap-2">
            {/* Difficulty */}
            <select
              className="px-3 py-2 rounded-xl bg-white/80 backdrop-blur shadow border border-gray-200 text-gray-800"
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as Difficulty)}
            >
              {(["Easy", "Medium", "Hard", "Expert"] as Difficulty[]).map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>

            <button
              onClick={() => newGame(difficulty)}
              className="px-3 py-2 rounded-xl shadow bg-white/90 hover:bg-white border border-gray-200 text-gray-900"
              title="Start a new puzzle"
            >
              New Game
            </button>

            {/* Theme toggle */}
            <button
              onClick={() => setTheme((t) => (t === "kawaii" ? "adventure" : "kawaii"))}
              className="px-3 py-2 rounded-xl bg-white/90 hover:bg-white border border-gray-200 shadow text-gray-900"
              title="Toggle theme"
            >
              {theme === "kawaii" ? "🌸 Kawaii" : "🚀 Adventure"}
            </button>

            {/* Save / Load */}
            <button
              onClick={doManualSave}
              className="px-3 py-2 rounded-xl bg-white/90 hover:bg-white border border-gray-200 shadow"
              title="Save to local saves"
            >💾 Save</button>
            <button
              onClick={() => setShowSaves(true)}
              className="px-3 py-2 rounded-xl bg-white/90 hover:bg-white border border-gray-200 shadow"
              title="Open Saved Games"
            >📂 Loads</button>

            {/* Music */}
            <button
              onClick={toggleMusic}
              className="px-3 py-2 rounded-xl bg-white/90 hover:bg-white border border-gray-200 shadow"
              title="Toggle background music"
            >{musicOn ? "⏸️ Music" : "▶️ Music"}</button>

            <label className="px-3 py-2 rounded-xl bg-white/90 hover:bg-white border border-gray-200 shadow cursor-pointer">
              📥 Upload Music
              <input type="file" accept="audio/*" className="hidden" onChange={(e) => onMusicFile(e.target.files?.[0] ?? null)} />
            </label>
          </div>
        </header>

        {/* Stats & HUD */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-4">
          <HUDItem label="Time" value={formatTime(timeSeconds)} />
          <HUDItem label="Score" value={String(score)} />
          <HUDItem label="Mistakes" value={String(mistakes)} />
          <HUDItem label="Hints" value={String(hints)} />
        </div>

        {/* Board + Numberpad */}
        <div className="flex flex-col md:flex-row gap-4 items-start">
          <BoardView
            board={board}
            givens={givens}
            selected={selected}
            setSelected={setSelected}
            themeAccent={themeAccent}
          />

          <div className="flex-1 w-full">
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-2">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
                <button
                  key={n}
                  onClick={() => placeNumber(n)}
                  className="py-3 rounded-xl bg-white/90 hover:bg-white border border-gray-200 shadow text-lg font-semibold"
                >{n}</button>
              ))}
              <button onClick={() => placeNumber(0)} className="py-3 rounded-xl bg-white/90 hover:bg-white border border-gray-200 shadow text-lg font-semibold">⌫ Erase</button>
              <button onClick={giveHint} className="py-3 rounded-xl bg-white/90 hover:bg-white border border-gray-200 shadow text-lg font-semibold">💡 Hint (-20)</button>
              <button onClick={() => setRunning((r) => !r)} className="py-3 rounded-xl bg-white/90 hover:bg-white border border-gray-200 shadow text-lg font-semibold">{running ? "⏸️ Pause" : "▶️ Resume"}</button>
              <button onClick={() => loadAutosaveOrReset()} className="py-3 rounded-xl bg-white/90 hover:bg-white border border-gray-200 shadow text-lg font-semibold">↺ Reset</button>
            </div>

            {/* Lifetime Stats */}
            <div className="mt-4 grid grid-cols-3 gap-2">
              <HUDItem label="Wins" value={String(stats.wins)} />
              <HUDItem label="Losses" value={String(stats.losses)} />
              <HUDItem label="Best Time" value={stats.bestTimeSeconds == null ? "—" : formatTime(stats.bestTimeSeconds)} />
            </div>
          </div>
        </div>
      </div>

      {/* Audio element (background music) */}
      <audio ref={audioRef} src={musicSrc} loop preload="auto" />

      {showSaves && (
        <SavesModal
          saves={saves}
          onClose={() => setShowSaves(false)}
          onLoad={(s) => {
            loadFromSave(s);
            setShowSaves(false);
          }}
          onDelete={(idx) => {
            const next = saves.filter((_, i) => i !== idx);
            setSaves(next);
            localStorage.setItem(SAVES_KEY, JSON.stringify(next));
          }}
        />
      )}
    </div>
  );

  function loadAutosaveOrReset() {
    try {
      const raw = localStorage.getItem(AUTOSAVE_KEY);
      if (raw) {
        const s = JSON.parse(raw) as SaveState;
        loadFromSave(s);
        setStats((st) => ({ ...st, losses: st.losses + 1 }));
        saveStats({ ...stats, losses: stats.losses + 1 });
        return;
      }
    } catch {}
    // If no autosave, just restart same difficulty
    newGame(difficulty);
  }
}

// ---------------------------------------------
// Components
// ---------------------------------------------

function HUDItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white/90 backdrop-blur border border-gray-200 shadow p-3 text-center">
      <div className="text-xs uppercase tracking-wide text-gray-500">{label}</div>
      <div className="text-xl font-bold text-gray-800">{value}</div>
    </div>
  );
}

function BoardView({
  board,
  givens,
  selected,
  setSelected,
  themeAccent,
}: {
  board: Board;
  givens: boolean[][];
  selected: { r: number; c: number } | null;
  setSelected: (x: { r: number; c: number } | null) => void;
  themeAccent: string;
}) {
  const isSelected = (r: number, c: number) => selected && selected.r === r && selected.c === c;

  return (
    <div className="select-none">
      <div className="grid grid-cols-9 bg-gray-300 rounded-2xl overflow-hidden shadow-xl">
        {range9.map((r) => (
          <React.Fragment key={r}>
            {range9.map((c) => {
              const v = board[r][c];
              const given = givens[r][c];
              return (
                <button
                  key={`${r}-${c}`}
                  onClick={() => setSelected({ r, c })}
                  className={classNames(
                    "aspect-square w-10 sm:w-14 md:w-16 flex items-center justify-center text-lg sm:text-xl md:text-2xl font-semibold",
                    "bg-white",
                    given ? "text-gray-800" : "text-gray-600",
                    // Thick 3x3 borders
                    r % 3 === 0 ? "border-t-4" : "border-t",
                    c % 3 === 0 ? "border-l-4" : "border-l",
                    r === 8 ? "border-b-4" : "border-b",
                    c === 8 ? "border-r-4" : "border-r",
                    "border-gray-300 hover:bg-gray-50",
                    isSelected(r, c) && `ring-2 ring-${themeAccent}-400 z-10`
                  )}
                >
                  {v !== 0 ? v : ""}
                </button>
              );
            })}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

function SavesModal({
  saves,
  onClose,
  onLoad,
  onDelete,
}: {
  saves: SaveState[];
  onClose: () => void;
  onLoad: (s: SaveState) => void;
  onDelete: (idx: number) => void;
}) {
  return (
    <div className="fixed inset-0 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl p-4">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xl font-bold">Saved Games</h2>
          <button onClick={onClose} className="px-3 py-1 rounded-lg bg-gray-100 hover:bg-gray-200">✕</button>
        </div>
        {saves.length === 0 ? (
          <div className="text-gray-600">No saves yet. Use <b>💾 Save</b> to create one.</div>
        ) : (
          <div className="max-h-[60vh] overflow-y-auto space-y-2">
            {saves.map((s, i) => (
              <div key={i} className="flex items-center justify-between p-3 rounded-xl border border-gray-200 bg-gray-50">
                <div>
                  <div className="font-semibold">{new Date(s.timestamp).toLocaleString()}</div>
                  <div className="text-sm text-gray-600">{s.difficulty} • {formatTime(s.timeSeconds)} • Mistakes {s.mistakes} • Hints {s.hints}</div>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => onLoad(s)} className="px-3 py-1 rounded-lg bg-white border border-gray-200 shadow">Load</button>
                  <button onClick={() => onDelete(i)} className="px-3 py-1 rounded-lg bg-white border border-gray-200 shadow">Delete</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function FloatingTheme({ deco }: { deco: Theme }) {
  const items = useMemo(() => {
    return deco === "kawaii"
      ? ["🌸", "🎀", "💖", "🧸", "🍰", "✨", "🐱"]
      : ["🚀", "🎮", "⚡", "🛰️", "🧭", "🧩", "🛡️"];
  }, [deco]);

  // Create 10 floating emojis
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 overflow-hidden">
      {Array.from({ length: 10 }).map((_, i) => (
        <span
          key={i}
          className="absolute text-2xl opacity-20 animate-[float_10s_linear_infinite]"
          style={{
            top: `${Math.random() * 100}%`,
            left: `${Math.random() * 100}%`,
            animationDelay: `${(Math.random() * 10).toFixed(2)}s`,
          }}
        >
          {items[i % items.length]}
        </span>
      ))}
      <style>{`
        @keyframes float {
          0% { transform: translateY(0px); }
          50% { transform: translateY(-20px); }
          100% { transform: translateY(0px); }
        }
      `}</style>
    </div>
  );
}
