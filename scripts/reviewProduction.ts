import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import type { RenderPreset } from "../src/config/renderPresets.ts";
import type {} from "../src/types/browser.ts";
import { productionTimeline } from "../src/choreography/production.ts";
import { reviewFilename } from "../src/choreography/reviewFrames.ts";

const { values } = parseArgs({
  options: {
    url: {
      type: "string",
      default: process.env.E2E_PREVIEW_URL ?? "http://localhost:5173/",
    },
    output: { type: "string", default: "output/quality-review" },
    stage: { type: "string", default: "after" },
    frames: { type: "string" },
    "draft-video": { type: "boolean" },
    "video-only": { type: "boolean" },
    ffmpeg: { type: "string", default: process.env.FFMPEG_PATH ?? "ffmpeg" },
  },
});
const scenes = productionTimeline.scenes;
const total = productionTimeline.totalFrames;
const cuts = scenes.slice(1).map((scene) => scene.startFrame);
const boundaries = cuts.flatMap((frame) => [
  frame - 18,
  frame - 1,
  frame,
  frame + 18,
]);
const master = [90, 450, 1050, 1425, 1895, 2450, 3059];
const representative = [
  0, 90, 180, 195, 240, 390, 450, 502, 570, 810, 870, 900, 989, 1050, 1350,
  1425, 1499, 1860, 1895, 2075, 2150, 2220, 2240, 2350, 2450, 2519, 2640, 2784,
  2884, 2975, 3030, 3059, 3119, 3179,
];
const comparisons = [
  90, 195, 450, 900, 1050, 1425, 1499, 1895, 2075, 2240, 2450, 2640, 2884, 2975,
  3179,
];
const root = resolve(values.output);
const baseline = values.stage === "before";
if (!baseline && values.stage !== "after")
  throw new Error("--stage must be before or after");
if (baseline && (values["draft-video"] || values["video-only"]))
  throw new Error("Use the after stage for the complete review video");
const stage = join(root, values.stage);
if (baseline && existsSync(stage))
  throw new Error("Baseline exists. Choose an unused --output directory.");

function requestedFrames(specification = "") {
  const frames: number[] = [];
  for (const item of specification.split(",").filter(Boolean)) {
    const match = /^(\d+)(?:-(\d+))?$/.exec(item.trim());
    if (!match)
      throw new Error(
        "Frame selections use comma-separated indices and inclusive ranges",
      );
    const first = Number(match[1]),
      last = Number(match[2] ?? match[1]);
    if (first > last || last >= total)
      throw new RangeError(
        "Frame selection falls outside the production timeline",
      );
    for (let frame = first; frame <= last; frame++) frames.push(frame);
  }
  return frames;
}

async function usePreset(page: Page, preset: RenderPreset) {
  await page.evaluate(
    (name) => window.__MOTION_GRAPHICS__.setRenderPreset(name),
    preset,
  );
}

async function capture(page: Page, frames: readonly number[], verify = false) {
  return page.evaluate(
    async ({ indices, verify }) => {
      const api = window.__MOTION_GRAPHICS__;
      const records = [];
      for (const frame of indices) {
        const blob = await api.captureFrame(frame);
        const png = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]!);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
        const info = api.getFrameInfo()!;
        const diagnostics = api.getDiagnostics()!;
        const health = verify ? api.inspectFrame() : null;
        const invalidState =
          (verify && !Number.isFinite(info.sceneProgress)) ||
          info.frameIndex !== frame ||
          info.totalFrames !== 3180 ||
          info.sceneId !== info.renderedSceneId;
        records.push({
          frame,
          png,
          clipped: diagnostics.essentialContentClipped,
          scene: info.sceneId,
          health,
          invalidState,
        });
      }
      return records;
    },
    { indices: frames, verify },
  );
}

async function saveFrames(
  page: Page,
  preset: RenderPreset,
  frames: readonly number[],
  folder: string,
) {
  await mkdir(folder, { recursive: true });
  await usePreset(page, preset);
  for (let i = 0; i < frames.length; i += 6) {
    for (const { frame, png } of await capture(page, frames.slice(i, i + 6))) {
      await writeFile(
        join(folder, reviewFilename(frame)),
        Buffer.from(png, "base64"),
      );
    }
  }
}

interface Tile {
  label: string;
  file: string;
}

