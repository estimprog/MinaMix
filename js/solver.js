// Solver lógico de Buscaminas.
// Combina propagación de restricciones (reglas básicas + subconjuntos + conteo global)
// con enumeración exacta por componentes para detectar casillas 100% seguras o minas.

const MAX_SOLUTIONS_PER_COMPONENT = 20000;
const MAX_ITERATIONS = 500;

export function makeNeighbors(rows, cols) {
  const total = rows * cols;
  const neighbors = new Array(total);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const list = [];
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr;
          const nc = c + dc;
          if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) list.push(nr * cols + nc);
        }
      }
      neighbors[idx] = list;
    }
  }
  return neighbors;
}

/**
 * Resuelve una posición desde el punto de vista del jugador.
 * @param {object} pos
 * @param {number} pos.rows
 * @param {number} pos.cols
 * @param {number} pos.mines
 * @param {Int16Array} pos.adjacent  Números visibles del tablero (calculados con las minas reales).
 * @param {Uint8Array} pos.revealed   1 = casilla descubierta.
 * @param {number[][]|null} [pos.neighbors]  Vecindades precalculadas (opcional).
 * @returns {{status: 'solved'|'stuck'|'inconsistent', firstSafe: number,
 *            opened: number, flags: number, steps: number}}
 */
export function solvePosition({ rows, cols, mines, adjacent, revealed, neighbors = null }) {
  const total = rows * cols;
  const nbrs = neighbors || makeNeighbors(rows, cols);
  const open = Uint8Array.from(revealed);
  const knownMines = new Uint8Array(total);

  let revealedCount = 0;
  for (let i = 0; i < total; i++) if (open[i]) revealedCount++;

  let knownMineCount = 0;
  let firstSafe = -1;
  let steps = 0;

  const result = (status) => ({
    status,
    firstSafe,
    opened: revealedCount,
    flags: knownMineCount,
    steps,
    // Estado final simulado (útil para pruebas y para depurar).
    revealedState: open,
    mineState: knownMines,
  });

  const reveal = (idx) => {
    if (open[idx] || knownMines[idx]) return;
    open[idx] = 1;
    revealedCount++;
    if (adjacent[idx] === 0) {
      for (const n of nbrs[idx]) reveal(n);
    }
  };

  while (true) {
    if (revealedCount === total - mines) return result('solved');
    if (++steps > MAX_ITERATIONS) return result('stuck');

    // 1. Reconstruir restricciones a partir de los números visibles.
    const constraints = [];
    let inconsistent = false;
    for (let i = 0; i < total && !inconsistent; i++) {
      if (!open[i] || adjacent[i] <= 0) continue;
      const cells = [];
      let flaggedAround = 0;
      for (const n of nbrs[i]) {
        if (open[n]) continue;
        if (knownMines[n]) flaggedAround++;
        else cells.push(n);
      }
      const required = adjacent[i] - flaggedAround;
      if (required < 0 || required > cells.length) {
        inconsistent = true;
        break;
      }
      if (cells.length > 0) constraints.push({ cells, mines: required });
    }
    if (inconsistent) return result('inconsistent');

    const safe = new Set();
    const mine = new Set();

    // 2. Conteo global de minas restantes.
    let unknown = 0;
    for (let i = 0; i < total; i++) if (!open[i] && !knownMines[i]) unknown++;
    const remaining = mines - knownMineCount;
    if (remaining < 0) return result('inconsistent');
    if (remaining === 0) {
      for (let i = 0; i < total; i++) if (!open[i] && !knownMines[i]) safe.add(i);
    } else if (remaining === unknown) {
      for (let i = 0; i < total; i++) if (!open[i] && !knownMines[i]) mine.add(i);
    }

    // 3. Reglas básicas por restricción.
    for (const con of constraints) {
      if (con.mines === 0) {
        for (const c of con.cells) safe.add(c);
      } else if (con.mines === con.cells.length) {
        for (const c of con.cells) mine.add(c);
      }
    }

    // 4. Regla de subconjuntos: si A ⊆ B, B\A contiene (mB - mA) minas.
    if (constraints.length > 1) {
      const cellToCons = new Map();
      constraints.forEach((con, ci) => {
        for (const c of con.cells) {
          let list = cellToCons.get(c);
          if (!list) {
            list = [];
            cellToCons.set(c, list);
          }
          list.push(ci);
        }
      });
      const seenPairs = new Set();
      for (let ai = 0; ai < constraints.length; ai++) {
        const A = constraints[ai];
        const candidates = new Set();
        for (const c of A.cells) {
          for (const bi of cellToCons.get(c)) {
            if (bi !== ai) candidates.add(bi);
          }
        }
        for (const bi of candidates) {
          const key = ai < bi ? `${ai}:${bi}` : `${bi}:${ai}`;
          if (seenPairs.has(key)) continue;
          seenPairs.add(key);

          const small = A.cells.length <= constraints[bi].cells.length ? ai : bi;
          const big = small === ai ? bi : ai;
          const S = constraints[small];
          const B = constraints[big];
          if (S.cells.length === B.cells.length) continue;

          const bSet = new Set(B.cells);
          let isSubset = true;
          for (const c of S.cells) {
            if (!bSet.has(c)) {
              isSubset = false;
              break;
            }
          }
          if (!isSubset) continue;

          for (const c of S.cells) bSet.delete(c);
          const diff = [...bSet];
          const diffMines = B.mines - S.mines;
          if (diffMines < 0 || diffMines > diff.length) continue;
          if (diffMines === 0) {
            for (const c of diff) safe.add(c);
          } else if (diffMines === diff.length) {
            for (const c of diff) mine.add(c);
          }
        }
      }
    }

    // 5. Aplicar deducciones básicas.
    for (const idx of safe) {
      if (mine.has(idx)) return result('inconsistent');
    }

    let changed = false;
    for (const idx of mine) {
      if (!knownMines[idx]) {
        knownMines[idx] = 1;
        knownMineCount++;
        changed = true;
      }
    }
    for (const idx of safe) {
      if (!open[idx] && !knownMines[idx]) {
        if (firstSafe === -1) firstSafe = idx;
        reveal(idx);
        changed = true;
      }
    }
    if (changed) continue;

    // 6. Enumeración exacta por componentes.
    const frontier = new Set();
    for (const con of constraints) for (const c of con.cells) frontier.add(c);
    if (frontier.size === 0) return result('stuck');

    const cellToCons = new Map();
    constraints.forEach((con, ci) => {
      for (const c of con.cells) {
        let list = cellToCons.get(c);
        if (!list) {
          list = [];
          cellToCons.set(c, list);
        }
        list.push(ci);
      }
    });

    const visitedCells = new Set();
    const comps = [];
    for (const startCell of frontier) {
      if (visitedCells.has(startCell)) continue;
      const compCells = new Set();
      const compCons = new Set();
      const queue = [startCell];
      visitedCells.add(startCell);
      while (queue.length) {
        const cell = queue.pop();
        compCells.add(cell);
        for (const ci of cellToCons.get(cell)) {
          if (compCons.has(ci)) continue;
          compCons.add(ci);
          for (const other of constraints[ci].cells) {
            if (!visitedCells.has(other)) {
              visitedCells.add(other);
              queue.push(other);
            }
          }
        }
      }

      const localCells = [...compCells];
      const localIndex = new Map(localCells.map((c, i) => [c, i]));
      const localConstraints = [...compCons].map((ci) => ({
        cells: constraints[ci].cells.map((c) => localIndex.get(c)),
        mines: constraints[ci].mines,
      }));
      const enumResult = enumerateComponent(localCells.length, localConstraints);
      enumResult.cells = localCells;
      comps.push(enumResult);
    }

    // Refinamiento con el total de minas restantes (solo si todas las componentes son exactas).
    const freeCells = unknown - frontier.size;
    let allowedKs = null;
    if (comps.every((c) => c.complete)) {
      allowedKs = refineWithGlobalCount(comps, remaining, freeCells);
    }

    const enumSafe = new Set();
    const enumMine = new Set();
    comps.forEach((comp, ci) => {
      if (!comp.complete) return;
      const ks = allowedKs ? [...allowedKs[ci]] : comp.possibleKs;
      if (!ks.length) return;
      let possible = 0n;
      let always = (1n << BigInt(comp.n)) - 1n;
      for (const k of ks) {
        possible |= comp.orMasks[k];
        always &= comp.andMasks[k];
      }
      for (let li = 0; li < comp.n; li++) {
        const bit = 1n << BigInt(li);
        if ((possible & bit) === 0n) enumSafe.add(comp.cells[li]);
        else if ((always & bit) !== 0n) enumMine.add(comp.cells[li]);
      }
    });

    if (enumSafe.size === 0 && enumMine.size === 0) return result('stuck');

    for (const idx of enumSafe) {
      if (enumMine.has(idx)) return result('inconsistent');
    }
    for (const idx of enumMine) {
      if (!knownMines[idx]) {
        knownMines[idx] = 1;
        knownMineCount++;
      }
    }
    for (const idx of enumSafe) {
      if (!open[idx] && !knownMines[idx]) {
        if (firstSafe === -1) firstSafe = idx;
        reveal(idx);
      }
    }
  }
}

