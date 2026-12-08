/** Return the first index whose sorted value is at least target, or values.length. */
export function lowerBound<T>(
  values: readonly T[],
  target: number,
  valueOf: (item: T) => number,
): number {
  let lo = 0;
  let hi = values.length;
  while (lo < hi) {
    const mid = lo + Math.floor((hi - lo) / 2);
    if (valueOf(values[mid]!) < target) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
