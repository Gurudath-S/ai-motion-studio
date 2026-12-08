import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { RenderPreset } from "../src/config/renderPresets";
import type {} from "../src/types/browser";
import {
  REVIEW_FRAMES,
  SCENE_REVIEW_FRAMES,
  reviewFilename,
} from "../src/choreography/reviewFrames";
import { modulo } from "../src/scenes/production/model";

const output = join(
  process.env.CAPTURE_REVIEW_ROOT ?? join(process.cwd(), "output"),
  "production-review",
);
const presets = [
  ["draft", 360, 640],
  ["preview", 540, 960],
  ["production", 1080, 1920],
  ["landscape", 1920, 1080],
] as const satisfies readonly (readonly [RenderPreset, number, number])[];

async function open(page: Page) {
  await page.goto("/");
  await page.waitForFunction(() => {
    const api = window.__MOTION_GRAPHICS__;
    return api?.ready || api?.initializationError;
  });
  expect(
    await page.evaluate(() => window.__MOTION_GRAPHICS__.initializationError),
  ).toBeNull();
  expect(await page.evaluate(() => window.__MOTION_GRAPHICS__.mode)).toBe(
    "production",
  );
}

async function render(page: Page, frame: number) {
  return page.evaluate(async (frameIndex) => {
    const api = window.__MOTION_GRAPHICS__;
    await api.renderFrame(frameIndex);
    return api.getFrameInfo()!;
  }, frame);
}

async function screenshot(page: Page, frame: number) {
  const data = await page.evaluate(async (frameIndex) => {
    const api = window.__MOTION_GRAPHICS__;
    const png = await api.captureFrame(frameIndex);
    const dataURL = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(png);
    });
    return {
      png: dataURL.split(",")[1]!,
      frame: api.getFrameInfo()!,
      clipped: api.getDiagnostics()?.essentialContentClipped,
    };
  }, frame);
  expect(data.clipped, `essential content at frame ${frame}`).toBe(false);
  return { png: Buffer.from(data.png, "base64"), frame: data.frame };
}

test("shows production by default and plays forward through all six scene cuts", async ({
  page,
}) => {
  test.setTimeout(90000);
  await open(page);
  await expect(page.locator("[data-timestamp]")).toContainText("Frame 0");
  const chooser = page.locator("#production-cue");
  await chooser.selectOption("180");
  await expect(page.locator("[data-timestamp]")).toContainText("Frame 180");
  expect(
    await page.evaluate(() => window.__MOTION_GRAPHICS__.getActiveCues()),
  ).toEqual([
    expect.objectContaining({
      id: "failure",
      startFrame: 180,
      endFrame: 210,
      progress: 0,
    }),
  ]);
  const cuts = [
    [300, "modulo-routing"],
    [720, "cache-misses"],
    [1260, "ring-morph"],
    [1620, "clockwise-lookup"],
    [2220, "failover"],
    [2760, "virtual-nodes"],
  ] as const;
  await page.locator("#speed").selectOption("2");
  for (const [frame, scene] of cuts) {
    await render(page, frame - 7);
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect
      .poll(() =>
        page.evaluate(
          () => window.__MOTION_GRAPHICS__.getFrameInfo()?.renderedSceneId,
        ),
      )
      .toBe(scene);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
  }
  await page.locator("#safe").check();
  await expect(page.locator(".safe-overlay")).toBeVisible();
  await page.evaluate(() => window.__MOTION_GRAPHICS__.setExportMode(true));
  await expect(chooser).toBeDisabled();
  await expect(page.locator(".safe-overlay")).toBeHidden();
  expect(
    await page.evaluate(() => window.__MOTION_GRAPHICS__.getCanvasInfo()),
  ).toMatchObject({ width: 540, height: 960 });
});