function enumerateComponent(n, constraints, options = {}) {
  const collectMineCounts = Boolean(options.collectMineCounts);
  const cellCons = Array.from({ length: n }, () => []);
  constraints.forEach((con, ci) => {
    for (const li of con.cells) cellCons[li].push(ci);
  });

  const order = Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => cellCons[b].length - cellCons[a].length || a - b,
  );

  const assign = new Int8Array(n).fill(-1);
  const cAssigned = new Int16Array(constraints.length);
  const cUnknown = new Int16Array(constraints.length);
  constraints.forEach((con, ci) => {
    cUnknown[ci] = con.cells.length;
  });

  const counts = [];
  const orMasks = [];
  const andMasks = [];
  const mineCounts = [];
  const allMask = (1n << BigInt(n)) - 1n;
  let solutions = 0;
  let complete = true;

  const addSolution = (k, mask) => {
    counts[k] = (counts[k] || 0) + 1;
    orMasks[k] = (orMasks[k] ?? 0n) | mask;
    andMasks[k] = (andMasks[k] ?? allMask) & mask;
  };

  const dfs = (pos) => {
    if (!complete) return;
    if (pos === n) {
      for (let ci = 0; ci < constraints.length; ci++) {
        if (cAssigned[ci] !== constraints[ci].mines) return;
      }
      let k = 0;
      let mask = 0n;
      const mineList = [];
      for (let li = 0; li < n; li++) {
        if (assign[li] === 1) {
          k++;
          mask |= 1n << BigInt(li);
          mineList.push(li);
        }
      }
      solutions++;
      addSolution(k, mask);
      if (collectMineCounts) {
        if (!mineCounts[k]) mineCounts[k] = new Int32Array(n);
        for (const li of mineList) mineCounts[k][li]++;
      }
      if (solutions > MAX_SOLUTIONS_PER_COMPONENT) complete = false;
      return;
    }

    const li = order[pos];
    const affected = cellCons[li];
    for (let v = 1; v >= 0; v--) {
      let ok = true;
      for (const ci of affected) {
        const newAssigned = cAssigned[ci] + v;
        const newUnknown = cUnknown[ci] - 1;
        if (newAssigned > constraints[ci].mines || constraints[ci].mines - newAssigned > newUnknown) {
          ok = false;
          break;
        }
      }
      if (!ok) continue;

      assign[li] = v;
      for (const ci of affected) {
        cAssigned[ci] += v;
        cUnknown[ci]--;
      }
      dfs(pos + 1);
      for (const ci of affected) {
        cAssigned[ci] -= v;
        cUnknown[ci]++;
      }
      assign[li] = -1;
      if (!complete) return;
    }
  };

  dfs(0);
  if (!complete) return { complete: false, n };

  const possibleKs = [];
  for (let k = 0; k <= n; k++) if (counts[k]) possibleKs.push(k);
  return { complete: true, n, counts, orMasks, andMasks, possibleKs, mineCounts };
}

