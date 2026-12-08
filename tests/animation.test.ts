import { Color, Quaternion, Vector2, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  createNumberTrack,
  createTrack,
} from "../src/animation/animationTrack";
import { easing } from "../src/animation/easing";
import {
  circularPosition,
  cubicBezier,
  fadeIn,
  fadeOut,
  lerp,
  lerpColor,
  lerpNonuniformScale,
  lerpOpacity,
  lerpUniformScale,
  lerpVector2,
  lerpVector3,
  oscillate,
  pulse,
  quadraticBezier,
  scalePing,
  slerpQuaternion,
  stagger,
  vibrate,
} from "../src/animation/interpolation";

describe("animation utilities", () => {
  it("has exact endpoints for every easing and preserves intentional overshoot", () => {
    for (const curve of Object.values(easing)) {
      expect(curve(0)).toBe(0);
      expect(curve(1)).toBe(1);
      expect(curve(-0.1)).toBe(0);
      expect(curve(1.1)).toBe(1);
    }
    expect(easing.backOut(0.65)).toBeGreaterThan(1);
    expect(easing.spring(0.2)).toBeGreaterThan(1);
  });

  it("interpolates numbers, vectors, linear-light colors, quaternions, opacity and scale", () => {
    const a = new Vector3(1, 2, 3);
    const b = new Vector3(3, 4, 5);
    expect(lerp(10, 20, 0)).toBe(10);
    expect(lerp(10, 20, 1)).toBe(20);
    expect(
      lerpVector2(new Vector2(2, 3), new Vector2(4, 5), 1).toArray(),
    ).toEqual([4, 5]);
    expect(lerpVector3(a, b, 0)).toEqual(a);
    expect(lerpNonuniformScale(a, b, 1)).toEqual(b);
    expect(lerpUniformScale(1, 2, 0.5)).toBe(1.5);
    expect(lerpOpacity(0, 1, 1.25)).toBe(1);
    const black = new Color(0);
    const white = new Color(0xffffff);
    expect(lerpColor(black, white, 0.5).r).toBe(0.5);
    const identity = new Quaternion();
    const halfTurn = new Quaternion().setFromAxisAngle(
      new Vector3(0, 0, 1),
      Math.PI,
    );
    expect(slerpQuaternion(identity, halfTurn, 0)).toEqual(identity);
    expect(slerpQuaternion(identity, halfTurn, 1)).toEqual(halfTurn);
    expect(
      new Vector3(1, 0, 0).applyQuaternion(
        slerpQuaternion(identity, halfTurn, 0.5),
      ).y,
    ).toBeCloseTo(1);
  });

  it("evaluates trajectories and analytical signals by absolute input", () => {
    const a = new Vector3(1, 1, 1);
    const b = new Vector3(2, 5, 2);
    const c = new Vector3(3, 4, 3);
    const d = new Vector3(7, 8, 9);
    expect(quadraticBezier(a, b, c, 0)).toEqual(a);
    expect(quadraticBezier(a, b, c, 1)).toEqual(c);
    expect(cubicBezier(a, b, c, d, 0)).toEqual(a);
    expect(cubicBezier(a, b, c, d, 1)).toEqual(d);
    expect(circularPosition(a, 2, 0).toArray()).toEqual([3, 1, 1]);
    const sample = [oscillate(4, 0.2), vibrate(4, 10, 1), pulse(4, 2)];
    vibrate(81, 10, 1);
    expect([oscillate(4, 0.2), vibrate(4, 10, 1), pulse(4, 2)]).toEqual(sample);
    expect(stagger(9, 1, 4, 0, 11)).toBe(0.5);
    expect(fadeIn(9, 0, 10)).toBe(1);
    expect(fadeOut(9, 0, 10)).toBe(0);
    expect(scalePing(0.5, 0.2)).toBe(1.2);
  });

  it("holds track values, evaluates exact boundaries, and uses incoming easing", () => {
    const track = createNumberTrack([
      { frame: 5, value: 0 },
      { frame: 15, value: 10, easing: "quadIn" },
      { frame: 30, value: 5, easing: "backOut" },
    ]);
    expect([-1, 5, 10, 15, 30, 100].map(track.evaluate)).toEqual([
      0, 0, 2.5, 10, 5, 5,
    ]);
    expect(track.evaluate(25)).toBeLessThan(5);
    expect(() =>
      createNumberTrack([
        { frame: 2, value: 0 },
        { frame: 2, value: 2 },
      ]),
    ).toThrow();
    expect(() =>
      createNumberTrack([
        { frame: 3, value: 0 },
        { frame: 1, value: 2 },
      ]),
    ).toThrow();
    expect(() => createNumberTrack([{ frame: -1, value: 0 }])).toThrow();
    expect(() => createNumberTrack([{ frame: 0.5, value: 0 }])).toThrow();
  });

  it("isolates mutable vector keyframes and results", () => {
    const origin = new Vector3(1, 2, 3);
    const track = createTrack([{ frame: 0, value: origin }], lerpVector3);
    origin.setScalar(0);
    track.evaluate(0).setScalar(10);
    expect(track.evaluate(0).toArray()).toEqual([1, 2, 3]);
  });
});
