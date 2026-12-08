import { describe, expect, it } from "vitest";
import {
  ConsistentHashRing,
  createInjectedKey,
  degreesToHash,
  hashToRadians,
  ringCoordinates,
} from "../../src/algorithms/index.ts";
import {
  createLookupPath,
  createOwnershipSector,
  sampleClockwiseArc,
  simulateConsistentHashingFailure,
} from "../../src/simulation/index.ts";

const radius = 2;
const atDegrees = (degrees: number) =>
  ringCoordinates((degrees * Math.PI) / 180, radius);

describe("lookup path presentation", () => {
  const { beforeLayout, afterLayout } = simulateConsistentHashingFailure();

  it("reports clockwise start, destination and sweep for every original path", () => {
    const angles = [
      [35, 120, 85],
      [80, 120, 40],
      [160, 240, 80],
      [210, 240, 30],
      [310, 0, 50],
    ];
    beforeLayout.lookupPaths.forEach((path, index) => {
      const [start, end, sweep] = angles[index]!;
      expect(path.startAngleDegrees).toBeCloseTo(start!, 6);
      expect(path.endAngleDegrees).toBeCloseTo(end!, 6);
      expect(path.clockwiseSweepDegrees).toBeCloseTo(sweep!, 6);
      expect(path.wrapsAround).toBe(index === 4);
    });
  });

  it("samples K1's 205-degree arc in the clockwise direction after B fails", () => {
    const path = afterLayout.lookupPaths[0]!;
    expect(path).toMatchObject({
      keyId: "K1",
      destinationServerId: "C",
      wrapsAround: false,
    });
    expect(path.clockwiseSweepDegrees).toBeCloseTo(205, 6);
    expect(afterLayout.lookupPaths[1]?.clockwiseSweepDegrees).toBeCloseTo(
      160,
      6,
    );
    expect(sampleClockwiseArc(path, 0, radius)).toEqual(
      ringCoordinates(hashToRadians(path.startHash), radius),
    );
    expect(sampleClockwiseArc(path, 1, radius)).toEqual(
      ringCoordinates(hashToRadians(path.endHash), radius),
    );
    const middle = sampleClockwiseArc(path, 0.5, radius);
    const expected = atDegrees(137.5);
    expect(middle.x).toBeCloseTo(expected.x, 7);
    expect(middle.y).toBeCloseTo(expected.y, 7);
    expect(Math.hypot(middle.x, middle.y)).toBeCloseTo(radius, 12);
  });

  it("crosses the seam clockwise and terminates at zero degrees for K5", () => {
    const path = afterLayout.lookupPaths.at(-1)!;
    const mid = sampleClockwiseArc(path, 0.5, radius);
    const expected = atDegrees(335);
    expect(path.wrapsAround).toBe(true);
    expect(mid.x).toBeCloseTo(expected.x, 7);
    expect(mid.y).toBeCloseTo(expected.y, 7);
    expect(sampleClockwiseArc(path, 1, radius)).toEqual({ x: 0, y: radius });
    expect(() => sampleClockwiseArc(path, -0.1, radius)).toThrow(RangeError);
    expect(() => sampleClockwiseArc(path, NaN, radius)).toThrow(RangeError);
  });

  it("represents a token hit as a stationary path and single-node ownership as a full sector", () => {
    const hash = degreesToHash(90);
    const key = createInjectedKey("k", "k", hash);
    const ring = new ConsistentHashRing(
      [{ id: "A", label: "A" }],
      [{ id: "A", serverId: "A", hash, isVirtual: false }],
    );
    const path = createLookupPath(ring.routeKey(key))!;
    expect(path.clockwiseSweepDegrees).toBe(0);
    expect(path.wrapsAround).toBe(false);
    expect(sampleClockwiseArc(path, 0.2, radius)).toEqual(
      sampleClockwiseArc(path, 1, radius),
    );
    expect(createLookupPath(new ConsistentHashRing().routeKey(key))).toBeNull();
    expect(createOwnershipSector(ring.ownershipIntervals()[0]!)).toMatchObject({
      clockwiseSweepDegrees: 360,
      coversEntireRing: true,
    });
  });

  it.each([
    [0, 0, 2],
    [90, 2, 0],
    [180, 0, -2],
    [270, -2, 0],
  ])("places %i degrees at its designated cardinal point", (degrees, x, y) => {
    expect(atDegrees(degrees).x).toBeCloseTo(x, 12);
    expect(atDegrees(degrees).y).toBeCloseTo(y, 12);
  });
});
