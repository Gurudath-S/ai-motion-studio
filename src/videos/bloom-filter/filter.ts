export const GUESTS = ["Alex Rivera", "Sam Lee"] as const;
export const POSITIONS = {
  "Alex Rivera": [1, 4],
  "Sam Lee": [2, 6],
  "Jordan Lee": [3, 6],
  "Alex Lee": [1, 6],
} as const;
export type DemoKey = keyof typeof POSITIONS;

export function makeBits(keys: readonly DemoKey[]) {
  const bits = Array<0 | 1>(8).fill(0);
  for (const key of keys) for (const index of POSITIONS[key]) bits[index] = 1;
  return bits;
}
export function lookup(bits: readonly (0 | 1)[], key: DemoKey) {
  const positions = POSITIONS[key];
  const missing = positions.filter((index) => bits[index] === 0);
  return { positions, missing, maybePresent: missing.length === 0 };
}
