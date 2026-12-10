import { createHash } from "node:crypto";
import { appendFile, mkdir, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { exportVideo, filename } from "./config.ts";
import type { RenderOptions } from "./config.ts";
import {
  contactSheet,
  fingerprint,
  grab,
  openCapture,
  startBuiltSite,
} from "./browser.ts";
import type { Capture } from "./browser.ts";
import { atomicWrite, diskFree, exists, lockJob, writeJson } from "./files.ts";
import {
  assertCompatible,
  newManifest,
  readManifest,
  scanFrames,
} from "./manifest.ts";
import type { Manifest } from "./manifest.ts";
import { sealPng } from "./png.ts";

const mB = (bytes: number) => (bytes / 1024 ** 2).toFixed(1) + " MiB";
const seconds = (value: number) => value.toFixed(1) + " s";

async function benchmark(
  capture: Capture,
  options: RenderOptions,
  digest: string,
) {
  const { preset, root } = options;
  const project = exportVideo(preset.video);
  const sceneAt = (frame: number) => project.timeline.sceneAt(frame).id;
  const reports = join(root, "reports"),
    images = join(reports, "smoke");
  const selected = [
    ...new Set(project.frames.map((frame) => Math.floor(frame / preset.step))),
  ];
  const smoke = new Set(
    project.smoke.map((frame) => Math.floor(frame / preset.step)),
  );
  const fixtures: Awaited<ReturnType<typeof grab>>[] = [];
  const tiles = [];
  for (const index of selected) {
    const frame = index * preset.step,
      scene = sceneAt(frame);
    const shot = await grab(capture, index, preset, scene);
    fixtures.push(shot);
    if (smoke.has(index)) {
      await atomicWrite(join(images, filename(index)), shot.png);
      tiles.push({ label: `Frame ${frame} · ${scene}`, png: shot.png });
    }
  }
  for (const frame of project.repeats) {
    const index = Math.floor(frame / preset.step),
      timelineFrame = index * preset.step;
    const reference = fixtures.find(
      (entry) => entry.state.frameIndex === timelineFrame,
    )!;
    const repeat = await grab(capture, index, preset, sceneAt(timelineFrame));
    if (
      !repeat.png.equals(reference.png) ||
      JSON.stringify(repeat.state) !== JSON.stringify(reference.state)
    )
      throw new Error(
        `Smoke check failed byte-exact seek at frame ${timelineFrame}`,
      );
  }
  const durations = fixtures.map((entry) => entry.ms).sort((a, b) => a - b);
  const stats = {
    fingerprint: digest,
    preset,
    environment: capture.environment,
    measuredFrames: fixtures.length,
    smokeFrames: tiles.length,
    avgMs: durations.reduce((sum, entry) => sum + entry, 0) / durations.length,
    medianMs: durations[Math.floor(durations.length / 2)]!,
    p95Ms: durations[Math.ceil(durations.length * 0.95) - 1]!,
    maxMs: durations.at(-1)!,
    peakReportedJsHeap:
      Math.max(...fixtures.map((entry) => entry.heap ?? 0)) || null,
    avgPngBytes:
      fixtures.reduce((sum, entry) => sum + entry.record.bytes, 0) /
      fixtures.length,
    cases: fixtures.map((entry) => ({
      frame: entry.state.frameIndex,
      scene: entry.state.sceneId,
      ms: entry.ms,
      bytes: entry.record.bytes,
    })),
    repeatedFrames: project.repeats.map(
      (index) => Math.floor(index / preset.step) * preset.step,
    ),
    diskEstimateBytes: 0,
    durationEstimateSeconds: 0,
    freeBytes: await diskFree(root),
  };
  stats.diskEstimateBytes = Math.ceil(stats.avgPngBytes * preset.totalFrames);
  stats.durationEstimateSeconds = (stats.avgMs * preset.totalFrames) / 1000;
  await atomicWrite(
    join(reports, "smoke-contact-sheet.png"),
    await contactSheet(
      capture.browser,
      project.title + " · Native capture smoke test",
      tiles,
    ),
  );
  await writeJson(join(reports, "render-benchmark.json"), stats);
  await atomicWrite(
    join(reports, "render-benchmark.md"),
    [
      "# Production rendering benchmark",
      "",
      `Captured ${stats.measuredFrames} native frames across ${new Set(stats.cases.map(({ scene }) => scene)).size} scenes at ${preset.width} × ${preset.height} on ${capture.environment.renderer}.`,
      `Mean ${stats.avgMs.toFixed(1)} ms, median ${stats.medianMs.toFixed(1)} ms, 95th percentile ${stats.p95Ms.toFixed(1)} ms, maximum ${stats.maxMs.toFixed(1)} ms.`,
      `Mean PNG size ${Math.round(stats.avgPngBytes / 1024)} KiB. ${stats.peakReportedJsHeap === null ? "Browser JS heap was unavailable." : "Peak reported JavaScript heap " + mB(stats.peakReportedJsHeap) + "."}`,
      `Estimated full capture time ${seconds(stats.durationEstimateSeconds)} before checkpoint and sequence verification overhead. Estimated PNG size ${mB(stats.diskEstimateBytes)}, with ${mB(stats.freeBytes)} free.`,
      "",
      `Repeated frames ${stats.repeatedFrames.join(", ")} returned identical PNGs and scene metadata.`,
      "",
      "[Smoke-test contact sheet](smoke-contact-sheet.png)",
      "",
    ].join("\n"),
  );
  console.log(
    `Benchmark ${stats.measuredFrames} frames · ${stats.avgMs.toFixed(1)} ms average · estimated ${seconds(stats.durationEstimateSeconds)} / ${mB(stats.diskEstimateBytes)}`,
  );
  return stats;
}

export async function runRender(options: RenderOptions) {
  const { preset, root } = options,
    directory = join(root, "frames"),
    manifestFile = join(root, "render-manifest.json");
  const project = exportVideo(preset.video);
  const videoFlag = preset.video ? " --video " + preset.video : "";
  const lock = await lockJob(join(root, ".render.lock"));
  const logFile = join(root, "logs", "render.log");
  await mkdir(join(root, "logs"), { recursive: true });
  let site: Awaited<ReturnType<typeof startBuiltSite>> | undefined,
    capture: Capture | undefined,
    manifest: Manifest | undefined;
  let interrupted = false;
  const stop = () => {
    interrupted = true;
  };
  const log = async (message: string, announce = true) => {
    if (announce) console.log(message);
    await appendFile(logFile, new Date().toISOString() + " " + message + "\n");
  };
  const save = async () => {
    if (!manifest) return;
    manifest.updatedAt = new Date().toISOString();
    await writeJson(manifestFile, manifest);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  if (process.platform === "win32") process.on("SIGBREAK", stop);
  try {
    site = await startBuiltSite();
    capture = await openCapture(
      preset.video ? site.url + "?video=" + preset.video : site.url,
      preset,
      options.gpu,
    );
    const digest = fingerprint(site.buildDigest, preset, capture.environment);
    const prior = await readManifest(manifestFile);
    if (prior) assertCompatible(prior, preset, digest);
    if (options.benchmark) {
      await benchmark(capture, options, digest);
      return;
    }

    if (prior && !options.resume)
      throw new Error(
        "A manifest already exists. Use --resume or choose a new --output directory.",
      );
    await mkdir(directory, { recursive: true });
    if (
      !prior &&
      (await readdir(directory)).some((name) => /\.png$/i.test(name))
    )
      throw new Error(
        "Frame files without a matching manifest must stay in their existing directory.",
      );

    const report = join(root, "reports", "render-benchmark.json");
    const previousBenchmark = await readFile(report, "utf8")
      .then(
        (text) =>
          JSON.parse(text) as {
            fingerprint: string;
            diskEstimateBytes: number;
          },
      )
      .catch((error) => {
        if (exists(error)) return undefined;
        throw error;
      });
    const wholeTimeline =
      options.first === 0 && options.final === preset.totalFrames - 1;
    const estimate =
      previousBenchmark?.fingerprint === digest
        ? previousBenchmark
        : wholeTimeline
          ? await benchmark(capture, options, digest)
          : undefined;
    manifest = prior ?? newManifest(preset, digest, capture.environment);
    const restore = new Set<number>();
    let bytes = 0;
    if (prior) {
      const scan = await scanFrames(directory, prior);
      if (scan.unexpected.length)
        throw new Error(
          "Unexpected PNGs in frame directory: " + scan.unexpected.join(", "),
        );
      for (const frame of [
        ...scan.missing,
        ...scan.invalid.map((item) => item.frame),
      ]) {
        if (
          prior.completed[frame] ||
          scan.invalid.some((item) => item.frame === frame) ||
          prior.failures.some((item) => item.frame === frame * preset.step)
        )
          restore.add(frame);
      }
      const adopted = Object.keys(scan.valid).filter(
        (index) => !prior.completed[index],
      );
      manifest.completed = scan.valid;
      bytes = scan.bytes;
      if (
        prior.state === "complete" &&
        prior.validation === "passed" &&
        !prior.failures.length &&
        !adopted.length &&
        Object.keys(scan.valid).length === preset.totalFrames
      ) {
        await log(
          "The completed sequence is intact. No frames needed rendering.",
        );
        return;
      }
      await log(
        `Resume verified ${Object.keys(scan.valid).length} frames, adopted ${adopted.length} verified uncheckpointed files, and flagged ${scan.invalid.length} for recovery`,
      );
    }
    manifest.state = "rendering";
    manifest.validation = "pending";
    delete manifest.completedAt;
    const tasks = Array.from(
      { length: options.final - options.first + 1 },
      (_, index) => options.first + index,
    ).filter((index) => !manifest!.completed[index]);
    const free = await diskFree(root);
    const estimatedFrameBytes = estimate
      ? estimate.diskEstimateBytes / preset.totalFrames
      : preset.width * preset.height * 4;
    const required = Math.ceil(
      estimatedFrameBytes * tasks.length * 1.5 + 256 * 1024 ** 2,
    );
    if (free < required)
      throw new Error(
        `Insufficient disk space. Need ${mB(required)} with ${mB(free)} available.`,
      );
    await save();
    const started = performance.now(),
      previousSeconds = manifest.activeRenderSeconds;
    let count = Object.keys(manifest.completed).length,
      completedNow = 0,
      lastLog = started;
    const recent: number[] = [];
    await log(
      `Render ${preset.name} · ${preset.width} × ${preset.height} at ${preset.fps} FPS · ${tasks.length} pending · ${capture.environment.renderer}`,
    );
    for (const index of tasks) {
      if (interrupted) break;
      const frame = index * preset.step,
        scene = project.timeline.sceneAt(frame).id,
        frameStart = performance.now();
      let lastError: unknown;
      for (let attempt = 0; attempt <= options.retries; attempt++) {
        try {
          if (!capture) {
            capture = await openCapture(
              preset.video ? site.url + "?video=" + preset.video : site.url,
              preset,
              options.gpu,
            );
            if (
              fingerprint(site.buildDigest, preset, capture.environment) !==
              digest
            )
              throw new Error("GPU or browser changed after recovery");
          }
          const shot = await grab(capture, index, preset, scene);
          const sealed = sealPng(shot.png, digest, index);
          await atomicWrite(join(directory, filename(index)), sealed);
          manifest.completed[index] = {
            bytes: sealed.length,
            sha256: createHash("sha256").update(sealed).digest("hex"),
          };
          manifest.failures = manifest.failures.filter(
            (item) => item.frame !== frame,
          );
          bytes += sealed.length;
          count++;
          completedNow++;
          if (restore.has(index)) manifest.recoveredFrames++;
          lastError = undefined;
          break;
        } catch (error) {
          lastError = error;
          await log(
            `Frame ${frame} (${scene}) attempt ${attempt + 1} failed: ${String(error)}`,
            false,
          );
          await capture?.browser.close().catch(() => undefined);
          capture = undefined;
          if (attempt < options.retries && !interrupted) {
            manifest.retriedCaptures++;
            await delay(300 * (attempt + 1));
          } else break;
        }
      }
      if (lastError && !interrupted) {
        manifest.failures.push({ frame, scene, message: String(lastError) });
        manifest.activeRenderSeconds =
          previousSeconds + (performance.now() - started) / 1000;
        throw new Error(`Could not capture frame ${frame} (${scene})`, {
          cause: lastError,
        });
      }
      const now = performance.now();
      recent.push((now - frameStart) / 1000);
      if (recent.length > 60) recent.shift();
      manifest.activeRenderSeconds = previousSeconds + (now - started) / 1000;
      if (now - lastLog > 5000 || index === tasks.at(-1)) {
        await save();
        const elapsed = (now - started) / 1000,
          perFrame =
            recent.reduce((sum, value) => sum + value, 0) / recent.length;
        await log(
          `Frame ${frame} (${scene}) · ${count}/${preset.totalFrames} (${((count / preset.totalFrames) * 100).toFixed(1)}%) · ${preset.totalFrames - count} remaining · average ${(elapsed / completedNow).toFixed(3)} s/frame · ${(1 / perFrame).toFixed(1)} FPS rolling · ${seconds(elapsed)} elapsed · selected ETA estimate ${seconds((tasks.length - completedNow) * perFrame)} · ${manifest.failures.length} failed · ${mB(bytes)}`,
          !options.quiet,
        );
        lastLog = now;
      }
    }
    if (interrupted) {
      manifest.state = "interrupted";
      process.exitCode = 130;
      await log(
        `Interrupted after ${count} frames. Resume with npm run render -- --preset ${preset.name}${videoFlag} --resume --gpu ${options.gpu} --output "${root}"`,
      );
    } else if (count === preset.totalFrames) {
      const scan = await scanFrames(directory, manifest);
      const { valid, ...report } = scan;
      const passed =
        !scan.missing.length &&
        !scan.invalid.length &&
        !scan.unexpected.length &&
        Object.keys(valid).length === preset.totalFrames;
      await writeJson(join(root, "reports", "frame-validation.json"), {
        ...report,
        passed,
        count: Object.keys(valid).length,
        preset,
        fingerprint: digest,
      });
      if (!passed)
        throw new Error(
          "Full PNG sequence validation failed. See frame-validation.json.",
        );
      manifest.state = "complete";
      manifest.validation = "passed";
      manifest.completedAt = new Date().toISOString();
      await log(
        `Full sequence verified: ${count} frames, ${mB(bytes)}, ${seconds(manifest.activeRenderSeconds)} rendering`,
      );
    } else {
      manifest.state = "partial";
      await log(
        `Selected frames complete. ${count}/${preset.totalFrames} frames are present.`,
      );
    }
    await save();
  } catch (error) {
    if (manifest) {
      manifest.state = "failed";
      await save();
    }
    throw error;
  } finally {
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
    if (process.platform === "win32") process.off("SIGBREAK", stop);
    try {
      await capture?.browser.close();
    } finally {
      try {
        await site?.close();
      } finally {
        await lock();
      }
    }
  }
}