function refineWithGlobalCount(comps, remainingMines, freeCells) {
  const n = comps.length;
  const forward = [];
  forward[0] = new Set([0]);
  for (let i = 0; i < n; i++) {
    const next = new Set();
    for (const sum of forward[i]) {
      for (const k of comps[i].possibleKs) next.add(sum + k);
    }
    forward[i + 1] = next;
  }

  const backward = [];
  backward[n] = new Set([0]);
  for (let i = n - 1; i >= 0; i--) {
    const prev = new Set();
    for (const sum of backward[i + 1]) {
      for (const k of comps[i].possibleKs) prev.add(sum + k);
    }
    backward[i] = prev;
  }

  const allowed = [];
  for (let i = 0; i < n; i++) {
    const set = new Set();
    for (const k of comps[i].possibleKs) {
      let ok = false;
      for (const p of forward[i]) {
        for (const q of backward[i + 1]) {
          const deficit = remainingMines - (p + k + q);
          if (deficit >= 0 && deficit <= freeCells) {
            ok = true;
            break;
          }
        }
        if (ok) break;
      }
      if (ok) set.add(k);
    }
    allowed.push(set);
  }
  return allowed;
}

/**
 * Probabilidades exactas de mina por casilla usando las soluciones enumeradas.
 * Devuelve null si no se pueden calcular con garantías (enumeración incompleta).
 */
