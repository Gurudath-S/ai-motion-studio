import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, rm, stat } from "node:fs/promises";
import { dirname, join } from "node:path";
import { PROJECT_ID } from "./config.ts";
import type { ExportPreset } from "./config.ts";
import { mediaTool, runTool } from "./tools.ts";
import { lockJob, writeJson } from "./files.ts";
import { readManifest, scanFrames } from "./manifest.ts";

export const PROFILES = {
  master: { crf: 16, speed: "slow" },
  balanced: { crf: 19, speed: "medium" },
  review: { crf: 23, speed: "fast" },
} as const;
export type Profile = keyof typeof PROFILES;
export function getProfile(name: string): Profile {
  if (!Object.hasOwn(PROFILES, name))
    throw new Error("Unknown encoding profile " + name);
  return name as Profile;
}
export const RGB_TO_709 =
  "format=gbrp,zscale=matrixin=gbr:transferin=iec61966-2-1:primariesin=709:rangein=full:matrix=709:transfer=709:primaries=709:range=limited:dither=error_diffusion,format=yuv420p";
export const RGB_FROM_709 =
  "zscale=matrixin=709:transferin=709:primariesin=709:rangein=limited:matrix=gbr:transfer=iec61966-2-1:primaries=709:range=full,format=gbrp,format=rgb24";
export const outputName = (profile: Profile, video?: string) =>
  (video ?? PROJECT_ID) +
  (profile === "master" ? "" : "-" + profile) +
  "-silent.mp4";

export function encodeArguments(
  directory: string,
  preset: ExportPreset,
  profile: Profile,
  output: string,
) {
  const { speed, crf } = PROFILES[profile];
  return [
    "-hide_banner",
    "-v",
    "warning",
    "-nostdin",
    "-n",
    "-framerate",
    String(preset.fps),
    "-start_number",
    "0",
    "-i",
    join(directory, "frame_%06d.png"),
    "-map",
    "0:v:0",
    "-frames:v",
    String(preset.totalFrames),
    "-vf",
    RGB_TO_709,
    "-c:v",
    "libx264",
    "-threads",
    "8",
    "-preset",
    speed,
    "-crf",
    String(crf),
    "-r",
    String(preset.fps),
    "-fps_mode",
    "cfr",
    "-pix_fmt",
    "yuv420p",
    "-video_track_timescale",
    "60000",
    "-color_range",
    "tv",
    "-colorspace",
    "bt709",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-movflags",
    "+faststart",
    "-an",
    output,
  ];
}

export interface MediaStream {
  codec_type: string;
  codec_name: string;
  width?: number;
  height?: number;
  pix_fmt?: string;
  r_frame_rate?: string;
  avg_frame_rate?: string;
  time_base?: string;
  start_time?: string;
  duration?: string;
  duration_ts?: number;
  nb_read_frames?: string;
  sample_rate?: string;
  channels?: number;
  color_range?: string;
  color_space?: string;
  color_transfer?: string;
  color_primaries?: string;
}
interface Probe {
  streams: MediaStream[];
  format: { format_name: string; duration: string; size: string };
}

export async function probeMedia(
  file: string,
  countFrames = false,
): Promise<Probe> {
  const { stdout } = await runTool(mediaTool("ffprobe").command, [
    "-v",
    "error",
    ...(countFrames ? ["-count_frames"] : []),
    "-show_streams",
    "-show_format",
    "-of",
    "json",
    file,
  ]);
  return JSON.parse(stdout) as Probe;
}

function fastStart(buffer: Buffer) {
  let offset = 0,
    hasMovie = false;
  while (offset + 8 <= buffer.length) {
    const type = buffer.toString("ascii", offset + 4, offset + 8);
    const size = buffer.readUInt32BE(offset);
    if (type === "moov") hasMovie = true;
    if (type === "mdat") return hasMovie;
    if (size === 0) break;
    const next =
      size === 1 && offset + 16 <= buffer.length
        ? Number(buffer.readBigUInt64BE(offset + 8))
        : size;
    if (!Number.isSafeInteger(next) || next < 8) break;
    offset += next;
  }
  return false;
}

