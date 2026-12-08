import { Box3, Mesh, MeshBasicMaterial, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { degreesToHash, MAX_HASH } from "../../src/algorithms";
import { createSimulation } from "../../src/simulation";
import { CameraRig } from "../../src/engine/CameraRig";
import { Timeline } from "../../src/engine/Timeline";
import { LayoutManager } from "../../src/layout/LayoutManager";
import { RENDER_PRESETS } from "../../src/config/renderPresets";
import {
  HashRing,
  KeyMarker,
  LookupArc,
  OwnershipSector,
  ParticleStream,
  ShatterEffect,
  VisualAssets,
  counterValue,
  deterministicShake,
  fitRingRadius,
  hashAnchor,
  interpolateRows,
  layoutRow,
  placeRingLabels,
  safeWorldArea,
  scalePing,
  shatterVisibility,
  straightTrajectory,
  cubicTrajectory,
  quadraticTrajectory,
  clockwiseTrajectory,
  piecewiseTrajectory,
  writeMorphPoints,
} from "../../src/components";

const simulation = createSimulation();
const failure = simulation.scenarios.ringFailure;
const timeline = new Timeline(60, 6, [
  { id: "test", startFrame: 0, endFrame: 360 },
]);

describe("hash geometry", () => {
  it("anchors the ring clockwise, preserves radius and closes the sampled seam", () => {
    const assets = new VisualAssets();
    const ring = new HashRing(assets);
    ring.evaluate({ radius: 2, position: new Vector3(1, -1, 0) });
    expect(ring.anchorAtHash(0).toArray()).toEqual([1, 1, 0]);
    expect(ring.anchorAtDegrees(90).x).toBeCloseTo(3);
    expect(ring.anchorAtDegrees(180).y).toBeCloseTo(-3);
    expect(ring.anchorAtDegrees(270).x).toBeCloseTo(-1);
    expect(
      ring.anchorAtHash(MAX_HASH).distanceTo(ring.anchorAtHash(0)),
    ).toBeGreaterThan(0);
    const g = ring.outline.geometry;
    expect(g.instanceCount).toBeGreaterThanOrEqual(256);
    expect(g.getAttribute("instanceEnd").getX(g.instanceCount - 1)).toBeCloseTo(
      g.getAttribute("instanceStart").getX(0),
      10,
    );
    expect(g.getAttribute("instanceEnd").getY(g.instanceCount - 1)).toBeCloseTo(
      2,
      10,
    );
    ring.dispose();
    assets.dispose();
  });

  it("morphs one set of samples with finite in-between vertices and stable endpoints", () => {
    const points = Array.from({ length: 321 }, () => new Vector3());
    writeMorphPoints(points, 0, 4, 2);
    expect(points[0]?.toArray()).toEqual([-2, 0, 0]);
    expect(points[320]?.toArray()).toEqual([2, 0, 0]);
    writeMorphPoints(points, 0.5, 4, 2);
    const halfway = points.map((point) => point.toArray());
    expect(halfway.flat().every(Number.isFinite)).toBe(true);
    writeMorphPoints(points, 1, 4, 2);
    expect(points[0]!.distanceTo(points[320]!)).toBe(0);
    expect(points[80]?.x).toBeCloseTo(2, 10);
    expect(points.every((point) => Math.abs(point.length() - 2) < 1e-10)).toBe(
      true,
    );
    writeMorphPoints(points, 0.5, 4, 2);
    expect(points.map((point) => point.toArray())).toEqual(halfway);
    expect(() => hashAnchor(2 ** 32, 2)).toThrow(RangeError);
  });

  it("keeps key hash anchors fixed when appearance, pulse and opacity change", () => {
    const assets = new VisualAssets();
    const marker = new KeyMarker(assets, failure.before.keys[0]!, {
      label: false,
    });
    marker.evaluate({ radius: 2, status: "lookup", pulse: 0.5, opacity: 0.4 });
    const first = marker.object.position.clone();
    const material = marker.object.children.find(
      (child) => child instanceof Mesh,
    )?.material;
    if (!(material instanceof MeshBasicMaterial))
      throw new Error("The key center needs a dedicated diagram material");
    expect(material.opacity).toBeCloseTo(0.4);
    const lookupColor = material.color.clone();
    marker.evaluate({ radius: 2, status: "cache-miss", visible: false });
    expect(marker.object.visible).toBe(false);
    marker.evaluate({ radius: 2, status: "assigned", pulse: 1 });
    expect(marker.object.visible).toBe(true);
    expect(marker.object.position).toEqual(first);
    expect(material.color).not.toEqual(lookupColor);
    marker.evaluate({ radius: 2, status: "lookup", pulse: 0.5, opacity: 0.4 });
    expect(material.color).toEqual(lookupColor);
    const released = vi.fn();
    material.addEventListener("dispose", released);
    marker.dispose();
    expect(released).toHaveBeenCalledOnce();
    assets.dispose();
  });

  it("samples the 205-degree clockwise path, wraparound, reveal and zero-length matches", () => {
    const assets = new VisualAssets();
    const arc = new LookupArc(assets);
    const path = failure.afterLayout.lookupPaths[0]!;
    expect(path.clockwiseSweepDegrees).toBeCloseTo(205, 6);
    arc.evaluate({ path, radius: 2, revealProgress: 1 });
    expect(arc.sample(0).x).toBeCloseTo(hashAnchor(path.startHash, 2).x, 10);
    expect(arc.sample(1).y).toBeCloseTo(hashAnchor(path.endHash, 2).y, 10);
    expect(arc.sample(0.5).x).toBeGreaterThan(0);
    expect(arc.sample(0.5).y).toBeLessThan(0);
    const full = arc.arc.line.geometry.instanceCount;
    arc.evaluate({ path, radius: 2, lane: 0.18, revealProgress: 0.5 });
    const lane = arc.sample(0);
    expect(Math.hypot(lane.x, lane.y)).toBeCloseTo(2.18, 10);
    expect(arc.arc.line.geometry.instanceCount).toBeLessThan(full);
    const wrap = failure.afterLayout.lookupPaths.at(-1)!;
    arc.evaluate({ path: wrap, radius: 2 });
    expect(wrap.wrapsAround).toBe(true);
    expect(arc.sample(1).x).toBe(0);
    expect(arc.sample(1).y).toBe(2);
    const hit = {
      ...wrap,
      startHash: 0,
      endHash: 0,
      startAngleDegrees: 0,
      endAngleDegrees: 0,
      clockwiseSweepDegrees: 0,
      wrapsAround: false,
    };
    arc.evaluate({ path: hit, radius: 2 });
    expect(arc.arc.object.visible).toBe(false);
    expect(arc.arc.line.geometry.instanceCount).toBe(0);
    arc.dispose();
    assets.dispose();
  });

  it("builds correct sector boundary vertices from failed, wrapping, captured and full intervals", () => {
    const assets = new VisualAssets();
    const sector = new OwnershipSector(assets, { samples: 40 });
    const virtual = simulation.scenarios.virtualNodeScaling;
    const b = failure.redistribution.formerOwnershipIntervals[0]!;
    const seam = failure.before.ownershipIntervals[0]!;
    const full = {
      ...b,
      coversEntireRing: true,
      endHashInclusive: b.startHashExclusive,
      fractionOfRing: 1,
    };
    for (const interval of [
      b,
      seam,
      ...virtual.redistribution.newlyCapturedOwnershipIntervals,
      full,
    ]) {
      sector.evaluate({ interval, radius: 2, progress: 1 });
      const attr = sector.fill.geometry.getAttribute("position");
      const start = hashAnchor(interval.startHashExclusive, 2);
      const end = hashAnchor(interval.endHashInclusive, 2);
      expect(attr.getX(1)).toBeCloseTo(start.x, 6);
      expect(attr.getY(1)).toBeCloseTo(start.y, 6);
      expect(attr.getX(81)).toBeCloseTo(end.x, 6);
      expect(attr.getY(81)).toBeCloseTo(end.y, 6);
    }
    sector.evaluate({ interval: b, radius: 2, progress: 0 });
    expect(sector.object.visible).toBe(false);
    sector.dispose();
    assets.dispose();
  });
});

describe("responsive layouts", () => {
  it.each(Object.entries(RENDER_PRESETS))(
    "fits a circular ring inside the projected %s safe area",
    (preset, size) => {
      const camera = new CameraRig();
      camera.resize(size.width / size.height);
      const layout = new LayoutManager(size);
      const area = safeWorldArea({
        width: size.width,
        height: size.height,
        preset: preset as keyof typeof RENDER_PRESETS,
        camera,
        layout,
      });
      const radius = fitRingRadius(area.width, area.height);
      const bounds = new Box3(
        new Vector3(-radius, -radius, 0),
        new Vector3(radius, radius, 0),
      ).translate(area.center);
      expect(layout.clips(bounds, camera.camera)).toBe(false);
      expect(area.landscape).toBe(preset === "landscape");
    },
  );

  it("fits server rows and interpolates a bucket reindex by stable server ID", () => {
    const before = layoutRow(["A", "B", "C"], 5.9, 1.85);
    const after = layoutRow(["A", "C"], 5.9, 1.85);
    expect(layoutRow(["A", "B", "C", "D", "E"], 5, 1.2)[0]?.scale).toBeLessThan(
      1,
    );
    const midway = interpolateRows(before, after, 0.5);
    expect(midway.find((item) => item.id === "B")?.opacity).toBe(0.5);
    expect(midway.find((item) => item.id === "C")?.x).toBeLessThan(
      before[2]!.x,
    );
  });

  it("places clustered labels deterministically without moving anchors", () => {
    const requests = [35, 40, 45].map((deg, i) => ({
      id: String(i),
      anchor: hashAnchor(degreesToHash(deg), 2.1),
      width: 0.49,
      height: 0.26,
      priority: 3 - i,
    }));
    const original = requests.map((item) => item.anchor.toArray());
    const box = { x: -2.97, y: -3.04, width: 5.94, height: 6.08 };
    const first = placeRingLabels(requests, box);
    expect(first).toHaveLength(3);
    expect(placeRingLabels([...requests].reverse(), box)).toEqual(first);
    expect(requests.map((item) => item.anchor.toArray())).toEqual(original);
    expect(new Set(first.map((item) => item.center.y)).size).toBe(3);
  });
});

describe("request streams and effects", () => {
  const start = new Vector3(-2, -1, 0);
  const end = new Vector3(2, 1, 0);
  const line = straightTrajectory(start, end);
  it("samples stable endpoints across all trajectory types", () => {
    const via = new Vector3(0, 0.7, 0);
    const paths = [
      line,
      quadraticTrajectory(start, via, end),
      cubicTrajectory(start, via, via, end),
      piecewiseTrajectory([
        straightTrajectory(start, via),
        straightTrajectory(via, end),
      ]),
    ];
    paths.forEach((path) => {
      expect(path.sample(0)).toEqual(start);
      expect(path.sample(1)).toEqual(end);
    });
    const arc = failure.afterLayout.lookupPaths[0]!;
    expect(clockwiseTrajectory(arc, 2).sample(0)).toEqual(
      hashAnchor(arc.startHash, 2),
    );
  });

  it("packs 300 live requests with stable seeded parameters and clears expired particles", () => {
    const assets = new VisualAssets();
    const stream = new ParticleStream(assets, 42, "test", {
      spawnFrames: 50,
      lifetimeFrames: 210,
    });
    const peer = new ParticleStream(assets, 42, "test", {
      spawnFrames: 50,
      lifetimeFrames: 210,
    });
    expect(peer.parameters).toEqual(stream.parameters);
    const state = { trajectory: line, startFrame: 20 };
    stream.evaluate(state, timeline.context(0));
    expect(stream.mesh.count).toBe(0);
    stream.evaluate(state, timeline.context(100));
    expect(stream.mesh.count).toBe(300);
    const first = Array.from(stream.mesh.instanceMatrix.array);
    stream.evaluate(state, timeline.context(359));
    expect(stream.mesh.count).toBe(0);
    expect(stream.mesh.visible).toBe(false);
    stream.evaluate(state, timeline.context(100));
    expect(Array.from(stream.mesh.instanceMatrix.array)).toEqual(first);
    stream.dispose();
    peer.dispose();
    assets.dispose();
  });

  it("restores shatter state on seeks and finishes pulse and shake at their base values", () => {
    const assets = new VisualAssets();
    const effect = new ShatterEffect(assets, 42, "A");
    effect.evaluate({ progress: 0 });
    expect(effect.object.visible).toBe(false);
    expect(shatterVisibility(0).intact).toBe(1);
    effect.evaluate({ progress: 0.37 });
    const pieces = effect.object.children.map((piece) => [
      ...piece.position.toArray(),
      ...piece.rotation.toArray(),
    ]);
    expect(effect.object.visible).toBe(true);
    expect(pieces).toHaveLength(6);
    effect.evaluate({ progress: 1 });
    expect(effect.object.visible).toBe(false);
    effect.evaluate({ progress: 0.37 });
    expect(
      effect.object.children.map((piece) => [
        ...piece.position.toArray(),
        ...piece.rotation.toArray(),
      ]),
    ).toEqual(pieces);
    expect(scalePing(0.5, 2, 2.3)).toBe(2.3);
    expect(scalePing(1, 2, 2.3)).toBe(2);
    expect(deterministicShake(1.28, 1).toArray()).toEqual([0, 0, 0]);
    expect(
      counterValue({ value: 8, total: 12, format: "fraction", progress: 1 }),
    ).toBe("8 / 12");
    effect.dispose();
    assets.dispose();
  });

  it("retains shared geometry while any scope is using it", () => {
    const assets = new VisualAssets();
    const scope = assets.createScope();
    const geometry = assets.use(scope, "sphere");
    expect(assets.geometry("sphere")).toBe(geometry);
    const released = vi.fn();
    geometry.addEventListener("dispose", released);
    assets.dispose();
    expect(released).not.toHaveBeenCalled();
    scope.dispose();
    expect(released).toHaveBeenCalledOnce();
  });
});
