import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type {} from "../src/types/browser";

const frames = [0, 60, 120, 180, 240, 300, 360, 420, 480, 540, 599];

async function open(page: Page): Promise<void> {
  await page.goto("/diagnostic");
  await page.waitForFunction(() => {
    const api = window.__MOTION_GRAPHICS__;
    return api?.ready || api?.initializationError;
  });
  const error = await page.evaluate(
    () => window.__MOTION_GRAPHICS__.initializationError,
  );
  expect(error).toBeNull();
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeEnabled();
}

async function render(page: Page, frame: number) {
  return page.evaluate(async (index) => {
    const api = window.__MOTION_GRAPHICS__;
    await api.renderFrame(index);
    return api.getFrameInfo();
  }, frame);
}

test("initializes and renders arbitrary frames, rejects invalid frames, and switches all presets", async ({
  page,
  baseURL,
}) => {
  const errors: string[] = [];
  const remote: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (
      /^https?:/.test(request.url()) &&
      new URL(request.url()).origin !== new URL(baseURL!).origin
    ) {
      remote.push(request.url());
    }
  });
  await open(page);
  expect(
    await page.evaluate(() => window.__MOTION_GRAPHICS__.getCanvasInfo()),
  ).toEqual({
    width: 540,
    height: 960,
    preset: "preview",
    pixelRatio: 1,
  });
  const state = await render(page, 2000);
  expect(state).toMatchObject({
    frameIndex: 2000,
    totalFrames: 3180,
    sceneId: "clockwise-lookup",
    renderedSceneId: "diagnostic",
    state: { diagnosticFrame: 200 },
  });
  const last = await render(page, 3179);
  expect(last).toMatchObject({
    sceneId: "virtual-nodes",
    sceneProgress: 1,
    localFrame: 419,
  });
  await expect(render(page, 3180)).rejects.toThrow("outside 0");
  for (const [preset, width, height] of [
    ["draft", 360, 640],
    ["production", 1080, 1920],
    ["landscape", 1920, 1080],
    ["preview", 540, 960],
  ] as const) {
    const view = await page.evaluate(async (name) => {
      const api = window.__MOTION_GRAPHICS__;
      await api.setRenderPreset(name);
      return {
        dimensions: api.getCanvasInfo(),
        clipped: api.getDiagnostics()?.essentialContentClipped,
        state: api.getFrameInfo(),
      };
    }, preset);
    expect(view.dimensions).toEqual({ width, height, preset, pixelRatio: 1 });
    expect(view.clipped).toBe(false);
    expect(view.state).toEqual(last);
  }
  expect(errors).toEqual([]);
  expect(remote).toEqual([]);
});

test("captures synchronized text and exactly repeats a frame after unrelated seeks", async ({
  page,
}) => {
  await open(page);
  await page.evaluate(async () =>
    window.__MOTION_GRAPHICS__.setExportMode(true),
  );
  const initial = await render(page, 120);
  const canvas = page.locator("canvas");
  const a = await canvas.screenshot();
  expect((await render(page, 450))?.state?.particlesVisible).toBe(true);
  expect((await render(page, 20))?.state?.label).toBe("INITIALIZING");
  expect((await render(page, 590))?.state).toMatchObject({
    label: "ENGINE READY",
    renderedCounter: "099",
  });
  const bState = await render(page, 120);
  const b = await canvas.screenshot();
  expect(bState).toEqual(initial);
  expect(
    b.equals(a),
    "The same Chromium renderer must produce identical canvas screenshots",
  ).toBe(true);
  const direct = await render(page, 540);
  expect(direct?.state).toMatchObject({
    label: "ENGINE READY",
    renderedCounter: "051",
  });
  expect((await render(page, 539))?.state).toMatchObject({
    label: "INITIALIZING",
    renderedCounter: "048",
  });
  expect(await render(page, 540)).toEqual(direct);
});

