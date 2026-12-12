// Configuración de dificultades y validación de partidas personalizadas.

export const MIN_SIZE = 5;
export const MAX_SIZE = 40;
export const MAX_CELLS = 1200;

export const DIFFICULTIES = {
  beginner: {
    key: 'beginner',
    label: 'Principiante',
    short: '9×9 · 10 minas',
    rows: 9,
    cols: 9,
    mines: 10,
    logicBudget: 2200,
  },
  intermediate: {
    key: 'intermediate',
    label: 'Intermedio',
    short: '16×16 · 40 minas',
    rows: 16,
    cols: 16,
    mines: 40,
    logicBudget: 3500,
  },
  expert: {
    key: 'expert',
    label: 'Experto',
    short: '30×16 · 99 minas',
    rows: 16,
    cols: 30,
    mines: 99,
    logicBudget: 7000,
  },
};

export function maxMines(rows, cols) {
  // Reserva al menos la zona segura de 3x3 para el primer clic.
  return Math.max(1, Math.min(rows * cols - 9, Math.floor(rows * cols * 0.9)));
}

export function validateCustom({ rows, cols, mines }) {
  const errors = [];
  rows = Number(rows);
  cols = Number(cols);
  mines = Number(mines);

  if (!Number.isInteger(rows) || rows < MIN_SIZE || rows > MAX_SIZE) {
    errors.push(`Las filas deben estar entre ${MIN_SIZE} y ${MAX_SIZE}.`);
  }
  if (!Number.isInteger(cols) || cols < MIN_SIZE || cols > MAX_SIZE) {
    errors.push(`Las columnas deben estar entre ${MIN_SIZE} y ${MAX_SIZE}.`);
  }
  if (rows * cols > MAX_CELLS) {
    errors.push(`El tablero no puede superar ${MAX_CELLS} casillas.`);
  }
  const top = errors.length ? 99 : maxMines(rows, cols);
  if (!Number.isInteger(mines) || mines < 1 || mines > top) {
    errors.push(`Las minas deben estar entre 1 y ${top}.`);
  }
  return { ok: errors.length === 0, errors, rows, cols, mines };
}

/**
 * @param {{
 *   difficulty?: string,
 *   rows?: number,
 *   cols?: number,
 *   mines?: number,
 *   logicMode?: boolean,
 *   theme?: string
 * }} options
 */
export function buildConfig({
  difficulty = 'beginner',
  rows,
  cols,
  mines,
  logicMode = false,
  theme = 'neon',
}) {
  if (difficulty === 'custom') {
    const check = validateCustom({ rows, cols, mines });
    if (!check.ok) throw new Error(check.errors[0]);
    return {
      difficulty: 'custom',
      label: 'Personalizado',
      rows: check.rows,
      cols: check.cols,
      mines: check.mines,
      logicMode,
      theme,
      logicBudget: Math.min(7000, 2000 + check.rows * check.cols * 6),
    };
  }

  const preset = DIFFICULTIES[difficulty] || DIFFICULTIES.beginner;
  return {
    difficulty: preset.key,
    label: preset.label,
    rows: preset.rows,
    cols: preset.cols,
    mines: preset.mines,
    logicMode,
    theme,
    logicBudget: preset.logicBudget,
  };
}
