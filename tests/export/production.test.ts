import { mkdtemp, readFile, readdir, rm, rmdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  filename,
  getPreset,
  getRenderOptions,
} from "../../scripts/export/config.ts";
import { atomicWrite, lockJob, writeJson } from "../../scripts/export/files.ts";
import {
  assertCompatible,
  newManifest,
  readManifest,
  scanFrames,
} from "../../scripts/export/manifest.ts";
import { sealPng, validatePng } from "../../scripts/export/png.ts";
import {
  alignmentWords,
  canTrim,
  parseLoudness,
  tempoFactor,
} from "../../scripts/export/audio.ts";
import { environment, grayPng } from "./fixtures.ts";

describe("production export configuration", () => {
  it("preserves exact video frame counts and subsamples the original timeline for Draft", () => {
    expect(getPreset("production")).toMatchObject({
      width: 1080,
      height: 1920,
      fps: 60,
      totalFrames: 3180,
      seconds: 53,
    });
    const { preset, first, final } = getRenderOptions([
      "--preset",
      "draft",
      "--start-frame",
      "179",
      "--end-frame",
      "195",
    ]);
    expect(preset).toMatchObject({
      width: 360,
      height: 640,
      step: 2,
      fps: 30,
      totalFrames: 1590,
      seconds: 53,
    });
    expect([first * preset.step, final * preset.step]).toEqual([180, 194]);
  });
  it("validates the preset, range, and worker count before capturing", () => {
    expect(() => getRenderOptions(["--preset", "unknown"])).toThrow(
      "Unknown export preset",
    );
    expect(() => getRenderOptions(["--start-frame", "3180"])).toThrow(
      "start-frame",
    );
    expect(() =>
      getRenderOptions(["--start-frame", "26", "--end-frame", "25"]),
    ).toThrow("no samples");
    expect(() =>
      getRenderOptions(["--frame", "42", "--end-frame", "62"]),
    ).toThrow("cannot be combined");
    expect(() => getRenderOptions(["--workers", "2"])).toThrow("workers");
    expect(filename(3179)).toBe("frame_003179.png");
  });
});

describe("PNG integrity and resume", () => {
  it("validates RGB and opaque RGBA and rejects transparent, mismatched, or truncated images", () => {
    const rgba = grayPng(2, 3, 177, 255);
    expect(validatePng(rgba, 2, 3).bytes).toBe(rgba.length);
    expect(() => validatePng(grayPng(2, 3, 177, 254), 2, 3)).toThrow(
      "transparent",
    );
    expect(() => validatePng(rgba, 3, 3)).toThrow("opaque");
    expect(() => validatePng(rgba.subarray(0, -10), 2, 3)).toThrow();
    expect(() => validatePng(sealPng(rgba, "job", 1), 2, 3, "job:2")).toThrow(
      "another frame or render",
    );
  });
  it("adopts valid uncheckpointed files and identifies corruption, missing files, and changed fingerprints", async () => {
    const root = await mkdtemp(join(tmpdir(), "motion-manifest-"));
    try {
      const preset = {
        ...getPreset("production"),
        width: 2,
        height: 3,
        totalFrames: 4,
        seconds: 4 / 60,
      };
      const manifest = newManifest(preset, "job", environment);
      const data = sealPng(grayPng(2, 3, 177), "job", 0);
      manifest.completed[0] = validatePng(data, 2, 3, "job:0");
      await atomicWrite(join(root, filename(0)), data);
      const orphan = sealPng(grayPng(2, 3, 188), "job", 1);
      await atomicWrite(join(root, filename(1)), orphan);
      await atomicWrite(join(root, filename(2)), orphan.subarray(0, -12));
      await atomicWrite(join(root, filename(9)), orphan);
      const file = join(root, "manifest.json");
      await writeJson(file, manifest);
      const loaded = (await readManifest(file))!;
      expect(loaded.completed).toEqual(manifest.completed);
      const scan = await scanFrames(root, loaded);
      expect(Object.keys(scan.valid)).toEqual(["0", "1"]);
      expect(scan.missing).toEqual([3]);
      expect(scan.invalid.map((item) => item.frame)).toEqual([2]);
      expect(scan.unexpected).toEqual([filename(9)]);
      expect(() => assertCompatible(loaded, preset, "new-build")).toThrow(
        "fingerprint",
      );
      expect(() => assertCompatible(loaded, preset, "job")).not.toThrow();
    } finally {
      for (const file of await readdir(root))
        await rm(join(root, file), { force: true });
      await rmdir(root);
    }
  });
  it("keeps only one writer and releases the lock", async () => {
    const root = await mkdtemp(join(tmpdir(), "motion-lock-"));
    const file = join(root, "job.lock");
    const unlock = await lockJob(file);
    try {
      await expect(lockJob(file)).rejects.toThrow("locked");
      expect(await readFile(file, "utf8")).toBe(String(process.pid));
    } finally {
      await unlock();
      await rmdir(root);
    }
  });
});

describe("narration preflight", () => {
  it("computes pitch-preserving tempo and disallows trimming into speech", () => {
    expect(tempoFactor(56, 53)).toBeCloseTo(1.0566038, 6);
    expect(() => tempoFactor(0, 53)).toThrow("positive");
    expect(canTrim(53.1, 53, 0.2)).toBe(true);
    expect(canTrim(53.1, 53, 0.02)).toBe(false);
  });
  it("reads ElevenLabs character timing and FFmpeg loudness without assuming a recording exists", () => {
    expect(
      alignmentWords({
        alignment: {
          characters: ["B", " ", "A"],
          character_start_times_seconds: [0, 0.1, 0.2],
          character_end_times_seconds: [0.1, 0.2, 0.3],
        },
      }),
    ).toEqual([
      { word: "b", start: 0, end: 0.1 },
      { word: "a", start: 0.2, end: 0.3 },
    ]);
    expect(() => alignmentWords({ alignment: [] })).toThrow("ElevenLabs");
    expect(
      parseLoudness(
        'stats { "input_i":"-18.7","input_tp":"-3.5","input_lra":"2.2","input_thresh":"-28.8","target_offset":"0.1" }',
      ),
    ).toMatchObject({ integrated: -18.7, peak: -3.5, range: 2.2, offset: 0.1 });
  });
});
