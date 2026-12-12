// Partida completa: generación, revelado, banderas, chording, combo, pistas y cronómetro.

import { RNG } from './rng.js';
import { Board } from './board.js';
import { createBoard, createLogicBoard } from './generator.js';
import { solvePosition, analyzeProbabilities } from './solver.js';

export const COMBO_WINDOW_MS = 2600;

export class Game {
  constructor(config, hooks = {}) {
    this.config = { ...config };
    this.hooks = hooks;
    this.rows = config.rows;
    this.cols = config.cols;
    this.mineCount = config.mines;

    this.status = 'idle';
    this.board = null;
    this.rng = new RNG(config.seed ?? (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0);
    this.seed = this.rng.seed;

    this.score = 0;
    this.combo = 0;
    this.lastRevealAt = -Infinity;
    this.hintsLeft = 2;
    this.hintsUsed = 0;
    this.logicFallback = false;

    this.startedAt = 0;
    this.elapsed = 0;
    this.timerId = null;
    this.generating = false;
    this.destroyed = false;
    this.paused = false;
    this.pausedAt = 0;
    this.dailyKey = config.dailyKey || null;
    this.worker = null;
    this.cancelWorker = null;
  }

  setStatus(status) {
    if (this.destroyed) return;
    this.status = status;
    this.hooks.onStatus?.(status, this);
  }

  get isOver() {
    return this.status === 'won' || this.status === 'lost';
  }

  get remainingMines() {
    return this.board ? this.board.remainingMines() : this.mineCount;
  }
  async open(idx) {
    if (this.destroyed || this.generating || this.isOver || this.paused) return null;

    if (!this.board) {
      const cells = await this.createBoard(idx);
      if (this.destroyed || !cells) return null;
      return { first: true, cells, hitMine: false };
    }

    if (this.board.revealed[idx]) {
      const result = this.board.chord(idx);
      if (!result) return null;
      if (result.mismatch) {
        this.hooks.onMismatch?.();
        return null;
      }
      return this.afterAction(result, {});
    }

    if (this.board.flagged[idx]) return null;
    const result = this.board.reveal(idx);
    if (!result) return null;
    return this.afterAction(result, {});
  }

  async createBoard(idx) {
    if (this.destroyed) return null;
    this.generating = true;
    this.setStatus('generating');
    this.hooks.onGenerating?.({ logic: Boolean(this.config.logicMode) });

    try {
      let board;
      if (this.config.logicMode) {
        const workerResult = await this.generateLogicInWorker(idx);
        if (this.destroyed) return null;

        if (workerResult?.board) {
          board = Board.fromSnapshot(workerResult.board);
          this.logicFallback = !workerResult.verified;
          if (!workerResult.verified) this.hintsLeft++;
          this.hooks.onLogicResult?.({
            verified: workerResult.verified,
            attempts: workerResult.attempts,
            elapsed: workerResult.elapsed,
            source: 'worker',
          });
        } else {
          const result = await createLogicBoard({
            rows: this.rows,
            cols: this.cols,
            mines: this.mineCount,
            rng: this.rng,
            safeIndex: idx,
            budgetMs: this.config.logicBudget || 4000,
            onProgress: (progress) => this.hooks.onProgress?.(progress),
            yieldFn: () => new Promise((resolve) => setTimeout(resolve, 0)),
            shouldCancel: () => this.destroyed,
          });
          if (this.destroyed) return null;
          board = result.board;
          this.logicFallback = !result.verified;
          if (!result.verified) this.hintsLeft++;
          this.hooks.onLogicResult?.({
            verified: result.verified,
            attempts: result.attempts,
            elapsed: result.elapsed,
            source: 'main',
          });
        }
      } else {
        board = createBoard({
          rows: this.rows,
          cols: this.cols,
          mines: this.mineCount,
          rng: this.rng,
          safeIndex: idx,
        });
      }

      if (this.destroyed) return null;
      this.board = board;
      this.startedAt = performance.now();
      this.elapsed = 0;
      this.setStatus('playing');
      this.startTimer();

      const cells = [];
      for (let i = 0; i < board.total; i++) if (board.revealed[i]) cells.push(i);
      this.registerReveal(cells);
      this.hooks.onReveal?.({ cells, first: true, hitMine: false });

      if (board.isWon()) this.win();
      return cells;
    } catch (error) {
      this.setStatus('idle');
      throw error;
    } finally {
      this.generating = false;
    }
  }

  generateLogicInWorker(idx) {
    if (typeof Worker === 'undefined') return Promise.resolve(null);
    let worker;
    try {
      worker = new Worker(new URL('./logic-worker.js', import.meta.url), { type: 'module' });
    } catch {
      return Promise.resolve(null);
    }
    this.worker = worker;

    return new Promise((resolve) => {
      const id = `${Date.now()}-${Math.floor(Math.random() * 1e9)}`;
      let settled = false;
      let timeoutId = null;

      const finish = (value) => {
        if (settled) return;
        settled = true;
        if (timeoutId) clearTimeout(timeoutId);
        try {
          worker.terminate();
        } catch {
          // El worker ya podía estar cerrado.
        }
        if (this.worker === worker) this.worker = null;
        if (this.cancelWorker === cancel) this.cancelWorker = null;
        resolve(value);
      };
      const cancel = () => finish(null);
      this.cancelWorker = cancel;

      timeoutId = setTimeout(() => finish(null), (this.config.logicBudget || 4000) + 5000);

      worker.onmessage = (event) => {
        const data = event.data;
        if (!data || data.id !== id) return;
        if (data.type === 'progress') {
          this.hooks.onProgress?.(data);
        } else if (data.type === 'done') {
          finish(data);
        } else if (data.type === 'error') {
          finish(null);
        }
      };
      worker.onerror = () => finish(null);

      worker.postMessage({
        id,
        rows: this.rows,
        cols: this.cols,
        mines: this.mineCount,
        seed: this.rng.seed,
        safeIndex: idx,
        budgetMs: this.config.logicBudget || 4000,
      });
    });
  }

  afterAction(result, meta) {
    if (result.hitMine) {
      this.hooks.onReveal?.({ cells: [], hitMine: true, exploded: this.board.exploded, ...meta });
      this.lose();
      return result;
    }

    if (result.cells.length) {
      this.registerReveal(result.cells);
      this.hooks.onReveal?.({ cells: result.cells, hitMine: false, ...meta });
    }

    if (this.board.isWon()) this.win();
    return result;
  }

  registerReveal(cells) {
    if (!cells.length) return;
    const now = performance.now();
    if (now - this.lastRevealAt <= COMBO_WINDOW_MS) {
      this.combo = Math.min(9, this.combo + 1);
    } else {
      this.combo = 1;
    }
    this.lastRevealAt = now;

    const multiplier = 1 + (this.combo - 1) * 0.35;
    const gained = Math.round(cells.length * 10 * multiplier);
    this.score += gained;

    this.hooks.onCombo?.({ combo: this.combo, multiplier });
    this.hooks.onScore?.(this.score, gained);
  }

  toggleFlag(idx) {
    if (this.status !== 'playing' || !this.board || this.paused) return null;
    const flagged = this.board.toggleFlag(idx);
    if (flagged === null) return null;
    this.hooks.onFlag?.({
      idx,
      flagged,
      remaining: this.board.remainingMines(),
    });
    return flagged;
  }

  async hint() {
    if (this.status !== 'playing' || !this.board || this.hintsLeft <= 0 || this.paused) return null;
    const board = this.board;

    let idx = -1;
    let source = 'logic';
    let risk = null;
    let suggested = false;

    const solved = solvePosition({
      rows: this.rows,
      cols: this.cols,
      mines: this.mineCount,
      adjacent: board.adjacent,
      revealed: board.revealed,
    });
    if (solved.firstSafe >= 0 && !board.revealed[solved.firstSafe]) {
      idx = solved.firstSafe;
    }

    if (idx < 0) {
      const analysis = analyzeProbabilities({
        rows: this.rows,
        cols: this.cols,
        mines: this.mineCount,
        adjacent: board.adjacent,
        revealed: board.revealed,
      });
      if (analysis?.best && Number.isFinite(analysis.best.risk)) {
        idx = analysis.best.idx;
        risk = analysis.best.risk;
        source = 'probability';
        suggested = risk > 1e-9;
      }
    }

    if (idx < 0 || board.revealed[idx]) return null;

    if (suggested) {
      this.hintsLeft--;
      this.hintsUsed++;
      this.hooks.onHint?.({
        idx,
        remaining: this.hintsLeft,
        source,
        risk,
        suggested: true,
      });
      return { idx, risk, suggested: true };
    }

    // Si el jugador había puesto una bandera incorrecta en una casilla segura,
    // la pista la retira antes de despejarla.
    if (board.flagged[idx]) {
      board.toggleFlag(idx);
      this.hooks.onFlag?.({ idx, flagged: false, remaining: board.remainingMines() });
    }

    this.hintsLeft--;
    this.hintsUsed++;
    this.hooks.onHint?.({ idx, remaining: this.hintsLeft, source, risk: 0, suggested: false });

    const result = board.reveal(idx);
    if (result) this.afterAction(result, { fromHint: true });
    return { idx, risk: 0, suggested: false };
  }

  startTimer() {
    this.stopTimer();
    const current = Math.max(0, Math.min(9999, Math.floor((performance.now() - this.startedAt) / 1000)));
    this.elapsed = current;
    this.hooks.onTick?.(current);
    if (this.paused) return;
    this.timerId = setInterval(() => {
      this.elapsed = Math.min(9999, Math.floor((performance.now() - this.startedAt) / 1000));
      this.hooks.onTick?.(this.elapsed);
    }, 200);
  }

  stopTimer() {
    if (this.timerId !== null) {
      clearInterval(this.timerId);
      this.timerId = null;
    }
  }

  pause() {
    if (this.status !== 'playing' || this.paused) return;
    this.paused = true;
    this.pausedAt = performance.now();
    this.elapsed = Math.min(9999, Math.floor((this.pausedAt - this.startedAt) / 1000));
    this.stopTimer();
    this.hooks.onTick?.(this.elapsed);
  }

  resume() {
    if (this.status !== 'playing' || !this.paused) return;
    this.startedAt += performance.now() - this.pausedAt;
    this.pausedAt = 0;
    this.paused = false;
    this.startTimer();
  }

  toSnapshot() {
    if (!this.board || this.status !== 'playing' || this.board.exploded >= 0) return null;
    const elapsed = this.paused
      ? this.elapsed
      : Math.min(9999, Math.floor((performance.now() - this.startedAt) / 1000));
    return {
      version: 1,
      savedAt: Date.now(),
      config: { ...this.config },
      board: this.board.toSnapshot(),
      elapsed,
      score: this.score,
      combo: this.combo,
      hintsLeft: this.hintsLeft,
      hintsUsed: this.hintsUsed,
      logicFallback: this.logicFallback,
      seed: this.seed,
    };
  }

  restoreState(snapshot) {
    if (!snapshot?.board) return false;
    this.board = Board.fromSnapshot(snapshot.board);
    this.paused = false;
    this.pausedAt = 0;
    this.status = 'playing';
    this.elapsed = Math.max(0, Math.floor(Number(snapshot.elapsed) || 0));
    this.startedAt = performance.now() - this.elapsed * 1000;
    this.score = Math.max(0, Number(snapshot.score) || 0);
    this.combo = Math.max(0, Number(snapshot.combo) || 0);
    this.lastRevealAt = -Infinity;
    this.hintsLeft = Number.isInteger(snapshot.hintsLeft) ? snapshot.hintsLeft : 2;
    this.hintsUsed = Math.max(0, Number(snapshot.hintsUsed) || 0);
    this.logicFallback = Boolean(snapshot.logicFallback);
    if (Number.isInteger(snapshot.seed)) this.seed = snapshot.seed >>> 0;
    this.hooks.onStatus?.('playing', this);
    this.hooks.onScore?.(this.score, 0);
    this.startTimer();
    return true;
  }

  win() {
    if (this.status !== 'playing') return;
    this.stopTimer();
    this.board.finishWin();

    const time = Math.max(1, Math.round((performance.now() - this.startedAt) / 1000));
    this.elapsed = time;
    const timeBonus = Math.max(0, 400 - time * 2);
    const hintBonus = this.hintsLeft * 60;
    const comboBonus = this.combo * 25;
    const bonus = timeBonus + hintBonus + comboBonus;
    this.score += bonus;

    this.setStatus('won');
    this.hooks.onTick?.(time);
    this.hooks.onScore?.(this.score, bonus);
    this.hooks.onWin?.({
      time,
      score: this.score,
      combo: this.combo,
      hintsLeft: this.hintsLeft,
      hintsUsed: this.hintsUsed,
      logicFallback: this.logicFallback,
      difficulty: this.config.difficulty,
      seed: this.seed,
    });
  }

  lose() {
    if (this.status !== 'playing') return;
    this.stopTimer();
    const time = Math.max(1, Math.round((performance.now() - this.startedAt) / 1000));
    this.elapsed = time;
    this.combo = 0;
    this.setStatus('lost');
    this.hooks.onTick?.(time);
    this.hooks.onCombo?.({ combo: 0, multiplier: 1 });
    this.hooks.onLose?.({
      time,
      score: this.score,
      difficulty: this.config.difficulty,
      exploded: this.board?.exploded ?? -1,
      seed: this.seed,
    });
  }

  destroy() {
    this.destroyed = true;
    this.stopTimer();
    if (this.cancelWorker) {
      this.cancelWorker();
    } else if (this.worker) {
      try {
        this.worker.terminate();
      } catch {
        // Sin worker activo.
      }
      this.worker = null;
    }
  }
}
