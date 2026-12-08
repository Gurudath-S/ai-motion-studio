import { Vector2, Vector3 } from "three";

/** FNV-1a over a delimited, typed tuple, using UTF-16 code units and 32-bit arithmetic. */
export function deriveSeed(
  seed: number,
  ...keys: readonly (string | number)[]
): number {
  const input = JSON.stringify([seed >>> 0, ...keys]);
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash = Math.imul(hash ^ input.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
}

/** Mulberry32. Instantiate per subsystem or stable object ID during setup. */
export class SeededRandom {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  float(): number {
    this.state = (this.state + 0x6d2b79f5) >>> 0;
    let x = this.state;
    x = Math.imul(x ^ (x >>> 15), x | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 2 ** 32;
  }

  range(min: number, max: number): number {
    if (!Number.isFinite(min) || !Number.isFinite(max) || max < min)
      throw new RangeError("Invalid random range");
    return min + this.float() * (max - min);
  }

  int(min: number, max: number): number {
    if (
      !Number.isSafeInteger(min) ||
      !Number.isSafeInteger(max) ||
      max < min ||
      max - min >= 2 ** 32
    ) {
      throw new RangeError(
        "Random integer bounds must be ordered safe integers spanning at most 2^32 values",
      );
    }
    return min + Math.floor(this.float() * (max - min + 1));
  }

  vector2(min = -1, max = 1): Vector2 {
    return new Vector2(this.range(min, max), this.range(min, max));
  }

  vector3(min = -1, max = 1): Vector3 {
    return new Vector3(
      this.range(min, max),
      this.range(min, max),
      this.range(min, max),
    );
  }

  array<T>(
    length: number,
    factory: (random: SeededRandom, index: number) => T,
  ): T[] {
    if (!Number.isSafeInteger(length) || length < 0)
      throw new RangeError("Invalid random array length");
    return Array.from({ length }, (_, index) => factory(this, index));
  }
}
