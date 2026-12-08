import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import type { RenderPreset } from "../src/config/renderPresets";
import type {
  ShowcaseId,
  ShowcasePatch,
} from "../src/showcase/ShowcaseRegistry";
import type {} from "../src/types/browser";

async function openShowcase(page: Page): Promise<void> {
  await page.goto("/showcase");
  await page.waitForFunction(
    () =>
      window.__MOTION_GRAPHICS__?.ready ||
      window.__MOTION_GRAPHICS__?.initializationError,
  );
  expect(
    await page.evaluate(() => ({
      ready: window.__MOTION_GRAPHICS__.ready,
      error: window.__MOTION_GRAPHICS__.initializationError,
      hasShowcase: !!window.__MOTION_GRAPHICS__.showcase,
    })),
  ).toEqual({ ready: true, error: null, hasShowcase: true });
}

async function select(page: Page, id: ShowcaseId, patch: ShowcasePatch) {
  return page.evaluate(
    async ({ id, patch }) => {
      const api = window.__MOTION_GRAPHICS__;
      await api.showcase!.selectShowcase(id);
      await api.showcase!.setShowcaseState(patch);
      return { state: api.getFrameInfo()?.state, stats: api.getDiagnostics() };
    },
    { id, patch },
  );
}

async function png(page: Page): Promise<Buffer> {
  const data = await page.evaluate(async () => {
    const blob = await window.__MOTION_GRAPHICS__.captureFrame();
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  });
  return Buffer.from(data.split(",")[1]!, "base64");
}

test("centers the artwork horizontally within the portrait canvas", async ({
  page,
}) => {
  await openShowcase(page);
  const result = await select(page, "hashing", {
    variant: "number-line",
    progress: 1,
  });
  expect(result.stats?.essentialContentClipped).toBe(false);
  const offset = await page.evaluate(async () => {
    const frame = await window.__MOTION_GRAPHICS__.captureFrame();
    const bitmap = await createImageBitmap(frame);
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d")!;
    context.drawImage(bitmap, 0, 0);
    bitmap.close();
    const pixels = context.getImageData(
      0,
      Math.floor(canvas.height * 0.38),
      canvas.width,
      Math.ceil(canvas.height * 0.13),
    ).data;
    let left = canvas.width;
    let right = -1;
    for (let i = 0; i < pixels.length; i += 4) {
      if (pixels[i]! < 60 && pixels[i + 1]! > 150 && pixels[i + 2]! > 150) {
        const x = (i / 4) % canvas.width;
        left = Math.min(left, x);
        right = Math.max(right, x);
      }
    }
    if (right <= left) throw new Error("The cyan number line was not found");
    return (left + right + 1) / 2 - canvas.width / 2;
  });
  expect(Math.abs(offset)).toBeLessThanOrEqual(1);
});

test("shares preview controls and renders the same shatter frame after a backward seek", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error" && message.text().includes("THREE."))
      errors.push(message.text());
  });
  await openShowcase(page);
  await page.locator("#showcase-component").selectOption("effects");
  await expect
    .poll(() =>
      page.evaluate(
        () => window.__MOTION_GRAPHICS__.getFrameInfo()?.state?.showcase,
      ),
    )
    .toBe("effects");
  const a = await select(page, "effects", {
    variant: "shatter",
    progress: 0.42,
  });
  expect(a.state).toMatchObject({ fragments: 6, status: "failed" });
  const first = await png(page);
  expect((await select(page, "effects", { progress: 1 })).state).toMatchObject({
    fragments: 0,
    status: "ghost",
  });
  expect((await select(page, "effects", { progress: 0 })).state).toMatchObject({
    fragments: 0,
    status: "healthy",
  });
  const back = await select(page, "effects", { progress: 0.42 });
  expect(back.state).toEqual(a.state);
  expect((await png(page)).equals(first)).toBe(true);
  await page.locator("#safe").check();
  await expect(page.locator(".safe-overlay")).toBeVisible();
  await page.evaluate(() => window.__MOTION_GRAPHICS__.setExportMode(true));
  await expect(page.locator(".safe-overlay")).toBeHidden();
  await expect(page.locator("#showcase-component")).toBeDisabled();
  expect(errors).toEqual([]);
});

