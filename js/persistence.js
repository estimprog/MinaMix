// Persistencia de la partida en curso para sobrevivir a recargas o cierres.

const SAVE_KEY = 'minamix.save.v1';

function isValidSnapshot(data) {
  if (!data || data.version !== 1) return false;
  if (!data.config || typeof data.config !== 'object') return false;
  const board = data.board;
  if (!board || !Number.isInteger(board.rows) || !Number.isInteger(board.cols)) return false;
  if (board.rows < 1 || board.cols < 1) return false;
  const total = board.rows * board.cols;
  if (!Number.isInteger(board.mineCount) || board.mineCount < 0 || board.mineCount >= total) return false;
  const cfg = data.config;
  if (!Number.isInteger(cfg.rows) || !Number.isInteger(cfg.cols) || !Number.isInteger(cfg.mines)) {
    return false;
  }
  if (cfg.rows !== board.rows || cfg.cols !== board.cols || cfg.mines !== board.mineCount) return false;
  for (const field of ['mines', 'revealed', 'flagged']) {
    if (!Array.isArray(board[field])) return false;
    if (!board[field].every((i) => Number.isInteger(i) && i >= 0 && i < total)) return false;
  }
  if (board.mines.length !== board.mineCount) return false;
  return true;
}

export function saveGame(snapshot) {
  if (!snapshot) return false;
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

export function loadSavedGame() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const data = JSON.parse(raw);
    if (isValidSnapshot(data)) return data;
    clearSavedGame();
    return null;
  } catch {
    clearSavedGame();
    return null;
  }
}

export function clearSavedGame() {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // Sin almacenamiento disponible.
  }
}
