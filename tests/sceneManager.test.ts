import { describe, expect, it, vi } from "vitest";
import { CameraRig } from "../src/engine/CameraRig";
import { ResourceManager } from "../src/engine/ResourceManager";
import { SceneManager } from "../src/engine/SceneManager";
import { Timeline } from "../src/engine/Timeline";
import { LayoutManager } from "../src/layout/LayoutManager";
import type { FrameContext } from "../src/engine/FrameContext";
import type { ViewportContext } from "../src/scenes/Scene";

const timeline = new Timeline(60, 1, [
  { id: "first", startFrame: 0, endFrame: 30 },
  { id: "second", startFrame: 30, endFrame: 60 },
]);
const canvasSize = { width: 540, height: 960 };
const viewport: ViewportContext = {
  ...canvasSize,
  preset: "preview",
  layout: new LayoutManager(canvasSize),
  camera: new CameraRig(),
};

describe("scene lifecycle", () => {
  it("seeks directly, evaluates both transition participants with one clock, and disposes replacements", async () => {
    const makeScene = () => ({
      initialize: vi.fn(),
      evaluate: vi.fn((frame: FrameContext) => ({
        state: { local: frame.localFrame },
      })),
      onResize: vi.fn(),
      dispose: vi.fn(),
    });
    const first = makeScene();
    const second = makeScene();
    const transition = {
      initialize: vi.fn(),
      evaluate: vi.fn(),
      dispose: vi.fn(),
    };
    const manager = new SceneManager(timeline, viewport, 42);
    manager.register({ id: "first", create: () => first });
    manager.register({ id: "second", create: () => second });
    manager.registerTransition({
      from: "first",
      to: "second",
      startFrame: 27,
      endFrame: 33,
      create: () => transition,
    });

    expect(await manager.evaluate(46)).toMatchObject({
      ownerId: "second",
      state: { local: 16 },
    });
    expect(first.initialize).not.toHaveBeenCalled();
    expect(await manager.evaluate(30)).toMatchObject({
      ownerId: "second",
      state: { local: 0 },
    });
    expect(transition.evaluate).toHaveBeenLastCalledWith(
      expect.objectContaining({
        frameIndex: 30,
        ownerId: "second",
        outgoing: expect.objectContaining({
          frame: expect.objectContaining({ frameIndex: 30, localFrame: 30 }),
        }),
        incoming: expect.objectContaining({
          frame: expect.objectContaining({ frameIndex: 30, localFrame: 0 }),
        }),
      }),
    );
    expect(await manager.evaluate(28)).toMatchObject({
      ownerId: "first",
      state: { local: 28 },
    });
    expect(transition.initialize).toHaveBeenCalledTimes(1);
    await manager.evaluate(12);
    expect(
      manager.world.children
        .filter((group) => group.visible)
        .map((group) => group.name),
    ).toEqual(["first"]);
    const replacement = makeScene();
    await manager.replace({ id: "second", create: () => replacement });
    expect(second.dispose).toHaveBeenCalledOnce();
    await manager.evaluate(42);
    expect(replacement.evaluate).toHaveBeenCalledOnce();
    manager.disposeInstances();
    expect(manager.world.children).toHaveLength(0);
    expect(replacement.dispose).toHaveBeenCalledOnce();
    expect(transition.dispose).toHaveBeenCalledOnce();
  });

  it("cleans up failed mounts and permits retry", async () => {
    const manager = new SceneManager(timeline, viewport, 42, {
      id: "fallback",
      create: () => ({ initialize() {}, evaluate() {} }),
    });
    const dispose = vi.fn();
    const initialize = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error("asset error");
      })
      .mockImplementationOnce(() => undefined);
    manager.register({
      id: "first",
      create: () => ({ initialize, evaluate() {}, dispose }),
    });
    await expect(manager.evaluate(4)).rejects.toThrow("asset error");
    expect(dispose).toHaveBeenCalledOnce();
    expect(manager.world.children).toHaveLength(0);
    await expect(manager.evaluate(4)).resolves.toMatchObject({
      renderedSceneId: "first",
    });
    await expect(manager.evaluate(44)).resolves.toMatchObject({
      renderedSceneId: "fallback",
    });
    manager.disposeInstances();
    expect(dispose).toHaveBeenCalledTimes(2);
  });

  it("keeps shared resources live until their final scope is released", () => {
    const manager = new ResourceManager();
    const a = manager.createScope();
    const b = manager.createScope();
    const item = { dispose: vi.fn() };
    a.use(item);
    a.use(item);
    b.use(item);
    a.dispose();
    a.dispose();
    expect(item.dispose).not.toHaveBeenCalled();
    b.dispose();
    expect(item.dispose).toHaveBeenCalledOnce();
  });
});