async function sheet(
  page: Page,
  output: string,
  title: string,
  tiles: readonly Tile[],
  width: number,
  columns: number,
) {
  if (!tiles.length) return;
  const items = await Promise.all(
    tiles.map(async ({ label, file }) => ({
      label,
      png: (await readFile(file)).toString("base64"),
    })),
  );
  const png = await page.evaluate(
    async ({ title, items, width, columns }) => {
      const height = Math.round((width * 16) / 9);
      const gap = 12;
      const header = 52;
      const canvas = document.createElement("canvas");
      canvas.width = gap + columns * (width + gap);
      canvas.height =
        header + Math.ceil(items.length / columns) * (height + 38);
      const context = canvas.getContext("2d")!;
      context.fillStyle = "#151a22";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#f8fafc";
      context.font = "600 18px system-ui";
      context.fillText(title, gap, 32);
      context.font = "13px system-ui";
      context.imageSmoothingQuality = "high";
      for (const [index, item] of items.entries()) {
        const tile = new Image();
        tile.src = "data:image/png;base64," + item.png;
        await tile.decode();
        const x = gap + (index % columns) * (width + gap);
        const y = header + Math.floor(index / columns) * (height + 38);
        context.drawImage(tile, x, y, width, height);
        context.fillText(item.label, x, y + height + 20, width);
      }
      return canvas.toDataURL("image/png").split(",")[1]!;
    },
    { title, items, width, columns },
  );
  await writeFile(output, Buffer.from(png, "base64"));
}

async function createSheets(browser: Browser, frames: readonly number[]) {
  const output = join(stage, "contact-sheets");
  const native = (frame: number) =>
    join(stage, "keyframes", reviewFilename(frame));
  const label = (frame: number) => "Frame " + String(frame).padStart(4, "0");
  const tiles = (indices: readonly number[]) =>
    indices.map((frame) => ({ file: native(frame), label: label(frame) }));
  const page = await browser.newPage();
  try {
    await mkdir(output, { recursive: true });
    for (const scene of scenes) {
      const items = tiles(
        frames.filter(
          (frame) => frame >= scene.startFrame && frame < scene.endFrame,
        ),
      );
      for (let i = 0; i < items.length; i += 16) {
        const suffix = i ? `-${i / 16 + 1}` : "";
        await sheet(
          page,
          join(output, `contact-${scene.id}${suffix}.png`),
          scene.id.replaceAll("-", " "),
          items.slice(i, i + 16),
          225,
          4,
        );
      }
    }
    await sheet(
      page,
      join(stage, "storyboard.png"),
      "Consistent Hashing · Production storyboard",
      tiles(master),
      225,
      4,
    );
    await sheet(
      page,
      join(output, "boundaries.png"),
      "Scene boundaries · 18 frames on either side",
      tiles(boundaries),
      150,
      4,
    );
    await sheet(
      page,
      join(stage, "mobile-storyboard.png"),
      "Mobile storyboard · 360 × 640 per frame",
      master.map((frame) => ({
        file: join(stage, "mobile", reviewFilename(frame)),
        label: label(frame),
      })),
      360,
      4,
    );
    const comparisonsDir = join(root, "comparisons");
    const paired = comparisons.filter(
      (frame) =>
        !baseline &&
        existsSync(join(root, "before", "keyframes", reviewFilename(frame))),
    );
    if (paired.length) {
      await mkdir(comparisonsDir, { recursive: true });
      for (const frame of paired) {
        await sheet(
          page,
          join(comparisonsDir, reviewFilename(frame)),
          label(frame) + " · Production",
          [
            {
              label: "Before",
              file: join(root, "before", "keyframes", reviewFilename(frame)),
            },
            { label: "After", file: native(frame) },
          ],
          540,
          2,
        );
      }
    }
  } finally {
    await page.close();
  }
}

async function measure(page: Page, browser: string) {
  const presets = ["draft", "preview", "production"] as const;
  const samples = [];
  for (const preset of presets) {
    await usePreset(page, preset);
    samples.push(
      ...(await page.evaluate(
        async ({ indices, preset }) => {
          const api = window.__MOTION_GRAPHICS__;
          const records = [];
          for (const frame of indices) {
            await api.renderFrame(frame);
            await api.renderFrame(frame + 1);
            const times: number[] = [];
            for (let i = 0; i < 10; i++) {
              await api.renderFrame(frame + (i % 2));
              times.push(api.getDiagnostics()!.frameMs);
            }
            times.sort((a, b) => a - b);
            records.push({
              preset,
              frame,
              scene: api.getFrameInfo()!.sceneId,
              ...api.getDiagnostics()!,
              medianFrameMs: (times[4]! + times[5]!) / 2,
            });
          }
          return records;
        },
        { indices: master, preset },
      )),
    );
  }
  await usePreset(page, "draft");
  const repeatedSeeking = await page.evaluate(async (frames) => {
    const api = window.__MOTION_GRAPHICS__;
    const last = frames.at(-1)!;
    await api.renderFrame(last);
    const snapshots = [api.getDiagnostics()!];
    for (let i = 0; i < 3; i++) {
      for (const frame of frames) await api.renderFrame(frame);
      snapshots.push(api.getDiagnostics()!);
    }
    return snapshots.map(({ geometries, textures }) => ({
      geometries,
      textures,
    }));
  }, master);
  await writeFile(
    join(stage, "performance.json"),
    JSON.stringify(
      { browser, renderer: "SwiftShader", samples, repeatedSeeking },
      null,
      2,
    ) + "\n",
  );
}

