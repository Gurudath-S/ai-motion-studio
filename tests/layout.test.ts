import { Box3, Plane, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { RENDER_PRESETS } from "../src/config/renderPresets";
import { CameraRig, interpolateCameraPose } from "../src/engine/CameraRig";
import { LayoutManager } from "../src/layout/LayoutManager";
import {
  pixelToNormalized,
  projectBox,
  screenToWorld,
  worldToScreen,
} from "../src/layout/ProjectionUtils";
import { createSafeArea } from "../src/layout/SafeArea";

describe("safe area and projection", () => {
  const { production, preview, draft, landscape } = RENDER_PRESETS;

  it("uses asymmetric design margins, scales them and uses separate landscape margins", () => {
    expect(createSafeArea(production)).toEqual({
      x: 100,
      y: 240,
      width: 750,
      height: 1260,
    });
    expect(createSafeArea(preview)).toEqual({
      x: 50,
      y: 120,
      width: 375,
      height: 630,
    });
    const draftArea = createSafeArea(draft);
    expect(draftArea).toMatchObject({ y: 80, width: 250, height: 420 });
    expect(draftArea.x).toBeCloseTo(100 / 3);
    expect(createSafeArea(landscape)).toEqual({
      x: 120,
      y: 96,
      width: 1680,
      height: 864,
    });
    expect(new LayoutManager(production).safeCenter.toArray()).toEqual([
      475, 870,
    ]);
    expect(() =>
      createSafeArea(production, { left: 600, right: 600, top: 0, bottom: 0 }),
    ).toThrow();
  });

  it("round-trips normalized coordinates on a plane and projects square units without distortion", () => {
    const { camera } = new CameraRig();
    const layout = new LayoutManager(production);
    const center = layout.safeCenter;
    expect(pixelToNormalized(center.x, center.y, production).toArray()).toEqual(
      [475 / 1080, 870 / 1920],
    );
    const plane = new Plane(new Vector3(0, 0, 1), 0);
    const point = screenToWorld(center.x, center.y, production, camera, plane);
    expect(point?.z).toBe(0);
    expect(point?.distanceTo(layout.safeCenterOnPlane(camera))).toBe(0);
    const back = worldToScreen(point!, production, camera);
    expect(back.x).toBeCloseTo(center.x);
    expect(back.y).toBeCloseTo(center.y);
    const projected = projectBox(
      new Box3(new Vector3(-1, -1, 0), new Vector3(1, 1, 0)),
      production,
      camera,
    );
    expect(projected.width).toBeCloseTo(240);
    expect(projected.height).toBeCloseTo(240);
  });

  it("checks projected extent and clip planes even when an object's origin is safe", () => {
    const { camera } = new CameraRig();
    const layout = new LayoutManager(production);
    const box = new Box3(new Vector3(-3, -1, 0), new Vector3(3, 1, 0));
    expect(layout.clips(box, camera)).toBe(true);
    expect(
      layout.clips(
        new Box3(new Vector3(-1, -1, 0), new Vector3(1, 1, 0)),
        camera,
      ),
    ).toBe(false);
    expect(layout.clips(box.translate(new Vector3(0, 0, 25)), camera)).toBe(
      true,
    );
  });

  it.each(["orthographic", "perspective"] as const)(
    "frames a box with the %s rig",
    (kind) => {
      const rig = new CameraRig({ kind });
      rig.resize(16 / 9);
      const box = new Box3(new Vector3(2, 3, 4), new Vector3(6, 7, 8));
      const targetPose = rig.frameBox(box);
      expect(interpolateCameraPose(targetPose, targetPose, 0.5)).toEqual(
        targetPose,
      );
      rig.apply(targetPose);
      const rect = projectBox(box, landscape, rig.camera);
      expect(rect.insideDepthRange).toBe(true);
      expect(rect.x).toBeGreaterThan(0);
      expect(rect.y).toBeGreaterThan(0);
      expect(rect.x + rect.width).toBeLessThan(landscape.width);
      expect(rect.y + rect.height).toBeLessThan(landscape.height);
      rig.reset();
      expect(rig.camera.position.toArray()).toEqual([0, 0, 20]);
    },
  );
});