test("uses simulation destinations and preserves anchors at each output preset", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openShowcase(page);
  const modulo = await select(page, "modulo", {
    variant: "after",
    progress: 1,
  });
  expect(modulo.state).toMatchObject({
    moved: 8,
    unchanged: 4,
    fromHealthy: 4,
    divisor: 2,
  });
  const before = await select(page, "consistent", {
    variant: "before",
    progress: 1,
  });
  const after = await select(page, "consistent", {
    variant: "after",
    progress: 1,
  });
  expect(after.state).toMatchObject({
    moved: 2,
    destination: "C",
    sweep: expect.closeTo(205, 6),
  });
  expect(after.state?.keyPositions).toEqual(before.state?.keyPositions);
  const initial = await select(page, "virtual", {
    variant: "before",
    progress: 1,
  });
  const scaled = await select(page, "virtual", {
    variant: "after",
    progress: 1,
  });
  expect(initial.state).toMatchObject({ tokenCount: 9, moved: 0 });
  expect(scaled.state).toMatchObject({ tokenCount: 12, moved: 1, labels: 17 });
  expect(scaled.state?.keyPositions).toEqual(initial.state?.keyPositions);
  const initialTokens = initial.state?.tokenPositions;
  expect(Array.isArray(initialTokens)).toBe(true);
  expect(scaled.state?.tokenPositions).toEqual(
    expect.arrayContaining(initialTokens as unknown[]),
  );
  for (const preset of [
    "draft",
    "preview",
    "production",
    "landscape",
  ] as const) {
    await page.evaluate(
      (preset) => window.__MOTION_GRAPHICS__.setRenderPreset(preset),
      preset,
    );
    const result = await page.evaluate(() => ({
      stats: window.__MOTION_GRAPHICS__.getDiagnostics(),
      state: window.__MOTION_GRAPHICS__.getFrameInfo()?.state,
    }));
    expect(result.stats?.essentialContentClipped, preset).toBe(false);
    expect(result.state?.labels, preset).toBe(17);
  }
});

test("repeated showcase and preset switches reclaim GPU geometry and keep a single playback path", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openShowcase(page);
  const pause = async () => {
    await page.getByRole("button", { name: "Play", exact: true }).click();
    await expect
      .poll(() =>
        page.evaluate(
          () => window.__MOTION_GRAPHICS__.getFrameInfo()?.frameIndex,
        ),
      )
      .toBeGreaterThan(0);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
    const stopped = await page.evaluate(
      () => window.__MOTION_GRAPHICS__.getFrameInfo()?.frameIndex,
    );
    await expect
      .poll(() =>
        page.evaluate(
          () => window.__MOTION_GRAPHICS__.getFrameInfo()?.frameIndex,
        ),
      )
      .toBe(stopped);
  };
  const baseline = await select(page, "particles", {
    variant: "stream",
    progress: 0.46,
  });
  expect(baseline.state).toMatchObject({ instances: 300, capacity: 300 });
  for (let pass = 0; pass < 3; pass++) {
    await select(page, "virtual", { variant: "after" });
    await page.evaluate(async () => {
      await window.__MOTION_GRAPHICS__.setRenderPreset("draft");
      await window.__MOTION_GRAPHICS__.setRenderPreset("preview");
    });
    const next = await select(page, "particles", {
      variant: "stream",
      progress: 0.46,
    });
    expect(next.stats?.geometries).toBe(baseline.stats?.geometries);
    expect(next.stats?.textures).toBe(baseline.stats?.textures);
    expect(next.stats?.drawCalls).toBe(baseline.stats?.drawCalls);
  }
  await select(page, "particles", { progress: 0 });
  await pause();
});