export function analyzeProbabilities({ rows, cols, mines, adjacent, revealed, neighbors = null }) {
  const total = rows * cols;
  const nbrs = neighbors || makeNeighbors(rows, cols);

  const constraints = [];
  for (let i = 0; i < total; i++) {
    if (!revealed[i] || adjacent[i] <= 0) continue;
    const cells = [];
    for (const n of nbrs[i]) if (!revealed[n]) cells.push(n);
    if (cells.length) constraints.push({ cells, mines: adjacent[i] });
  }

  let hidden = 0;
  for (let i = 0; i < total; i++) if (!revealed[i]) hidden++;
  if (hidden === 0) return null;

  if (constraints.length === 0) {
    const risk = mines / hidden;
    let idx = -1;
    for (let i = 0; i < total; i++) {
      if (!revealed[i]) {
        idx = i;
        break;
      }
    }
    return {
      cells: [],
      freeRisk: risk,
      freeCells: hidden,
      frontierSize: 0,
      best: idx >= 0 ? { idx, risk, free: true } : null,
    };
  }

  const frontier = new Set();
  for (const con of constraints) for (const c of con.cells) frontier.add(c);

  const cellToCons = new Map();
  constraints.forEach((con, ci) => {
    for (const c of con.cells) {
      let list = cellToCons.get(c);
      if (!list) {
        list = [];
        cellToCons.set(c, list);
      }
      list.push(ci);
    }
  });

  const visited = new Set();
  const comps = [];
  for (const start of frontier) {
    if (visited.has(start)) continue;
    const compCells = new Set();
    const compCons = new Set();
    const queue = [start];
    visited.add(start);
    while (queue.length) {
      const cell = queue.pop();
      compCells.add(cell);
      for (const ci of cellToCons.get(cell)) {
        if (compCons.has(ci)) continue;
        compCons.add(ci);
        for (const other of constraints[ci].cells) {
          if (!visited.has(other)) {
            visited.add(other);
            queue.push(other);
          }
        }
      }
    }
    const localCells = [...compCells];
    const localIndex = new Map(localCells.map((c, i) => [c, i]));
    const localConstraints = [...compCons].map((ci) => ({
      cells: constraints[ci].cells.map((c) => localIndex.get(c)),
      mines: constraints[ci].mines,
    }));
    const enumerated = enumerateComponent(localCells.length, localConstraints, {
      collectMineCounts: true,
    });
    if (!enumerated.complete) return null;
    enumerated.cells = localCells;
    comps.push(enumerated);
  }

  const freeCells = hidden - frontier.size;
  const n = comps.length;

  const prefix = [new Map([[0, 1]])];
  for (let i = 0; i < n; i++) {
    const next = new Map();
    for (const [sum, weight] of prefix[i]) {
      for (const k of comps[i].possibleKs) {
        const count = comps[i].counts[k];
        next.set(sum + k, (next.get(sum + k) || 0) + weight * count);
      }
    }
    prefix[i + 1] = next;
  }

  const suffix = [];
  suffix[n] = new Map([[0, 1]]);
  for (let i = n - 1; i >= 0; i--) {
    const prev = new Map();
    for (const [sum, weight] of suffix[i + 1]) {
      for (const k of comps[i].possibleKs) {
        const count = comps[i].counts[k];
        prev.set(sum + k, (prev.get(sum + k) || 0) + weight * count);
      }
    }
    suffix[i] = prev;
  }

  const combCache = new Map();
  const combinations = (nn, kk) => {
    if (kk < 0 || kk > nn) return 0;
    const k = Math.min(kk, nn - kk);
    const key = `${nn}:${k}`;
    if (combCache.has(key)) return combCache.get(key);
    let result = 1;
    for (let i = 0; i < k; i++) result = (result * (nn - i)) / (i + 1);
    combCache.set(key, result);
    return result;
  };

  let totalWeight = 0;
  let expectedFreeMines = 0;
  for (const [sum, weight] of prefix[n]) {
    const deficit = mines - sum;
    if (deficit < 0 || deficit > freeCells) continue;
    const ways = combinations(freeCells, deficit);
    totalWeight += weight * ways;
    expectedFreeMines += weight * ways * deficit;
  }
  if (!Number.isFinite(totalWeight) || totalWeight <= 0) return null;

  const freeRisk = freeCells > 0 ? expectedFreeMines / totalWeight / freeCells : 0;
  const cellWeights = new Map();

  comps.forEach((comp, i) => {
    for (const k of comp.possibleKs) {
      let completion = 0;
      for (const [p, wp] of prefix[i]) {
        for (const [q, wq] of suffix[i + 1]) {
          const deficit = mines - (p + k + q);
          if (deficit >= 0 && deficit <= freeCells) {
            completion += wp * wq * combinations(freeCells, deficit);
          }
        }
      }
      if (completion <= 0) continue;
      const counts = comp.mineCounts[k];
      if (!counts) continue;
      for (let li = 0; li < comp.n; li++) {
        if (!counts[li]) continue;
        const idx = comp.cells[li];
        cellWeights.set(idx, (cellWeights.get(idx) || 0) + counts[li] * completion);
      }
    }
  });

  const cells = [];
  let best = null;
  for (const [idx, weight] of cellWeights) {
    const risk = weight / totalWeight;
    cells.push({ idx, risk });
    if (!best || risk < best.risk) best = { idx, risk };
  }

  if (freeCells > 0) {
    const freeList = [];
    for (let i = 0; i < total; i++) if (!revealed[i] && !frontier.has(i)) freeList.push(i);
    if (freeList.length) {
      const idx = freeList[Math.floor(Math.random() * freeList.length)];
      if (!best || freeRisk < best.risk) best = { idx, risk: freeRisk, free: true };
    }
  }

  return { cells, freeRisk, freeCells, frontierSize: frontier.size, best };
}
