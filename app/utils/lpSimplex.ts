// Dense two-phase simplex shared by the event planner's farming model and the gift allocation.

const EPS = 1e-9;

export interface LpSolution {
  feasible: boolean;
  value: number;
  x: number[];
}

/** Maximises c·x subject to A·x <= b, x >= 0 and returns the solution vector too (two-phase simplex, Bland's rule). */
export function solveLpSolution(c: number[], A: number[][], b: number[]): LpSolution {
  const n = c.length;
  const m = A.length;
  const artRows: number[] = [];
  for (let i = 0; i < m; i++) if (b[i] < -EPS) artRows.push(i);
  const nArt = artRows.length;
  const width = n + m + nArt + 1;
  const rhs = width - 1;
  const T = Array.from({ length: m }, () => new Float64Array(width));
  const basis: number[] = new Array<number>(m);
  let art = 0;
  for (let i = 0; i < m; i++) {
    const neg = b[i] < -EPS;
    const sign = neg ? -1 : 1;
    for (let j = 0; j < n; j++) T[i][j] = sign * A[i][j];
    T[i][n + i] = sign;
    T[i][rhs] = sign * b[i];
    if (neg) {
      T[i][n + m + art] = 1;
      basis[i] = n + m + art;
      art++;
    } else {
      basis[i] = n + i;
    }
  }

  // `d` (when given) holds the reduced costs and is pivoted along with the tableau, so pricing never rescans the
  // whole tableau.
  const pivot = (row: number, col: number, d?: Float64Array): void => {
    const p = T[row][col];
    const prow = T[row];
    for (let j = 0; j < width; j++) prow[j] /= p;
    for (let i = 0; i < m; i++) {
      if (i === row) continue;
      const f = T[i][col];
      if (Math.abs(f) < 1e-15) continue;
      const ti = T[i];
      for (let j = 0; j < width; j++) ti[j] -= f * prow[j];
    }
    if (d) {
      const f = d[col];
      if (f !== 0) for (let j = 0; j < d.length; j++) d[j] -= f * prow[j];
    }
    basis[row] = col;
  };

  const run = (cost: Float64Array, ncols: number): 'optimal' | 'unbounded' => {
    const d = new Float64Array(ncols);
    for (let j = 0; j < ncols; j++) {
      let v = cost[j];
      for (let i = 0; i < m; i++) v -= cost[basis[i]] * T[i][j];
      d[j] = v;
    }
    for (let iter = 0; iter < 20000; iter++) {
      let enter = -1;
      for (let j = 0; j < ncols; j++) {
        if (d[j] > 1e-8) {
          enter = j;
          break;
        }
      }
      if (enter < 0) return 'optimal';
      let leave = -1;
      let best = Infinity;
      for (let i = 0; i < m; i++) {
        const a = T[i][enter];
        if (a <= 1e-9) continue;
        const r = T[i][rhs] / a;
        if (r < best - 1e-12 || (Math.abs(r - best) <= 1e-12 && leave >= 0 && basis[i] < basis[leave])) {
          best = r;
          leave = i;
        }
      }
      if (leave < 0) return 'unbounded';
      pivot(leave, enter, d);
    }
    return 'optimal';
  };

  const none: LpSolution = { feasible: false, value: -Infinity, x: [] };
  if (nArt > 0) {
    const phase1 = new Float64Array(n + m + nArt);
    for (let k = 0; k < nArt; k++) phase1[n + m + k] = -1;
    run(phase1, n + m + nArt);
    let infeasibility = 0;
    for (let i = 0; i < m; i++) if (basis[i] >= n + m) infeasibility += T[i][rhs];
    if (infeasibility > 1e-6) return none;
    for (let i = 0; i < m; i++) {
      if (basis[i] < n + m) continue;
      for (let j = 0; j < n + m; j++) {
        if (Math.abs(T[i][j]) > 1e-9) {
          pivot(i, j);
          break;
        }
      }
    }
  }

  const phase2 = new Float64Array(n + m + nArt);
  for (let j = 0; j < n; j++) phase2[j] = c[j];
  if (run(phase2, n + m) === 'unbounded') return { feasible: true, value: Infinity, x: [] };
  const x = new Array<number>(n).fill(0);
  let value = 0;
  for (let i = 0; i < m; i++) {
    if (basis[i] < n) {
      x[basis[i]] = T[i][rhs];
      value += c[basis[i]] * T[i][rhs];
    }
  }
  return { feasible: true, value, x };
}