test("reproduces fixture outcomes and keeps board and ring anchors at cuts", async ({
  page,
}) => {
  test.setTimeout(90000);
  await open(page);
  const state = async (frame: number) => (await render(page, frame)).state!;
  const traffic = await state(179);
  expect(traffic).toMatchObject({
    activeServers: ["A", "B", "C"],
  });
  expect(traffic.liveRequests).toBeGreaterThanOrEqual(270);
  expect(traffic.liveRequests).toBeLessThanOrEqual(300);
  expect(await state(180)).toMatchObject({
    activeServers: ["A", "C"],
    failedServer: "B",
    failureStage: "failing",
  });
  expect(await state(240)).toMatchObject({ failureStage: "ghost" });
  expect((await state(299)).board).toEqual((await state(300)).board);
  expect(await state(500)).toMatchObject({
    divisor: 3,
    example: { hash: 4, remainder: 1, destination: "B", confirmed: true },
  });
  const original = await state(719);
  expect(original.assignments).toEqual(
    modulo.before.assignments.map(({ keyId, keyHash, serverId }) => ({
      keyId,
      keyHash,
      serverId,
    })),
  );
  const removed = await state(720);
  expect(removed).toMatchObject({
    divisor: 3,
    activeServers: ["A", "C"],
    failedServer: "B",
    reassigned: 0,
  });
  expect(removed.board).toEqual(original.board);
  expect(await state(989)).toMatchObject({
    divisor: 2,
    reassigned: 8,
    unchanged: 4,
    fromHealthy: 4,
  });
  expect(await state(1050)).toMatchObject({ coldCacheIllustration: true });
  expect(await state(1259)).toMatchObject({ lineReveal: 1 });
  expect(await state(1260)).toMatchObject({
    morphProgress: 0,
    ringClosed: false,
  });
  expect(await state(1499)).toMatchObject({
    morphProgress: 1,
    ringClosed: true,
  });
  const round = await state(1619);
  const blank = await state(1620);
  expect(round).toMatchObject({
    morphProgress: 1,
    ringClosed: true,
    ringCenter: blank.center,
    ringRadius: blank.ringRadius,
  });
  expect(await state(2060)).toMatchObject({
    lookup: { keyId: "K5", serverId: "A", wraps: true },
  });
  const assigned = await state(2219);
  expect(assigned.confirmed).toEqual([
    { keyId: "K1", serverId: "B" },
    { keyId: "K2", serverId: "B" },
    { keyId: "K3", serverId: "C" },
    { keyId: "K4", serverId: "C" },
    { keyId: "K5", serverId: "A" },
  ]);
  const failure = await state(2220);
  expect(failure).toMatchObject({
    keyAnchors: assigned.keyAnchors,
    center: assigned.center,
    activeServers: ["A", "C"],
    failedServer: "B",
  });
  expect((await state(2519)).reroutes).toMatchObject([
    { keyId: "K1", serverId: "C", confirmed: true },
    { keyId: "K2", serverId: "C", confirmed: true },
  ]);
  expect(await state(2639)).toMatchObject({
    reassigned: 2,
    unaffected: 3,
    changedHashes: 0,
  });
  const settled = await state(2759);
  expect(await state(2760)).toMatchObject({
    reset: "topology-reset",
    center: settled.center,
    keyAnchors: settled.keyAnchors,
    tokenAnchors: settled.tokenAnchors,
  });
  const virtual = await state(2899);
  expect(virtual).toMatchObject({ tokenCount: 9, visibleVirtualTokens: 9 });
  const joined = await state(3059);
  expect(joined).toMatchObject({
    tokenCount: 12,
    visibleVirtualTokens: 12,
    reassigned: 1,
    unchanged: 4,
    changedHashes: 0,
    movedExistingTokens: 0,
    keyAnchors: virtual.keyAnchors,
    capturedTokens: ["D1", "D2", "D3"],
    ownershipChange: { key: "K1", from: "B", to: "D" },
  });
  expect(joined.tokenAnchors).toEqual(
    expect.arrayContaining(virtual.tokenAnchors as unknown[]),
  );
  expect(await state(3179)).toMatchObject({
    title: "CONSISTENT HASHING",
    final: true,
  });
});

test("repeats production PNGs after jumping across scenes and reversing within a scene", async ({
  page,
}) => {
  test.setTimeout(90000);
  await open(page);
  await page.evaluate(async () => {
    const api = window.__MOTION_GRAPHICS__;
    await api.setRenderPreset("production");
    await api.setExportMode(true);
  });
  const first = await screenshot(page, 180);
  for (const frame of [2500, 719, 3100, 1260]) await render(page, frame);
  const repeated = await screenshot(page, 180);
  expect(repeated.frame).toEqual(first.frame);
  expect(repeated.png.equals(first.png)).toBe(true);
  const moved = await screenshot(page, 950);
  await render(page, 780);
  await render(page, 1030);
  const last = await screenshot(page, 950);
  expect(last.frame).toEqual(moved.frame);
  expect(last.png.equals(moved.png)).toBe(true);
});

test("checks each scene at all four native presets", async ({ page }) => {
  test.setTimeout(90000);
  await open(page);
  for (const [preset, width, height] of presets) {
    await page.evaluate(
      (name) => window.__MOTION_GRAPHICS__.setRenderPreset(name),
      preset,
    );
    for (const frame of SCENE_REVIEW_FRAMES) {
      await render(page, frame);
      expect(
        await page.evaluate(() => window.__MOTION_GRAPHICS__.getCanvasInfo()),
      ).toEqual({ preset, width, height, pixelRatio: 1 });
      expect(
        await page.evaluate(
          () =>
            window.__MOTION_GRAPHICS__.getDiagnostics()
              ?.essentialContentClipped,
        ),
        `${preset} frame ${frame}`,
      ).toBe(false);
    }
  }
});

