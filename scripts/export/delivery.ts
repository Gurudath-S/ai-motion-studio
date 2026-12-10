import { chromium } from "@playwright/test";
import {
  readFile,
  mkdir,
  readdir,
  stat,
  mkdtemp,
  rm,
  rmdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { contactSheet } from "./browser.ts";
import { exportVideo, filename } from "./config.ts";
import type { ExportPreset } from "./config.ts";
import { atomicWrite, exists, writeJson } from "./files.ts";
import { readManifest } from "./manifest.ts";
import { mediaTool, runTool } from "./tools.ts";
import { RGB_FROM_709, verifyVideo } from "./video.ts";

const samples = [
  0, 90, 195, 450, 900, 1050, 1425, 1619, 1895, 2075, 2240, 2450, 3059, 3119,
  3179,
];

export async function writeVerification(
  root: string,
  verification: Awaited<ReturnType<typeof verifyVideo>>,
) {
  const reports = join(root, "reports");
  await writeJson(join(reports, "video-verification.json"), verification);
  await atomicWrite(
    join(reports, "video-verification.md"),
    [
      "# Encoded video verification",
      "",
      `File ${verification.file}`,
      "",
      `FFprobe decoded ${verification.frames} H.264 frames at ${verification.width} × ${verification.height}. All adjacent presentation timestamps differ by ${verification.ptsStep} ticks on the ${verification.timeBase} time base. The video is ${verification.duration} s at constant ${verification.fps} FPS.`,
      `The fast-start MP4 contains ${verification.bytes.toLocaleString("en-US")} bytes and ${verification.audio.length} audio streams. Its yuv420p sample values use limited-range BT.709 matrix, transfer, and primaries.`,
      "",
      `Verified with ${verification.ffprobe}.`,
      "",
    ].join("\n"),
  );
}

export async function inspectDelivery(
  root: string,
  input: string,
  preset: ExportPreset,
) {
  const original = join(root, "frames"),
    reports = join(root, "reports"),
    covers = join(root, "thumbnails");
  const manifest = await readManifest(join(root, "render-manifest.json"));
  if (
    !manifest ||
    manifest.state !== "complete" ||
    manifest.validation !== "passed"
  )
    throw new Error(
      "A production frame manifest is required for matched visual review",
    );
  if (preset.name !== "production")
    throw new Error(
      "Delivery comparisons and covers use the portrait production preset",
    );
  const ffmpeg = mediaTool("ffmpeg");
  const temp = await mkdtemp(join(tmpdir(), "motion-delivery-"));
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    const project = exportVideo(preset.video);
    const selected = preset.video
      ? project.frames.filter(
          (_, index) => index % 2 === 0 || index === project.frames.length - 1,
        )
      : samples;
    const selector = selected.map((frame) => `eq(n,${frame})`).join("+");
    await runTool(ffmpeg.command, [
      "-hide_banner",
      "-v",
      "error",
      "-nostdin",
      "-i",
      input,
      "-map",
      "0:v:0",
      "-vf",
      `select='${selector}',${RGB_FROM_709}`,
      "-fps_mode",
      "vfr",
      "-start_number",
      "0",
      join(temp, "frame_%06d.png"),
    ]);
    const files = await readdir(temp);
    if (files.length !== selected.length)
      throw new Error(
        "Encoded review did not decode the selected source indices",
      );
    const tiles = [],
      measurements = [];
    for (const [index, frame] of selected.entries()) {
      const source = join(original, filename(frame)),
        decoded = join(temp, filename(index));
      const png = await readFile(decoded);
      await atomicWrite(join(reports, "decoded", filename(frame)), png);
      tiles.push(
        { label: `${frame} · Source PNG`, png: await readFile(source) },
        { label: `${frame} · Decoded MP4`, png },
      );
      const { stderr } = await runTool(ffmpeg.command, [
        "-hide_banner",
        "-nostdin",
        "-i",
        source,
        "-i",
        decoded,
        "-filter_complex",
        "[0:v]format=gbrp[a];[1:v]format=gbrp[b];[a][b]psnr",
        "-frames:v",
        "1",
        "-f",
        "null",
        "-",
      ]);
      measurements.push({
        frame,
        psnrDb: Number(stderr.match(/average:([\d.]+)/)?.[1]) || null,
      });
    }
    browser = await chromium.launch();
    await atomicWrite(
      join(reports, "final-contact-sheet.png"),
      await contactSheet(
        browser,
        project.title + " · Source and decoded H.264",
        tiles,
        6,
        188,
      ),
    );
    const coverTiles = [];
    await mkdir(covers, { recursive: true });
    for (const [name, frame] of Object.entries(project.covers)) {
      const file = join(covers, "cover-" + name + ".png");
      const png = await readFile(join(original, filename(frame)));
      const prior = await readFile(file).catch((error) => {
        if (exists(error)) return undefined;
        throw error;
      });
      if (prior && !prior.equals(png))
        throw new Error("Existing cover belongs to another render: " + file);
      if (!prior) await atomicWrite(file, png);
      coverTiles.push({
        label: `${name.slice(3).replaceAll("-", " ")} · ${frame}`,
        png,
      });
    }
    await atomicWrite(
      join(reports, "cover-contact-sheet.png"),
      await contactSheet(
        browser,
        project.title + " · Cover candidates",
        coverTiles,
        3,
        225,
      ),
    );
    await writeJson(join(reports, "encoded-image-comparison.json"), {
      colorReview:
        "Decoded limited-range BT.709 was converted back to full-range sRGB before RGB comparison",
      measurements,
      covers: project.covers,
    });
  } finally {
    try {
      await browser?.close();
    } finally {
      // temp is a directory we created and contains only this command's decoded PNGs.
      for (const file of await readdir(temp))
        await rm(join(temp, file), { force: true });
      await rmdir(temp);
    }
  }
}