export async function verifyVideo(
  file: string,
  preset: ExportPreset,
  narrated: boolean,
) {
  const media = await probeMedia(file, true);
  const video = media.streams.filter((stream) => stream.codec_type === "video");
  const audio = media.streams.filter((stream) => stream.codec_type === "audio");
  const track = video[0];
  const verify = (passed: boolean, label: string) => {
    if (!passed) throw new Error("Video verification failed: " + label);
  };
  verify(video.length === 1 && !!track, "exactly one video stream");
  const v = track!;
  verify(
    v.codec_name === "h264" && v.pix_fmt === "yuv420p",
    "H.264 and yuv420p",
  );
  verify(
    v.width === preset.width && v.height === preset.height,
    "output dimensions",
  );
  verify(
    v.r_frame_rate === preset.fps + "/1" &&
      v.avg_frame_rate === preset.fps + "/1",
    "nominal and average frame rates",
  );
  verify(
    Number(v.nb_read_frames) === preset.totalFrames,
    "decoded frame count",
  );
  const [numerator, denominator] = v.time_base?.split("/").map(Number) ?? [];
  const tick = (numerator ?? 0) / (denominator ?? 0);
  verify(
    Number.isFinite(tick) &&
      tick > 0 &&
      typeof v.duration_ts === "number" &&
      Math.abs(v.duration_ts * tick - preset.seconds) <= tick / 2 &&
      Math.abs(Number(media.format.duration) - preset.seconds) <=
        Math.max(tick, 0.001),
    "video and container durations",
  );
  verify(
    v.color_range === "tv" &&
      v.color_space === "bt709" &&
      v.color_transfer === "bt709" &&
      v.color_primaries === "bt709",
    "limited-range BT.709",
  );
  verify(
    media.format.format_name.split(",").includes("mp4") &&
      fastStart(await readFile(file)),
    "fast-start MP4",
  );
  verify(
    audio.length === (narrated ? 1 : 0) &&
      media.streams.length === video.length + audio.length,
    "stream mapping",
  );
  if (narrated) {
    const a = audio[0]!;
    verify(
      a.codec_name === "aac" && a.sample_rate === "48000",
      "AAC at 48 kHz",
    );
    verify(
      Math.abs(Number(a.duration) - preset.seconds) <= 1024 / 48000 + 0.001,
      "audio duration within one AAC access unit",
    );
  }
  const { stdout } = await runTool(mediaTool("ffprobe").command, [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_frames",
    "-show_entries",
    "frame=best_effort_timestamp",
    "-of",
    "json",
    file,
  ]);
  const pts = (
    JSON.parse(stdout) as { frames: { best_effort_timestamp: number }[] }
  ).frames;
  const ticksPerFrame = 1 / (preset.fps * tick);
  verify(
    pts.length === preset.totalFrames &&
      Math.abs(ticksPerFrame - Math.round(ticksPerFrame)) < 0.00001 &&
      pts.every(
        (frame, index) =>
          frame.best_effort_timestamp === index * Math.round(ticksPerFrame),
      ),
    "presentation timestamps are constant from frame zero",
  );
  return {
    file,
    preset,
    width: v.width,
    height: v.height,
    fps: preset.fps,
    frames: pts.length,
    duration: preset.seconds,
    codec: v.codec_name,
    pixelFormat: v.pix_fmt,
    color: {
      range: v.color_range,
      matrix: v.color_space,
      transfer: v.color_transfer,
      primaries: v.color_primaries,
    },
    timeBase: v.time_base,
    ptsStep: Math.round(ticksPerFrame),
    fastStart: true,
    bytes: (await stat(file)).size,
    audio,
    container: media.format,
    ffprobe: mediaTool("ffprobe").version,
  };
}

export async function encodeSequence(
  root: string,
  preset: ExportPreset,
  profile: Profile,
) {
  const lock = await lockJob(join(root, ".render.lock"));
  const output = join(root, outputName(profile, preset.video)),
    part = join(root, "." + randomUUID() + ".mp4");
  try {
    const manifest = await readManifest(join(root, "render-manifest.json"));
    if (
      !manifest ||
      JSON.stringify(manifest.preset) !== JSON.stringify(preset) ||
      manifest.state !== "complete" ||
      manifest.validation !== "passed" ||
      manifest.failures.length
    )
      throw new Error(
        "The matching render manifest must contain a complete validated sequence",
      );
    try {
      await stat(output);
      throw new Error("Output already exists: " + output);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const directory = join(root, "frames");
    const scan = await scanFrames(directory, manifest);
    if (
      scan.invalid.length ||
      scan.missing.length ||
      scan.unexpected.length ||
      Object.keys(scan.valid).length !== preset.totalFrames ||
      Object.keys(manifest.completed).length !== preset.totalFrames
    )
      throw new Error(
        "Frame validation failed. Repair the sequence with render --resume before encoding.",
      );
    const ffmpeg = mediaTool("ffmpeg");
    const start = performance.now();
    const args = encodeArguments(directory, preset, profile, part);
    console.log(
      "Encoding " +
        output +
        " with libx264 " +
        PROFILES[profile].speed +
        " CRF " +
        PROFILES[profile].crf,
    );
    await runTool(ffmpeg.command, args);
    const encodingSeconds = (performance.now() - start) / 1000;
    const verification = await verifyVideo(part, preset, false);
    await mkdir(dirname(output), { recursive: true });
    await link(part, output);
    await writeJson(join(root, "reports", `encode-${profile}.json`), {
      profile,
      ffmpeg: ffmpeg.version,
      encodingSeconds,
      args: [...args.slice(0, -1), output],
      verification: { ...verification, file: output },
    });
    console.log(
      `Verified ${verification.frames} frames at ${verification.fps} FPS · ${verification.bytes} bytes`,
    );
    return output;
  } finally {
    try {
      await rm(part, { force: true });
    } finally {
      await lock();
    }
  }
}
