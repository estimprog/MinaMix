// Web Worker de generación lógica: mantiene la interfaz fluida mientras
// se buscan tableros resolubles sin adivinar.

/// <reference lib="webworker" />

import { RNG } from './rng.js';
import { createLogicBoard } from './generator.js';

self.onmessage = async (event) => {
  const { id, rows, cols, mines, seed, safeIndex, budgetMs } = event.data || {};
  if (!id) return;

  try {
    const rng = new RNG(seed);
    const result = await createLogicBoard({
      rows,
      cols,
      mines,
      rng,
      safeIndex,
      budgetMs,
      onProgress: (progress) => self.postMessage({ id, type: 'progress', ...progress }),
    });

    self.postMessage({
      id,
      type: 'done',
      verified: result.verified,
      attempts: result.attempts,
      elapsed: result.elapsed,
      board: result.board.toSnapshot(),
    });
  } catch (error) {
    self.postMessage({
      id,
      type: 'error',
      message: error?.message || 'No se pudo generar el tablero.',
    });
  }
};
