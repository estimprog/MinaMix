// Estado de una partida de Buscaminas: minas, casillas reveladas, banderas y chording.

export class Board {
  constructor(rows, cols, mineCount, rng) {
    this.rows = rows;
    this.cols = cols;
    this.mineCount = mineCount;
    this.rng = rng;
    this.total = rows * cols;

    this.mines = new Uint8Array(this.total);
    this.adjacent = new Int16Array(this.total);
    this.revealed = new Uint8Array(this.total);
    this.flagged = new Uint8Array(this.total);

    this.generated = false;
    this.revealedSafe = 0;
    this.flagCount = 0;
    this.exploded = -1;
    this.safeIndex = -1;
  }

  neighborsOf(idx) {
    const { rows, cols } = this;
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const out = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = r + dr;
        const nc = c + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) out.push(nr * cols + nc);
      }
    }
    return out;
  }

  /**
   * Coloca las minas evitando el primer clic y su vecindad (zona segura de 3x3).
   * Debe llamarse una sola vez, en el primer clic.
   */
  generate(safeIndex) {
    if (this.generated) return;
    const forbidden = new Set([safeIndex, ...this.neighborsOf(safeIndex)]);
    const candidates = [];
    for (let i = 0; i < this.total; i++) if (!forbidden.has(i)) candidates.push(i);

    if (this.mineCount > candidates.length) {
      throw new Error('Demasiadas minas para el tamaño del tablero.');
    }

    // Selección parcial de Fisher-Yates.
    for (let m = 0; m < this.mineCount; m++) {
      const j = m + Math.floor(this.rng.next() * (candidates.length - m));
      const tmp = candidates[m];
      candidates[m] = candidates[j];
      candidates[j] = tmp;
      this.mines[candidates[m]] = 1;
    }

    this.computeAdjacency();
    this.generated = true;
    this.safeIndex = safeIndex;
  }

  computeAdjacency() {
    for (let i = 0; i < this.total; i++) {
      if (this.mines[i]) {
        this.adjacent[i] = -1;
        continue;
      }
      let count = 0;
      for (const n of this.neighborsOf(i)) count += this.mines[n] ? 1 : 0;
      this.adjacent[i] = count;
    }
  }

  toSnapshot() {
    const indices = (array) => {
      const out = [];
      for (let i = 0; i < array.length; i++) if (array[i]) out.push(i);
      return out;
    };
    return {
      rows: this.rows,
      cols: this.cols,
      mineCount: this.mineCount,
      mines: indices(this.mines),
      revealed: indices(this.revealed),
      flagged: indices(this.flagged),
      exploded: this.exploded,
      safeIndex: this.safeIndex,
    };
  }

  static fromSnapshot(snapshot) {
    const board = new Board(snapshot.rows, snapshot.cols, snapshot.mineCount, null);
    for (const idx of snapshot.mines) board.mines[idx] = 1;
    board.computeAdjacency();
    for (const idx of snapshot.revealed) {
      board.revealed[idx] = 1;
      if (!board.mines[idx]) board.revealedSafe++;
    }
    for (const idx of snapshot.flagged) {
      board.flagged[idx] = 1;
      board.flagCount++;
    }
    board.exploded = Number.isInteger(snapshot.exploded) ? snapshot.exploded : -1;
    board.safeIndex = Number.isInteger(snapshot.safeIndex) ? snapshot.safeIndex : -1;
    board.generated = true;
    return board;
  }

  /** Primer clic: despeja el clic, sus 8 vecinas y las zonas de ceros conectadas. */
  openFirst(safeIndex) {
    if (!this.generated) this.generate(safeIndex);
    const cells = [];
    // Garantía explícita: las 9 casillas de la zona segura se descubren.
    this.revealCell(safeIndex, cells);
    for (const n of this.neighborsOf(safeIndex)) this.revealCell(n, cells);
    return cells;
  }

  revealCell(idx, out) {
    if (this.revealed[idx] || this.flagged[idx]) return;
    this.revealed[idx] = 1;
    if (!this.mines[idx]) this.revealedSafe++;
    if (out) out.push(idx);
    if (!this.mines[idx] && this.adjacent[idx] === 0) {
      for (const n of this.neighborsOf(idx)) this.revealCell(n, out);
    }
  }

  /** Descubre una casilla. Devuelve null si no procede. */
  reveal(idx) {
    if (!this.generated || this.flagged[idx] || this.revealed[idx]) return null;
    if (this.mines[idx]) {
      this.exploded = idx;
      return { hitMine: true, cells: [] };
    }
    const cells = [];
    this.revealCell(idx, cells);
    return { hitMine: false, cells };
  }

  toggleFlag(idx) {
    if (!this.generated || this.revealed[idx]) return null;
    this.flagged[idx] = this.flagged[idx] ? 0 : 1;
    this.flagCount += this.flagged[idx] ? 1 : -1;
    return this.flagged[idx] === 1;
  }

  flagsAround(idx) {
    let count = 0;
    for (const n of this.neighborsOf(idx)) count += this.flagged[n];
    return count;
  }

  hiddenAround(idx) {
    const out = [];
    for (const n of this.neighborsOf(idx)) if (!this.revealed[n]) out.push(n);
    return out;
  }

  /** Chording: si las banderas coinciden con el número, abre las vecinas ocultas. */
  chord(idx) {
    if (!this.generated || !this.revealed[idx] || this.adjacent[idx] <= 0) return null;
    if (this.flagsAround(idx) !== this.adjacent[idx]) return { mismatch: true, cells: [] };

    const cells = [];
    for (const n of this.hiddenAround(idx)) {
      if (this.flagged[n]) continue;
      if (this.mines[n]) {
        this.exploded = n;
        return { hitMine: true, cells };
      }
      this.revealCell(n, cells);
    }
    return { hitMine: false, cells };
  }

  remainingMines() {
    return this.mineCount - this.flagCount;
  }

  isWon() {
    return this.generated && this.revealedSafe === this.total - this.mineCount;
  }

  finishWin() {
    for (let i = 0; i < this.total; i++) {
      if (this.mines[i] && !this.flagged[i]) {
        this.flagged[i] = 1;
        this.flagCount++;
      }
    }
  }
}