test("preview controls seek, step, play and yield to export mode", async ({
  page,
}) => {
  await open(page);
  await page.locator("#safe").check();
  await expect(page.locator(".safe-overlay")).toBeVisible();
  await page.locator("#scene").selectOption("failover");
  await expect(page.locator("[data-timestamp]")).toContainText("Frame 2220");
  await page.getByRole("button", { name: "Previous frame" }).click();
  await expect(page.locator("[data-timestamp]")).toContainText("Frame 2219");
  await page.getByRole("button", { name: "Next frame" }).click();
  await expect(page.locator("[data-timestamp]")).toContainText("Frame 2220");
  await page.getByRole("button", { name: "Restart" }).click();
  await expect(page.locator("[data-timestamp]")).toContainText("Frame 0");
  await page.locator("#speed").selectOption("2");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__MOTION_GRAPHICS__.getFrameInfo()?.frameIndex ?? 0,
      ),
    )
    .toBeGreaterThan(0);
  await page.evaluate(async () =>
    window.__MOTION_GRAPHICS__.setExportMode(true),
  );
  await render(page, 540);
  await expect(page.locator(".safe-overlay")).toBeHidden();
  await expect(page.locator(".diagnostics")).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeDisabled();
  await expect(page.locator("[data-timestamp]")).toContainText("Frame 540");
  await page.evaluate(async () =>
    window.__MOTION_GRAPHICS__.setExportMode(false),
  );
  await expect(page.locator(".safe-overlay")).toBeVisible();
  const scrubber = page.locator("#scrubber");
  await scrubber.focus();
  await scrubber.press("End");
  await expect(page.locator("[data-timestamp]")).toContainText("Frame 3179");
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeDisabled();
  await render(page, 3176);
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(page.locator("[data-timestamp]")).toContainText("Frame 3179");
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeDisabled();
});

test("bloom and grid toggles preserve the canvas edge color", async ({
  page,
}) => {
  await open(page);
  const sample = () =>
    page.evaluate(async () => {
      const blob = await window.__MOTION_GRAPHICS__.captureFrame(420);
      const image = await createImageBitmap(blob);
      const c = new OffscreenCanvas(image.width, image.height);
      const ctx = c.getContext("2d");
      if (!ctx) throw new Error("Could not inspect rendered pixels");
      ctx.drawImage(image, 0, 0);
      image.close();
      const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
      let energy = 0;
      for (let i = 1; i < pixels.length; i += 4) energy += pixels[i] ?? 0;
      return { corner: Array.from(pixels.slice(0, 4)), energy };
    });
  const on = await sample();
  await page.locator("#bloom").uncheck();
  const off = await sample();
  expect(on.energy).toBeGreaterThan(off.energy);
  expect(on.corner).toEqual([11, 14, 20, 255]);
  expect(off.corner).toEqual(on.corner);
  await page.locator("#grid").uncheck();
  const flat = await sample();
  expect(flat.corner).toEqual(on.corner);
  expect(flat.energy).toBeLessThan(off.energy);
});

test("captures the eleven requested diagnostic frames at native production resolution", async ({
  page,
}) => {
  test.skip(
    process.env.CAPTURE_DIAGNOSTIC !== "1",
    "Set CAPTURE_DIAGNOSTIC=1 to write production PNGs",
  );
  test.setTimeout(180_000);
  await open(page);
  await page.evaluate(async () => {
    const api = window.__MOTION_GRAPHICS__;
    await api.setExportMode(true);
    await api.setRenderPreset("production");
  });
  const destination = join(
    process.env.CAPTURE_REVIEW_ROOT ?? join(process.cwd(), "output"),
    "diagnostic",
  );
  await mkdir(destination, { recursive: true });
  for (const frame of frames) {
    const result = await page.evaluate(async (index) => {
      const api = window.__MOTION_GRAPHICS__;
      const blob = await api.captureFrame(index);
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
      });
      return {
        data,
        clipped: api.getDiagnostics()?.essentialContentClipped,
        frame: api.getFrameInfo()?.frameIndex,
      };
    }, frame);
    expect(result.frame).toBe(frame);
    expect(result.clipped, `Essential bounds at frame ${frame}`).toBe(false);
    const png = Buffer.from(result.data.split(",")[1]!, "base64");
    expect(png.readUInt32BE(16)).toBe(1080);
    expect(png.readUInt32BE(20)).toBe(1920);
    await writeFile(
      join(destination, `frame-${String(frame).padStart(4, "0")}.png`),
      png,
    );
  }
});
