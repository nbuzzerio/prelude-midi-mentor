// Align an observed prefix. The unheard suffix costs nothing, even on Stop.
// One unit for an insertion, omission or substitution. Prefer a matching last
// pitch on a tie, then the endpoint nearest the observed length.
export const maxTargets = 337;
export const maxAttacks = 512;

export function align(expected: readonly number[], played: readonly number[]) {
  const n = expected.length;
  const m = played.length;
  if (n > maxTargets || m > maxAttacks) throw new RangeError("Technique evidence limit");
  const stride = n + 1;
  const cost = new Uint16Array(stride * (m + 1));
  for (let j = 0; j <= n; j++) cost[j] = j;
  for (let i = 1; i <= m; i++) {
    const row = i * stride;
    cost[row] = i;
    for (let j = 1; j <= n; j++) {
      const k = row + j;
      cost[k] = Math.min(cost[k - stride - 1] + Number(played[i - 1] !== expected[j - 1]),
        cost[k - 1] + 1, cost[k - stride] + 1);
    }
  }
  let end = 0;
  const last = m * stride;
  const rank = (j: number) => cost[last + j] * 2048 + (played[m - 1] === expected[j - 1] ? 0 : 1024) + Math.abs(m - j);
  for (let j = 1; j <= n; j++) if (rank(j) < rank(end)) end = j;

  // The cursor needs one endpoint. Evidence must agree across every minimum-
  // cost prefix, including a possible extra attack at the current frontier.
  const paths = new Uint8Array(cost.length);
  for (let j = 0; j <= n; j++) if (cost[last + j] === cost[last + end]) paths[last + j] = 1;
  const candidates = new Int16Array(m).fill(-2);
  const assign = (i: number, j: number) => {
    if (candidates[i] === -2) candidates[i] = j;
    else if (candidates[i] !== j) candidates[i] = -3;
  };
  for (let i = m; i > 0; i--) {
    for (let j = n; j >= 0; j--) {
      const k = i * stride + j;
      if (!paths[k]) continue;
      if (j && cost[k] === cost[k - 1] + 1) paths[k - 1] = 1;
      if (cost[k] === cost[k - stride] + 1) {
        paths[k - stride] = 1;
        assign(i - 1, -1);
      }
      if (j && cost[k] === cost[k - stride - 1] + Number(played[i - 1] !== expected[j - 1])) {
        paths[k - stride - 1] = 1;
        assign(i - 1, j - 1);
      }
    }
  }
  // One deterministic path for display, with ambiguity retained separately.
  const positions = Array<number | null>(m).fill(null);
  let i = m, j = end;
  while (i && j) {
    const k = i * stride + j;
    if (cost[k] === cost[k - stride - 1] + Number(played[i - 1] !== expected[j - 1])) positions[--i] = --j;
    else if (cost[k] === cost[k - stride] + 1) i--;
    else j--;
  }
  return { end, positions, uncertain: Array.from(candidates, v => v === -3) };
}
