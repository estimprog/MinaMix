// Pruebas del núcleo: solver, probabilidades, tablero, partida y persistencia.
import { RNG } from '../js/rng.js';
import { createBoard, createLogicBoard } from '../js/generator.js';
import { solvePosition, analyzeProbabilities } from '../js/solver.js';
import { DIFFICULTIES, buildConfig } from '../js/config.js';
import { Board } from '../js/board.js';
import { Game } from '../js/game.js';

let assertions = 0;

function assert(condition, message) {
  assertions++;
  if (!condition) throw new Error(message);
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeHooks(counters) {
  return {
    onStatus: () => {},
    onTick: () => {},
    onReveal: () => {},
    onFlag: () => {},
    onScore: () => {},
    onCombo: () => {},
    onHint: () => {},
    onWin: () => counters.wins++,
    onLose: () => counters.losses++,
  };
}

async function testGenerationStats() {
  for (const key of ['beginner', 'intermediate', 'expert']) {
    const p = DIFFICULTIES[key];
    let solved = 0;
    let attempted = 0;
    let totalMs = 0;
    let worst = 0;
    const rounds = key === 'expert' ? 8 : 20;

    for (let i = 0; i < rounds; i++) {
      const rng = new RNG(1234 + i * 7919);
      const safeIndex = rng.int(p.rows * p.cols);
      const t0 = performance.now();
      const res = await createLogicBoard({
        rows: p.rows,
        cols: p.cols,
        mines: p.mines,
        rng,
        safeIndex,
        budgetMs: 20000,
      });
      const ms = performance.now() - t0;
      totalMs += ms;
      worst = Math.max(worst, ms);
      attempted += res.attempts;
      if (res.verified) solved++;

      const board = res.board;
      const before = Uint8Array.from(board.revealed);
      const sol = solvePosition({
        rows: board.rows,
        cols: board.cols,
        mines: board.mineCount,
        adjacent: board.adjacent,
        revealed: board.revealed,
      });
      for (let idx = 0; idx < board.total; idx++) {
        if (sol.revealedState[idx] && !before[idx] && board.mines[idx]) {
          throw new Error(`El solver abrió una mina en ${key} (índice ${idx})`);
        }
      }
    }
    console.log(
      `  Generación ${key}: ${solved}/${rounds} verificados · ${attempted} intentos · ` +
        `media ${(totalMs / rounds).toFixed(0)} ms · peor ${worst.toFixed(0)} ms`,
    );
  }
}

function testFirstClickSafeZone() {
  const p = DIFFICULTIES.intermediate;
  const corners = [0, p.cols - 1, (p.rows - 1) * p.cols, p.rows * p.cols - 1];
  for (const idx of corners) {
    const rng = new RNG(777 + idx);
    const board = createBoard({ rows: p.rows, cols: p.cols, mines: p.mines, rng, safeIndex: idx });
    const row = Math.floor(idx / p.cols);
    const col = idx % p.cols;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const r = row + dr;
        const c = col + dc;
        if (r < 0 || r >= p.rows || c < 0 || c >= p.cols) continue;
        const n = r * p.cols + c;
        assert(board.revealed[n] === 1, `zona segura no revelada en esquina ${idx}`);
        assert(board.mines[n] === 0, `mina dentro de la zona segura en esquina ${idx}`);
      }
    }
  }
}

function testBoardSnapshot() {
  const p = DIFFICULTIES.beginner;
  const rng = new RNG(4242);
  const board = createBoard({ rows: p.rows, cols: p.cols, mines: p.mines, rng, safeIndex: 40 });

  let flagged = 0;
  for (let i = 0; i < board.total && flagged < 3; i++) {
    if (!board.revealed[i] && board.toggleFlag(i) !== null) flagged++;
  }
  const hidden = [];
  for (let i = 0; i < board.total; i++) if (!board.revealed[i] && !board.flagged[i]) hidden.push(i);
  if (hidden.length) board.reveal(hidden[0]);

  const snapshot = board.toSnapshot();
  const restored = Board.fromSnapshot(snapshot);
  assert(restored.rows === board.rows && restored.cols === board.cols, 'snapshot: dimensiones');
  assert(restored.mineCount === board.mineCount, 'snapshot: minas');
  assert(restored.revealedSafe === board.revealedSafe, 'snapshot: reveladas seguras');
  assert(restored.flagCount === board.flagCount, 'snapshot: banderas');
  assert(restored.exploded === board.exploded, 'snapshot: explosion');
  for (let i = 0; i < board.total; i++) {
    assert(restored.mines[i] === board.mines[i], `snapshot: mina ${i}`);
    assert(restored.revealed[i] === board.revealed[i], `snapshot: revelada ${i}`);
    assert(restored.flagged[i] === board.flagged[i], `snapshot: bandera ${i}`);
    assert(restored.adjacent[i] === board.adjacent[i], `snapshot: número ${i}`);
  }
}

