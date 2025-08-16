/*
 * Sudoku React game component.
 *
 * This file is based off of the original component provided by the user and includes
 * a self‑contained Sudoku implementation with themes, scoring, timer, hints, autosave,
 * and optional music playback. It has been modified to remove a hard‑coded music path
 * and to use a precomputed Tailwind ring class so that the generated class names are
 * predictable in production builds.
 */

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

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

// Solve the Sudoku (backtracking). Mutates board in place.
function solveSudoku(board: Board): boolean {
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if (board[r][c] === 0) {
        for (let num = 1; num <= 9; num++) {
          if (isSafe(board, r, c, num)) {
            board[r][c] = num;
            if (solveSudoku(board)) return true;
            board[r][c] = 0;
          }
        }
        return false;
      }
    }
  }
  return true;
}

// Check if the Sudoku board is valid (no conflicts)
function isValidBoard(board: Board): boolean {
  // Check rows and columns
  for (let i = 0; i < 9; i++) {
    const seenRow = new Set<number>();
    const seenCol = new Set<number>();
    for (let j = 0; j < 9; j++) {
      const rowVal = board[i][j];
      const colVal = board[j][i];
      if (rowVal !== 0) {
        if (seenRow.has(rowVal)) return false;
        seenRow.add(rowVal);
      }
      if (colVal !== 0) {
        if (seenCol.has(colVal)) return false;
        seenCol.add(colVal);
      }
    }
  }
  // Check 3x3 subgrids
  for (let r0 = 0; r0 < 9; r0 += 3) {
    for (let c0 = 0; c0 < 9; c0 += 3) {
      const seen = new Set<number>();
      for (let dr = 0; dr < 3; dr++) {
        for (let dc = 0; dc < 3; dc++) {
          const val = board[r0 + dr][c0 + dc];
          if (val !== 0) {
            if (seen.has(val)) return false;
            seen.add(val);
          }
        }
      }
    }
  }
  return true;
}

// Generate a full solved Sudoku board (randomized)
function generateFullBoard(): Board {
  const b = emptyBoard();
  const nums = [1, 2, 3, 4, 5, 6, 7, 8, 9];
  function fill(r: number, c: number): boolean {
    if (r === 9) return true;
    if (c === 9) return fill(r + 1, 0);
    // Shuffle numbers before trying
    const shuffled = nums.sort(() => Math.random() - 0.5);
    for (const num of shuffled) {
      if (isSafe(b, r, c, num)) {
        b[r][c] = num;
        if (fill(r, c + 1)) return true;
        b[r][c] = 0;
      }
    }
    return false;
  }
  fill(0, 0);
  return b;
}

// Create a puzzle by removing numbers based on difficulty
function generatePuzzleBoard(full: Board, diff: Difficulty): Board {
  const puzzle = cloneBoard(full);
  let clues: number;
  switch (diff) {
    case "Easy":
      clues = 40;
      break;
    case "Medium":
      clues = 32;
      break;
    case "Hard":
      clues = 26;
      break;
    case "Expert":
      clues = 22;
      break;
    default:
      clues = 30;
  }
  // Remove numbers until only clues remain
  const positions = range9.flatMap((r) => range9.map((c) => [r, c]));
  positions.sort(() => Math.random() - 0.5);
  let removed = 81 - clues;
  for (const [r, c] of positions) {
    if (removed === 0) break;
    if (puzzle[r][c] !== 0) {
      const backup = puzzle[r][c];
      puzzle[r][c] = 0;
      const copy = cloneBoard(puzzle);
      if (solveSudoku(copy)) {
        removed--;
      } else {
        puzzle[r][c] = backup;
      }
    }
  }
  return puzzle;
}