async function video(page: Page) {
  const directory = join(root, "preview");
  await mkdir(directory, { recursive: true });
  const file = join(directory, "consistent-hashing-review.mp4");
  await usePreset(page, "draft");
  const encoder = spawn(
    values.ffmpeg,
    [
      "-hide_banner",
      "-loglevel",
      "warning",
      "-y",
      "-framerate",
      String(productionTimeline.fps),
      "-f",
      "image2pipe",
      "-c:v",
      "png",
      "-i",
      "pipe:0",
      "-frames:v",
      String(total),
      "-an",
      "-c:v",
      "libx264",
      "-threads",
      "4",
      "-preset",
      "fast",
      "-crf",
      "18",
      "-pix_fmt",
      "yuv420p",
      "-movflags",
      "+faststart",
      file,
    ],
    { stdio: ["pipe", "ignore", "inherit"] },
  );
  const closed = once(encoder, "close");
  void closed.catch(() => undefined);
  const input = encoder.stdin!;
  let failure: Error | undefined;
  input.on("error", (error) => {
    failure = error;
  });
  const issues = [];
  const checkedScenes: Record<string, number> = {};
  let visibleMeshMin = Infinity;
  let visibleMeshMax = 0;
  try {
    for (let i = 0; i < total; i += 8) {
      const indices = Array.from(
        { length: Math.min(8, total - i) },
        (_, k) => i + k,
      );
      for (const {
        frame,
        png,
        clipped,
        scene,
        health,
        invalidState,
      } of await capture(page, indices, true)) {
        const matches = scene === productionTimeline.sceneAt(frame).id;
        checkedScenes[scene] = (checkedScenes[scene] ?? 0) + 1;
        visibleMeshMin = Math.min(visibleMeshMin, health!.visibleMeshes);
        visibleMeshMax = Math.max(visibleMeshMax, health!.visibleMeshes);
        if (
          clipped !== false ||
          invalidState ||
          !matches ||
          health!.visibleMeshes < 2 ||
          health!.invalidNodes.length
        ) {
          issues.push({ frame, scene, clipped, invalidState, health });
        }
        if (failure) throw failure;
        if (!input.write(Buffer.from(png, "base64")))
          await once(input, "drain");
      }
      if (i % 240 === 0)
        console.log("Draft rendered through frame " + (i + indices.length - 1));
    }
    input.end();
    const [exit] = await closed;
    if (exit !== 0) throw new Error("FFmpeg exited with " + exit);
  } catch (error) {
    input.destroy();
    encoder.kill();
    throw error;
  }
  await writeFile(
    join(directory, "full-timeline-validation.json"),
    JSON.stringify(
      {
        preset: "draft",
        resolution: [360, 640],
        fps: productionTimeline.fps,
        frames: total,
        seconds: productionTimeline.durationSeconds,
        checkedScenes,
        visibleMeshMin,
        visibleMeshMax,
        issues,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(
    "Draft video complete. Frame-validation issues: " + issues.length,
  );
  if (issues.length) process.exitCode = 1;
}

const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  await page.goto(values.url);
  await page.waitForFunction(
    () =>
      window.__MOTION_GRAPHICS__?.ready ||
      window.__MOTION_GRAPHICS__?.initializationError,
  );
  await page.evaluate(async () => {
    const api = window.__MOTION_GRAPHICS__;
    if (api.initializationError) throw new Error(api.initializationError);
    if (api.mode !== "production")
      throw new Error("Open the production preview at /");
    await api.setExportMode(true);
  });
  if (!values["video-only"]) {
    const frames = [
      ...new Set([
        ...representative,
        ...boundaries,
        ...requestedFrames(values.frames),
      ]),
    ].sort((a, b) => a - b);
    await saveFrames(page, "production", frames, join(stage, "keyframes"));
    await saveFrames(page, "draft", master, join(stage, "mobile"));
    await saveFrames(page, "preview", master, join(stage, "preview"));
    await saveFrames(page, "landscape", master, join(stage, "landscape"));
    await createSheets(browser, frames);
    await measure(page, browser.version());
    console.log("Wrote review sheets to " + stage);
  }
  if (values["draft-video"] || values["video-only"]) await video(page);
} finally {
  await browser.close();
}
