// Generación de tableros: primer clic seguro y verificación con el solver lógico.

import { Board } from './board.js';
import { solvePosition } from './solver.js';

export function createBoard({ rows, cols, mines, rng, safeIndex }) {
  const board = new Board(rows, cols, mines, rng);
  board.generate(safeIndex);
  board.openFirst(safeIndex);
  return board;
}

/**
 * Genera tableros hasta encontrar uno resoluble solo con lógica.
 * Si se agota el presupuesto, devuelve el último tablero y `verified: false`
 * para que la interfaz añada una pista extra de compensación.
 */
export async function createLogicBoard({
  rows,
  cols,
  mines,
  rng,
  safeIndex,
  budgetMs = 4000,
  onProgress = null,
  yieldFn = null,
  shouldCancel = null,
}) {
  const started = performance.now();
  let attempts = 0;
  let lastBoard = null;

  while (performance.now() - started < budgetMs) {
    if (shouldCancel?.()) break;
    attempts++;
    const board = createBoard({ rows, cols, mines, rng, safeIndex });
    lastBoard = board;

    const solved = solvePosition({
      rows,
      cols,
      mines,
      adjacent: board.adjacent,
      revealed: board.revealed,
    });

    if (solved.status === 'solved') {
      return {
        board,
        verified: true,
        attempts,
        elapsed: performance.now() - started,
      };
    }

    if (attempts % 3 === 0) {
      onProgress?.({ attempts, elapsed: performance.now() - started, budgetMs });
      if (yieldFn) await yieldFn();
    }
  }

  if (shouldCancel?.()) {
    return {
      board: lastBoard,
      verified: false,
      cancelled: true,
      attempts,
      elapsed: performance.now() - started,
    };
  }

  if (!lastBoard) {
    lastBoard = createBoard({ rows, cols, mines, rng, safeIndex });
    attempts++;
  }

  return {
    board: lastBoard,
    verified: false,
    attempts,
    elapsed: performance.now() - started,
  };
}