function testChording() {
  const p = DIFFICULTIES.beginner;
  let candidate = null;
  let board = null;

  for (let attempt = 0; attempt < 40 && !candidate; attempt++) {
    const rng = new RNG(9000 + attempt * 13);
    board = createBoard({ rows: p.rows, cols: p.cols, mines: p.mines, rng, safeIndex: 40 });
    for (let i = 0; i < board.total; i++) {
      if (!board.revealed[i] || board.adjacent[i] <= 0) continue;
      const hidden = board.hiddenAround(i);
      const mines = hidden.filter((n) => board.mines[n]);
      const safe = hidden.filter((n) => !board.mines[n]);
      if (mines.length === board.adjacent[i] && safe.length > 0 && hidden.length > board.adjacent[i]) {
        candidate = { numberIdx: i, mines, safe };
        break;
      }
    }
  }

  assert(candidate, 'chording: no se encontró un caso de prueba');
  for (const m of candidate.mines) board.toggleFlag(m);
  const result = board.chord(candidate.numberIdx);
  assert(result && !result.hitMine, 'chording: no debe explotar con banderas correctas');
  for (const s of candidate.safe) assert(board.revealed[s] === 1, 'chording: debe abrir las seguras');

  let mismatch = null;
  for (let i = 0; i < board.total && mismatch === null; i++) {
    if (!board.revealed[i] || board.adjacent[i] <= 0) continue;
    const hidden = board.hiddenAround(i);
    if (!hidden.length) continue;
    if (board.flagsAround(i) !== board.adjacent[i]) continue;
    const unflagged = hidden.find((n) => !board.flagged[n]);
    if (unflagged !== undefined) {
      board.toggleFlag(unflagged);
      mismatch = i;
    } else {
      const flagged = hidden.find((n) => board.flagged[n]);
      if (flagged !== undefined) {
        board.toggleFlag(flagged);
        mismatch = i;
      }
    }
  }
  assert(mismatch !== null, 'chording: no se encontró un caso de banderas incorrectas');
  const res = board.chord(mismatch);
  assert(res?.mismatch === true, 'chording: debe avisar si las banderas no coinciden');
  assert(board.exploded === -1, 'chording: no debe explotar si avisa de banderas incorrectas');
}

function testProbabilities() {
  let checked = 0;
  for (const key of ['beginner', 'intermediate', 'expert']) {
    const p = DIFFICULTIES[key];
    for (let t = 0; t < 6; t++) {
      const rng = new RNG(1234 + t * 97 + key.length);
      const safeIndex = rng.int(p.rows * p.cols);
      const board = createBoard({ rows: p.rows, cols: p.cols, mines: p.mines, rng, safeIndex });
      const analysis = analyzeProbabilities({
        rows: p.rows,
        cols: p.cols,
        mines: p.mines,
        adjacent: board.adjacent,
        revealed: board.revealed,
      });
      assert(analysis, 'probabilidades: análisis nulo');
      for (const { idx, risk } of analysis.cells) {
        assert(risk >= 0 && risk <= 1, 'probabilidades: riesgo fuera de rango');
        if (risk === 0) assert(!board.mines[idx], 'probabilidades: riesgo 0 en mina');
        if (risk === 1) assert(board.mines[idx], 'probabilidades: riesgo 1 en segura');
      }
      const expected =
        analysis.cells.reduce((acc, cell) => acc + cell.risk, 0) + analysis.freeRisk * analysis.freeCells;
      assert(Math.abs(expected - p.mines) < 1e-6, `probabilidades: invariante roto (${key})`);
      checked++;
    }
  }
  console.log(`  Probabilidades: ${checked} tableros exactos verificados.`);
}

