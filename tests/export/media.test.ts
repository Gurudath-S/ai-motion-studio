import { mkdtemp, mkdir, readdir, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { getPreset, filename } from "../../scripts/export/config.ts";
import { atomicWrite, writeJson } from "../../scripts/export/files.ts";
import { newManifest } from "../../scripts/export/manifest.ts";
import { sealPng, validatePng } from "../../scripts/export/png.ts";
import { encodeSequence, verifyVideo } from "../../scripts/export/video.ts";
import { mediaTool, runTool } from "../../scripts/export/tools.ts";
import { mergeAudio } from "../../scripts/export/audio.ts";
import { environment, grayPng } from "./fixtures.ts";

async function removeFixture(directory: string) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await removeFixture(path);
    else await rm(path, { force: true });
  }
  await rmdir(directory);
}

describe.skipIf(process.env.RUN_MEDIA_TESTS !== "1")(
  "real FFmpeg and FFprobe integration",
  () => {
    it("rejects a partial job, encodes a continuous sequence in order, and merges supplied audio with a copied video stream", async () => {
      const root = await mkdtemp(join(tmpdir(), "motion-media-"));
      try {
        const preset = {
          ...getPreset("production"),
          width: 32,
          height: 48,
          totalFrames: 60,
          seconds: 1,
        };
        const manifest = newManifest(preset, "test", environment);
        const path = join(root, "render-manifest.json");
        await writeJson(path, manifest);
        await expect(encodeSequence(root, preset, "balanced")).rejects.toThrow(
          "complete validated sequence",
        );
        const frames = join(root, "frames");
        await mkdir(frames);
        for (let i = 0; i < preset.totalFrames; i++) {
          const bytes = sealPng(
            grayPng(preset.width, preset.height, 20 + i * 3),
            "test",
            i,
          );
          manifest.completed[i] = validatePng(
            bytes,
            preset.width,
            preset.height,
            "test:" + i,
          );
          await atomicWrite(join(frames, filename(i)), bytes);
        }
        manifest.state = "complete";
        manifest.validation = "passed";
        await writeJson(path, manifest);
        const silent = await encodeSequence(root, preset, "balanced");
        const v = await verifyVideo(silent, preset, false);
        expect(v).toMatchObject({
          frames: 60,
          ptsStep: 1000,
          pixelFormat: "yuv420p",
          audio: [],
          width: 32,
          height: 48,
        });
        const ffmpeg = mediaTool("ffmpeg");
        const ffprobe = mediaTool("ffprobe");
        const packets = (file: string) =>
          runTool(ffprobe.command, [
            "-v",
            "error",
            "-select_streams",
            "v",
            "-show_packets",
            "-show_data_hash",
            "SHA256",
            "-show_entries",
            "packet=data_hash",
            "-of",
            "csv=p=0",
            file,
          ]);
        const { stderr } = await runTool(ffmpeg.command, [
          "-hide_banner",
          "-i",
          silent,
          "-vf",
          "signalstats,metadata=print:key=lavfi.signalstats.YAVG",
          "-an",
          "-f",
          "null",
          "-",
        ]);
        const levels = [
          ...stderr.matchAll(/lavfi\.signalstats\.YAVG=([\d.]+)/g),
        ].map((match) => Number(match[1]));
        expect(levels).toHaveLength(60);
        expect(levels[59]! - levels[0]!).toBeGreaterThan(90);
        expect(
          levels.every(
            (level, index) => index === 0 || level >= levels[index - 1]!,
          ),
        ).toBe(true);
        const input = join(root, "tone.wav");
        const settings = {
          input,
          video: silent,
          root,
          preset,
          correctDuration: true,
          normalize: true,
          confirmSync: false,
        };
        expect(await mergeAudio(settings)).toBeUndefined();
        await runTool(ffmpeg.command, [
          "-v",
          "error",
          "-f",
          "lavfi",
          "-i",
          "sine=frequency=440:sample_rate=44100:duration=1.01",
          "-c:a",
          "pcm_s16le",
          input,
        ]);
        const narrated = await mergeAudio(settings);
        expect(narrated?.output).toContain("narrated-review");
        expect(narrated?.verification).toMatchObject({
          frames: 60,
          audio: [{ codec_name: "aac", sample_rate: "48000", channels: 1 }],
        });
        const hashes = await Promise.all([
          packets(silent),
          packets(narrated!.output),
        ]);
        expect(hashes[0]!.stdout).toBe(hashes[1]!.stdout);
      } finally {
        await removeFixture(root);
      }
    }, 60000);
  },
);