interface Shot {
  readonly file: string;
  readonly id: ShowcaseId;
  readonly variant: string;
  readonly progress: number;
  readonly preset?: RenderPreset;
  readonly reveal?: number;
}
const shots: readonly Shot[] = [
  {
    file: "01-server-healthy",
    id: "infrastructure",
    variant: "server-healthy",
    progress: 1,
  },
  {
    file: "02-server-failed",
    id: "infrastructure",
    variant: "server-failed",
    progress: 1,
  },
  {
    file: "03-server-ghost",
    id: "infrastructure",
    variant: "server-ghost",
    progress: 1,
  },
  {
    file: "04-server-shatter-midpoint",
    id: "effects",
    variant: "shatter",
    progress: 0.45,
  },
  {
    file: "05-database-normal",
    id: "infrastructure",
    variant: "database-normal",
    progress: 1,
  },
  {
    file: "06-database-warning",
    id: "infrastructure",
    variant: "database-warning",
    progress: 0.35,
  },
  {
    file: "07-modulo-processor",
    id: "infrastructure",
    variant: "processor",
    progress: 0.5,
  },
  {
    file: "08-routing-buckets",
    id: "infrastructure",
    variant: "buckets",
    progress: 1,
  },
  {
    file: "09-number-line",
    id: "hashing",
    variant: "number-line",
    progress: 1,
  },
  { file: "10-ring-morph-25", id: "hashing", variant: "morph", progress: 0.25 },
  { file: "11-ring-morph-50", id: "hashing", variant: "morph", progress: 0.5 },
  { file: "12-ring-morph-75", id: "hashing", variant: "morph", progress: 0.75 },
  {
    file: "13-complete-hash-ring",
    id: "hashing",
    variant: "ring",
    progress: 1,
  },
  {
    file: "14-clockwise-lookup",
    id: "hashing",
    variant: "lookup",
    progress: 0.8,
    reveal: 1,
  },
  {
    file: "15-wraparound-lookup",
    id: "hashing",
    variant: "wrap",
    progress: 0.8,
    reveal: 1,
  },
  {
    file: "16-long-clockwise-failover-arc",
    id: "hashing",
    variant: "failover",
    progress: 0.8,
    reveal: 1,
  },
  {
    file: "17-ownership-sector",
    id: "hashing",
    variant: "ownership",
    progress: 1,
    reveal: 1,
  },
  {
    file: "18-virtual-node",
    id: "hashing",
    variant: "virtual-node",
    progress: 0.8,
  },
  {
    file: "19-dense-virtual-node-layout",
    id: "virtual",
    variant: "after",
    progress: 0.9,
    preset: "preview",
  },
  {
    file: "20-request-particle-stream",
    id: "particles",
    variant: "stream",
    progress: 0.46,
  },
  {
    file: "21-split-flap-transition",
    id: "typography",
    variant: "flap",
    progress: 0.36,
    preset: "production",
  },
  {
    file: "22-animated-counter",
    id: "typography",
    variant: "counter",
    progress: 1,
    preset: "production",
  },
  {
    file: "23-modulo-initial",
    id: "modulo",
    variant: "before",
    progress: 1,
    preset: "production",
  },
  {
    file: "24-modulo-after-failure",
    id: "modulo",
    variant: "after",
    progress: 1,
    preset: "production",
  },
  {
    file: "25-consistent-hashing-initial",
    id: "consistent",
    variant: "before",
    progress: 1,
    preset: "production",
  },
  {
    file: "26-consistent-hashing-after-failure",
    id: "consistent",
    variant: "after",
    progress: 1,
    preset: "production",
  },
  {
    file: "27-virtual-nodes-initial",
    id: "virtual",
    variant: "before",
    progress: 1,
    preset: "production",
  },
  {
    file: "28-virtual-nodes-after-scaling",
    id: "virtual",
    variant: "after",
    progress: 1,
    preset: "production",
  },
  {
    file: "29-connection-types",
    id: "connections",
    variant: "overview",
    progress: 0.65,
  },
  {
    file: "30-request-redirection",
    id: "particles",
    variant: "redirect",
    progress: 0.65,
  },
  {
    file: "31-typography-phone-size",
    id: "typography",
    variant: "overview",
    progress: 0.5,
    preset: "draft",
  },
  {
    file: "32-typography-production",
    id: "typography",
    variant: "overview",
    progress: 0.5,
    preset: "production",
  },
  {
    file: "33-physical-server-association",
    id: "virtual",
    variant: "associations",
    progress: 1,
    preset: "landscape",
  },
  {
    file: "34-server-joining",
    id: "infrastructure",
    variant: "server-joining",
    progress: 0.67,
  },
  {
    file: "35-feedback-pulse",
    id: "effects",
    variant: "pulse",
    progress: 0.49,
  },
  {
    file: "36-request-straight",
    id: "particles",
    variant: "straight",
    progress: 0.47,
  },
  {
    file: "37-request-bezier",
    id: "particles",
    variant: "bezier",
    progress: 0.47,
  },
  {
    file: "38-request-clockwise",
    id: "particles",
    variant: "clockwise",
    progress: 0.47,
  },
  {
    file: "39-failed-request",
    id: "particles",
    variant: "failed",
    progress: 0.77,
  },
  { file: "40-number-ring-seam", id: "hashing", variant: "morph", progress: 1 },
];
test("captures the component review images and records representative preview timings", async ({
  page,
}) => {
  test.skip(
    process.env.CAPTURE_COMPONENTS !== "1",
    "Set CAPTURE_COMPONENTS=1 to save the review images",
  );
  test.setTimeout(300_000);
  await openShowcase(page);
  await page.evaluate(() => window.__MOTION_GRAPHICS__.setExportMode(true));
  const output = join(
    process.env.CAPTURE_REVIEW_ROOT ?? join(process.cwd(), "output"),
    "component-review",
  );
  await mkdir(output, { recursive: true });
  const failures: string[] = [];
  const dimensions = {
    draft: [360, 640],
    preview: [540, 960],
    production: [1080, 1920],
    landscape: [1920, 1080],
  } as const;
  for (const shot of shots) {
    const preset = shot.preset ?? "preview";
    await page.evaluate(
      (preset) => window.__MOTION_GRAPHICS__.setRenderPreset(preset),
      preset,
    );
    const result = await select(page, shot.id, {
      variant: shot.variant,
      progress: shot.progress,
      reveal: shot.reveal ?? null,
    });
    if (result.stats?.essentialContentClipped !== false)
      failures.push(shot.file);
    const image = await png(page);
    expect([image.readUInt32BE(16), image.readUInt32BE(20)], shot.file).toEqual(
      dimensions[preset],
    );
    await writeFile(join(output, shot.file + ".png"), image);
  }
  expect(failures, "captures should respect the projected safe area").toEqual(
    [],
  );

  await page.evaluate(() =>
    window.__MOTION_GRAPHICS__.setRenderPreset("preview"),
  );
  const workloads = [
    {
      id: "particles",
      variant: "stream",
      frames: [118, 124, 132, 140, 148, 156, 164, 172, 180],
    },
    {
      id: "virtual",
      variant: "after",
      frames: [180, 181, 182, 183, 184, 185, 186, 187, 188],
    },
  ] as const;
  const measurements = [];
  for (const workload of workloads) {
    const values = await page.evaluate(async ({ id, variant, frames }) => {
      const api = window.__MOTION_GRAPHICS__;
      const showcase = api.showcase!;
      await showcase.selectShowcase(id);
      await showcase.setShowcaseState({ variant, progress: 0.4 });
      const samples = [];
      for (const frame of frames) {
        await showcase.renderShowcaseFrame(frame);
        samples.push(api.getDiagnostics()!);
      }
      return samples;
    }, workload);
    measurements.push({
      id: workload.id,
      variant: workload.variant,
      frames: workload.frames,
      samples: values,
      medianMs: values.map((value) => value.frameMs).sort((a, b) => a - b)[
        Math.floor(values.length / 2)
      ],
    });
  }
  await writeFile(
    join(output, "performance.json"),
    JSON.stringify(
      { renderer: "Chromium SwiftShader", canvas: "540x960", measurements },
      null,
      2,
    ) + "\n",
  );
});