async function testGameLifecycle() {
  const counters = { wins: 0, losses: 0 };
  const config = { ...buildConfig({ difficulty: 'beginner' }), seed: 123456 };
  const game = new Game(config, makeHooks(counters));

  await game.open(40);
  assert(game.status === 'playing', 'game: debe empezar a jugar');
  assert(game.board && game.board.isWon() === false, 'game: tablero creado');
  assert(game.score > 0, 'game: puntuación inicial');

  const hidden = [];
  for (let i = 0; i < game.board.total; i++) if (!game.board.revealed[i]) hidden.push(i);
  const flagResult = game.toggleFlag(hidden[0]);
  assert(flagResult === true, 'game: poner bandera');
  assert(game.board.flagCount === 1, 'game: contador de banderas');

  const beforeHint = game.hintsLeft;
  const hint = await game.hint();
  assert(game.hintsLeft === beforeHint - 1, 'game: la pista consume contador');
  assert(hint && (hint.suggested || hint.risk === 0), 'game: pista devuelve resultado');
  assert(game.status !== 'lost', 'game: la pista nunca debe perder');

  game.pause();
  const elapsed = game.elapsed;
  const started = game.startedAt;
  await delay(70);
  game.resume();
  assert(game.paused === false, 'game: reanudar');
  assert(game.startedAt > started, 'game: el tiempo en pausa no cuenta');
  assert(game.elapsed >= elapsed, 'game: tiempo conservado');

  const snapshot = game.toSnapshot();
  assert(snapshot && snapshot.board && snapshot.config, 'game: snapshot completo');
  game.destroy();

  const counters2 = { wins: 0, losses: 0 };
  const restored = new Game(snapshot.config, makeHooks(counters2));
  assert(restored.restoreState(snapshot), 'game: restaurar snapshot');
  assert(restored.status === 'playing', 'game: restaurada en juego');
  assert(restored.board.revealedSafe === snapshot.board.revealed.length, 'game: reveladas restauradas');
  assert(restored.score === snapshot.score, 'game: puntuación restaurada');

  for (let i = 0; i < restored.board.total; i++) {
    if (!restored.board.mines[i] && !restored.board.revealed[i]) restored.board.revealCell(i, []);
  }
  restored.win();
  assert(restored.status === 'won', 'game: victoria');
  assert(counters2.wins === 1, 'game: hook de victoria');
  restored.destroy();

  const counters3 = { wins: 0, losses: 0 };
  const losing = new Game({ ...buildConfig({ difficulty: 'beginner' }), seed: 555 }, makeHooks(counters3));
  await losing.open(40);
  let mineIdx = -1;
  for (let i = 0; i < losing.board.total; i++) {
    if (!losing.board.revealed[i] && losing.board.mines[i]) {
      mineIdx = i;
      break;
    }
  }
  await losing.open(mineIdx);
  assert(losing.status === 'lost', 'game: derrota');
  assert(counters3.losses === 1, 'game: hook de derrota');
  losing.destroy();
}

async function testRestartDuringGeneration() {
  const counters = { wins: 0, losses: 0 };
  const config = {
    ...buildConfig({ difficulty: 'beginner', logicMode: true }),
    seed: 98765,
    logicBudget: 1,
  };
  const game = new Game(config, makeHooks(counters));
  const pending = game.open(40);
  game.destroy();
  const result = await pending;
  assert(result === null, 'reinicio: la generación cancelada no debe devolver partida');
  assert(game.board === null, 'reinicio: no debe quedar tablero de una partida destruida');
}

async function run() {
  console.log('MinaMix · pruebas del núcleo');
  testFirstClickSafeZone();
  testBoardSnapshot();
  testChording();
  testProbabilities();
  await testGameLifecycle();
  await testRestartDuringGeneration();
  await testGenerationStats();
  console.log(`OK · ${assertions} comprobaciones superadas.`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