export async function writeProductionReport(
  root: string,
  output: string,
  video: Awaited<ReturnType<typeof verifyVideo>>,
) {
  const manifest = await readManifest(join(root, "render-manifest.json"));
  if (!manifest) throw new Error("Missing production manifest");
  const validation = JSON.parse(
    await readFile(join(root, "reports", "frame-validation.json"), "utf8"),
  ) as { count: number; bytes: number; passed: boolean };
  const encoding = JSON.parse(
    await readFile(join(root, "reports", "encode-master.json"), "utf8"),
  ) as { encodingSeconds: number; ffmpeg: string };
  const size = await stat(output);
  const render = manifest.activeRenderSeconds;
  const wall =
    (Date.parse(manifest.completedAt ?? manifest.updatedAt) -
      Date.parse(manifest.startedAt)) /
    1000;
  await atomicWrite(
    join(root, "reports", "production-report.md"),
    [
      "# " + exportVideo(video.preset.video).title + " production report",
      "",
      "**Silent production completed. Narration integration is pending a supplied recording.**",
      "",
      "## Render",
      "",
      `Requested ${manifest.preset.totalFrames}, rendered ${validation.count}, failed ${manifest.failures.length}, recovered ${manifest.recoveredFrames}, retried ${manifest.retriedCaptures}.`,
      `Active rendering took ${render.toFixed(1)} s at ${((render / validation.count) * 1000).toFixed(1)} ms per frame. The render job elapsed ${wall.toFixed(1)} s through validation, including the resumed process. The validated PNG sequence contains ${validation.bytes.toLocaleString("en-US")} bytes.`,
      `Renderer: ${manifest.environment.renderer}. Browser: Chromium ${manifest.environment.browser}.`,
      "",
      "## Encoded master",
      "",
      `${video.width} × ${video.height} at constant ${video.fps} FPS with ${video.frames} decoded frames, ${video.duration} s, H.264, yuv420p, limited-range BT.709 with a fast-start MP4 header and ${video.audio.length} audio streams.`,
      `File size ${size.size.toLocaleString("en-US")} bytes. libx264 slow CRF 16 encoding took ${encoding.encodingSeconds.toFixed(1)} s.`,
      `Encoder: ${encoding.ffmpeg}. Independent probe: ${video.ffprobe}.`,
      "",
      "## Artifacts",
      "",
      "- [Silent master](../" + output.split(/[\\/]/).at(-1) + ")",
      "- [Lossless PNG sequence](../frames) and [render manifest](../render-manifest.json)",
      "- [Native smoke sheet](smoke-contact-sheet.png), [benchmark](render-benchmark.md), and [render log](../logs/render.log)",
      "- [Frame validation](frame-validation.json) and [FFprobe verification](video-verification.md)",
      "- [Decoded comparison sheet](final-contact-sheet.png), [color comparison measurements](encoded-image-comparison.json), and [cover candidates](../thumbnails)",
      "",
      `Workspace artifact root ${resolve(root)}.`,
      "",
    ].join("\n"),
  );
}