// Hook for playing beep sounds
function useBeep() {
  const ctxRef = useRef<AudioContext | null>(null);
  const beep = useCallback((duration: number, freq: number, volume: number) => {
    if (ctxRef.current === null) {
      ctxRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    const ctx = ctxRef.current;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.connect(gain);
    gain.connect(ctx.destination);
    oscillator.frequency.value = freq;
    oscillator.type = "square";
    gain.gain.value = volume;
    oscillator.start();
    setTimeout(() => {
      oscillator.stop();
    }, duration);
  }, []);
  return beep;
}

// Helper to build className strings
function classNames(...xs: Array<string | false | null | undefined>): string {
  return xs.filter(Boolean).join(" ");
}

// Save/load game state to localStorage
const STORAGE_KEY = "sudoku-game-state";
interface GameState {
  board: Board;
  initial: Board;
  time: number;
  mistakes: number;
  hints: number;
  difficulty: Difficulty;
  theme: Theme;
}

function saveState(state: GameState) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function loadState(): GameState | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export default function SudokuApp() {
  // State
  const [board, setBoard] = useState<Board>(emptyBoard());
  const [initial, setInitial] = useState<Board>(emptyBoard());
  const [solved, setSolved] = useState<Board | null>(null);
  const [selected, setSelected] = useState<[number, number] | null>(null);
  const [difficulty, setDifficulty] = useState<Difficulty>("Easy");
  const [theme, setTheme] = useState<Theme>("kawaii");
  const [timeSeconds, setTimeSeconds] = useState(0);
  const [running, setRunning] = useState(false);
  const [mistakes, setMistakes] = useState(0);
  const [hints, setHints] = useState(0);
  const [showSaves, setShowSaves] = useState(false);
  const beeps = useBeep();
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [musicOn, setMusicOn] = useState(false);
  // Music source: leave undefined by default. The user can upload their own audio file via the file picker.
  const [musicSrc, setMusicSrc] = useState<string | undefined>(undefined);

  // Derived score: 1000 - time - 10*mistakes - 20*hints (hint counts as 2 mistakes)
  const score = Math.max(0, 1000 - timeSeconds - mistakes * 10 - hints * 20);

  // Timer
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setTimeSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, [running]);

  // Save progress periodically
  useEffect(() => {
    const state: GameState = {
      board,
      initial,
      time: timeSeconds,
      mistakes,
      hints,
      difficulty,
      theme,
    };
    saveState(state);
  }, [board, initial, timeSeconds, mistakes, hints, difficulty, theme]);

  // Load saved game on mount
  useEffect(() => {
    const saved = loadState();
    if (saved) {
      setBoard(saved.board);
      setInitial(saved.initial);
      setTimeSeconds(saved.time);
      setMistakes(saved.mistakes);
      setHints(saved.hints);
      setDifficulty(saved.difficulty);
      setTheme(saved.theme);
      // Compute solved board from saved board
      const copy = cloneBoard(saved.initial);
      solveSudoku(copy);
      setSolved(copy);
    }
  }, []);

  // Generate new puzzle
  const newGame = useCallback(() => {
    const full = generateFullBoard();
    const puzzle = generatePuzzleBoard(full, difficulty);
    setBoard(puzzle);
    setInitial(puzzle);
    const sol = cloneBoard(full);
    setSolved(sol);
    setSelected(null);
    setTimeSeconds(0);
    setMistakes(0);
    setHints(0);
    setRunning(true);
  }, [difficulty]);

  // Derived theming
  const themeBg = theme === "kawaii" ? "bg-rose-50" : "bg-blue-50";
  const themeAccent = theme === "kawaii" ? "rose" : "blue";
  // Precompute the Tailwind ring class so it can be safely used without relying on dynamic class generation.
  const ringClass = themeAccent === "rose" ? "ring-rose-400" : "ring-blue-400";

  // Check if cell is fixed (given) or editable
  const isFixed = useCallback(
    (r: number, c: number) => {
      return initial[r][c] !== 0;
    },
    [initial]
  );

  // Check if cell is selected
  const isSelected = useCallback(
    (r: number, c: number) => {
      return selected !== null && selected[0] === r && selected[1] === c;
    },
    [selected]
  );

  // Handle cell click
  const handleCellClick = useCallback(
    (r: number, c: number) => {
      if (!running) return;
      if (isFixed(r, c)) return;
      setSelected([r, c]);
    },
    [isFixed, running]
  );

  // Handle key presses for numbers and navigation
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (!running) return;
      if (selected === null) return;
      const [r, c] = selected;
      if (e.key >= "1" && e.key <= "9") {
        const val = parseInt(e.key, 10);
        if (!isFixed(r, c)) {
          const newBoard = cloneBoard(board);
          newBoard[r][c] = val;
          if (solved && solved[r][c] === val) {
            beeps(100, 600, 0.05);
          } else {
            beeps(200, 200, 0.05);
            setMistakes((m) => m + 1);
          }
          setBoard(newBoard);
        }
      } else if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") {
        if (!isFixed(r, c)) {
          const newBoard = cloneBoard(board);
          newBoard[r][c] = 0;
          setBoard(newBoard);
        }
      } else if (e.key === "ArrowUp") {
        setSelected([Math.max(0, r - 1), c]);
      } else if (e.key === "ArrowDown") {
        setSelected([Math.min(8, r + 1), c]);
      } else if (e.key === "ArrowLeft") {
        setSelected([r, Math.max(0, c - 1)]);
      } else if (e.key === "ArrowRight") {
        setSelected([r, Math.min(8, c + 1)]);
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [selected, running, board, isFixed, solved, beeps]);

  // Handle hint: reveal one empty cell
  const useHint = useCallback(() => {
    if (!running) return;
    if (!solved) return;
    // Find random empty cell
    const empties: [number, number][] = [];
    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        if (board[r][c] === 0) empties.push([r, c]);
      }
    }
    if (empties.length === 0) return;
    const [r, c] = empties[Math.floor(Math.random() * empties.length)];
    const newBoard = cloneBoard(board);
    newBoard[r][c] = solved[r][c];
    setBoard(newBoard);
    setHints((h) => h + 1);
  }, [board, solved, running]);

  // Check if game is won
  useEffect(() => {
    if (running && solved) {
      const allFilled = board.every((row) => row.every((v) => v !== 0));
      if (allFilled) {
        setRunning(false);
        beeps(500, 800, 0.1);
      }
    }
  }, [board, solved, running, beeps]);

  // Music control
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = 0.2;
    if (musicOn && musicSrc) {
      audio.play();
    } else {
      audio.pause();
    }
  }, [musicOn, musicSrc]);

  // Format time as mm:ss
  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60)
      .toString()
      .padStart(2, "0");
    const s = (secs % 60)
      .toString()
      .padStart(2, "0");
    return `${m}:${s}`;
  };

  // Save/load slots
  type SaveSlot = {
    label: string;
    state: GameState;
  };
  const SAVES_KEY = "sudoku-saves";
  function saveToSlot(label: string) {
    const newSave: SaveSlot = {
      label,
      state: {
        board,
        initial,
        time: timeSeconds,
        mistakes,
        hints,
        difficulty,
        theme,
      },
    };
    const current = JSON.parse(localStorage.getItem(SAVES_KEY) || "[]") as SaveSlot[];
    current.push(newSave);
    localStorage.setItem(SAVES_KEY, JSON.stringify(current));
  }
  function loadFromSlot(save: SaveSlot) {
    setBoard(save.state.board);
    setInitial(save.state.initial);
    setTimeSeconds(save.state.time);
    setMistakes(save.state.mistakes);
    setHints(save.state.hints);
    setDifficulty(save.state.difficulty);
    setTheme(save.state.theme);
    const sol = cloneBoard(save.state.initial);
    solveSudoku(sol);
    setSolved(sol);
    setSelected(null);
    setRunning(true);
  }

  const saves = useMemo(() => {
    const raw = localStorage.getItem(SAVES_KEY);
    if (!raw) return [] as SaveSlot[];
    try {
      return JSON.parse(raw) as SaveSlot[];
    } catch {
      return [];
    }
  }, [showSaves]);

  // UI
  return (
    <div className={classNames("min-h-screen p-3 sm:p-6", themeBg)}>
      <div className="max-w-md mx-auto">
        <h1 className="text-3xl font-bold mb-4 text-center">Sudoku</h1>
        <div className="flex flex-wrap gap-2 mb-2 justify-center text-sm">
          <select
            className="border border-gray-300 rounded px-2 py-1"
            value={difficulty}
            onChange={(e) => setDifficulty(e.target.value as Difficulty)}
          >
            <option>Easy</option>
            <option>Medium</option>
            <option>Hard</option>
            <option>Expert</option>
          </select>
          <select
            className="border border-gray-300 rounded px-2 py-1"
            value={theme}
            onChange={(e) => setTheme(e.target.value as Theme)}
          >
            <option value="kawaii">Kawaii</option>
            <option value="adventure">Adventure</option>
          </select>
          <button
            className="border border-gray-300 rounded px-2 py-1"
            onClick={newGame}
          >
            New Game
          </button>
          <button
            className="border border-gray-300 rounded px-2 py-1"
            onClick={() => setRunning((r) => !r)}
          >
            {running ? "Pause" : "Resume"}
          </button>
          <button
            className="border border-gray-300 rounded px-2 py-1"
            onClick={useHint}
          >
            Hint
          </button>
          <button
            className="border border-gray-300 rounded px-2 py-1"
            onClick={() => setShowSaves((s) => !s)}
          >
            Saves
          </button>
        </div>
        <div className="flex justify-between mb-2 text-sm">
          <span>Time: {formatTime(timeSeconds)}</span>
          <span>Mistakes: {mistakes}</span>
          <span>Hints: {hints}</span>
          <span>Score: {score}</span>
        </div>
        {showSaves && (
          <div className="border border-gray-300 rounded p-2 mb-2">
            <h2 className="font-semibold mb-1">Saved Games</h2>
            {saves.length === 0 && <p className="text-sm">No saves</p>}
            {saves.map((s, idx) => (
              <div key={idx} className="flex justify-between items-center mb-1">
                <span className="text-sm truncate mr-2">{s.label}</span>
                <button
                  className="text-xs px-2 py-1 border border-gray-300 rounded"
                  onClick={() => loadFromSlot(s)}
                >
                  Load
                </button>
              </div>
            ))}
            <div className="flex mt-2">
              <input
                type="text"
                className="flex-1 border border-gray-300 rounded px-2 py-1 mr-2 text-xs"
                placeholder="Save label"
                id="saveLabel"
              />
              <button
                className="text-xs px-2 py-1 border border-gray-300 rounded"
                onClick={() => {
                  const labelInput = document.getElementById("saveLabel") as HTMLInputElement;
                  if (labelInput.value.trim() !== "") {
                    saveToSlot(labelInput.value);
                    labelInput.value = "";
                  }
                }}
              >
                Save
              </button>
            </div>
          </div>
        )}
        <div className="flex items-center mb-2 text-sm">
          <label className="flex items-center mr-4">
            <input
              type="checkbox"
              checked={musicOn}
              onChange={() => setMusicOn((on) => !on)}
              className="mr-1"
            />
            Music
          </label>
          <label className="flex items-center">
            <input
              type="file"
              accept="audio/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  const url = URL.createObjectURL(file);
                  setMusicSrc(url);
                }
              }}
              className="mr-1"
            />
            Upload Music
          </label>
        </div>
        <audio ref={audioRef} src={musicSrc} loop preload="auto" />
        <div className="grid grid-cols-9">
          {range9.map((r) => (
            <React.Fragment key={r}>
              {range9.map((c) => {
                const v = board[r][c];
                const given = initial[r][c] !== 0;
                return (
                  <button
                    key={c}
                    onClick={() => handleCellClick(r, c)}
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
                      isSelected(r, c) && `ring-2 ${ringClass} z-10`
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
    </div>
  );
}