test("keeps moving hash labels inside the safe area and confirms K1 only after arrival", async ({
  page,
}) => {
  await open(page);
  for (const preset of ["draft", "preview", "production"] as const) {
    await page.evaluate(
      (name) => window.__MOTION_GRAPHICS__.setRenderPreset(name),
      preset,
    );
    for (const frame of [1363, 1369, 1375, 1381, 1387, 1393]) {
      await render(page, frame);
      expect(
        await page.evaluate(
          () =>
            window.__MOTION_GRAPHICS__.getDiagnostics()
              ?.essentialContentClipped,
        ),
        `${preset} frame ${frame}`,
      ).toBe(false);
    }
  }
  expect((await render(page, 3037)).state).toMatchObject({
    tokenCount: 12,
    visibleReassigned: 0,
    ownershipChange: null,
  });
  expect((await render(page, 3038)).state).toMatchObject({
    tokenCount: 12,
    visibleReassigned: 1,
    ownershipChange: { key: "K1", from: "B", to: "D" },
  });
});

test("repeats the closing title and hook failure after seeking through every scene", async ({
  page,
}) => {
  await open(page);
  await page.evaluate(async () => {
    const api = window.__MOTION_GRAPHICS__;
    await api.setExportMode(true);
    await api.setRenderPreset("draft");
  });
  const ending = await screenshot(page, 3179);
  const failure = await screenshot(page, 180);
  for (const frame of [2450, 719, 1425, 3059, 0, 2219]) {
    await render(page, frame);
    expect(
      await page.evaluate(
        () => window.__MOTION_GRAPHICS__.inspectFrame().invalidNodes,
      ),
    ).toEqual([]);
  }
  const laterEnding = await screenshot(page, 3179);
  const laterFailure = await screenshot(page, 180);
  expect(laterEnding.frame).toEqual(ending.frame);
  expect(laterEnding.png.equals(ending.png)).toBe(true);
  expect(laterFailure.frame).toEqual(failure.frame);
  expect(laterFailure.png.equals(failure.png)).toBe(true);
});

test("writes review PNGs and warmed preview timing samples", async ({
  page,
  browser,
}) => {
  test.skip(
    process.env.CAPTURE_PRODUCTION !== "1",
    "Set CAPTURE_PRODUCTION=1 to write production review assets",
  );
  test.setTimeout(360000);
  await open(page);
  await page.evaluate(() => window.__MOTION_GRAPHICS__.setExportMode(true));
  for (const [preset, width, height] of presets) {
    const directory =
      preset === "production"
        ? join(output, "keyframes")
        : join(output, "presets", preset);
    await mkdir(directory, { recursive: true });
    await page.evaluate(
      (name) => window.__MOTION_GRAPHICS__.setRenderPreset(name),
      preset,
    );
    const frames =
      preset === "production" ? REVIEW_FRAMES : SCENE_REVIEW_FRAMES;
    for (const frame of frames) {
      const { png } = await screenshot(page, frame);
      expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([
        width,
        height,
      ]);
      await writeFile(join(directory, reviewFilename(frame)), png);
    }
  }
  const samples = [];
  for (const preset of ["draft", "preview"] as const) {
    await page.evaluate(
      (name) => window.__MOTION_GRAPHICS__.setRenderPreset(name),
      preset,
    );
    for (const frame of SCENE_REVIEW_FRAMES) {
      const sample = await page.evaluate(async (index) => {
        const api = window.__MOTION_GRAPHICS__;
        await api.renderFrame(index);
        const frameMs = [];
        for (let run = 0; run < 12; run++) {
          await api.renderFrame(index - (run % 2));
          frameMs.push(api.getDiagnostics()!.frameMs);
        }
        const diagnostics = api.getDiagnostics()!;
        frameMs.sort((a, b) => a - b);
        return {
          scene: api.getFrameInfo()!.sceneId,
          frame: index,
          drawCalls: diagnostics.drawCalls,
          medianFrameMs: (frameMs[5]! + frameMs[6]!) / 2,
          p95FrameMs: frameMs[11],
          samples: frameMs.length,
        };
      }, frame);
      samples.push({ preset, ...sample });
    }
  }
  await writeFile(
    join(output, "performance.json"),
    JSON.stringify(
      {
        browser: `Chromium ${browser.version()}`,
        renderer: "SwiftShader",
        scope:
          "Warm CPU scene evaluation and render submission. Twelve samples alternate between each review frame and its predecessor.",
        samples,
      },
      null,
      2,
    ) + "\n",
  );
});
