import { randomUUID } from "node:crypto";
import { link, mkdir, readFile, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { productionTimeline } from "../../src/choreography/production.ts";
import type { ProductionSceneId } from "../../src/choreography/production.ts";
import { PHRASES } from "../../src/choreography/voiceoverCues.ts";
import { requireOutboxNarration } from "../narration/local.ts";
import { PROJECT_ID } from "./config.ts";
import {
  BLOOM_FILTER_ID,
  BLOOM_SCRIPT,
  bloomTimeline,
} from "../../src/videos/bloom-filter/story.ts";
import {
  OUTBOX_ID,
  outboxTimeline,
} from "../../src/videos/transactional-outbox/story.ts";
import type { ExportPreset } from "./config.ts";
import { atomicWrite, exists, lockJob, writeJson } from "./files.ts";
import { mediaTool, runTool } from "./tools.ts";
import { probeMedia, verifyVideo } from "./video.ts";

const rate = 48000;
const targets = "I=-14:TP=-1:LRA=11";
export const tempoFactor = (original: number, target: number) => {
  if (
    !Number.isFinite(original) ||
    !Number.isFinite(target) ||
    original <= 0 ||
    target <= 0
  )
    throw new RangeError("Audio and target durations must be positive");
  return original / target;
};
export function parseLoudness(log: string) {
  for (const block of log.match(/\{[^{}]*\}/gs)?.reverse() ?? []) {
    const stats = JSON.parse(block) as { [key: string]: unknown };
    if (typeof stats.input_i === "string") {
      const number = (key: string) => {
        const v = Number(stats[key]);
        return Number.isFinite(v) ? v : null;
      };
      return {
        integrated: number("input_i"),
        peak: number("input_tp"),
        range: number("input_lra"),
        threshold: number("input_thresh"),
        offset: number("target_offset"),
      };
    }
  }
  throw new Error("FFmpeg did not report loudness measurements");
}
export function canTrim(
  duration: number,
  target: number,
  trailingSilence: number,
) {
  return (
    duration <= target + 0.5 / rate ||
    (trailingSilence > 0 && duration - target <= trailingSilence + 0.5 / rate)
  );
}

export async function analyzeAudio(file: string, filter?: string) {
  const probe = await probeMedia(file);
  const streams = probe.streams.filter(
    (stream) => stream.codec_type === "audio",
  );
  if (streams.length !== 1)
    throw new Error("Supply one complete narration stream");
  const stream = streams[0]!;
  const duration = Number(stream.duration ?? probe.format.duration);
  tempoFactor(duration, 1);
  const { stderr } = await runTool(mediaTool("ffmpeg").command, [
    "-hide_banner",
    "-nostdin",
    "-i",
    file,
    "-map",
    "0:a:0",
    "-af",
    [
      filter,
      "silencedetect=n=-50dB:d=0.03",
      "loudnorm=" + targets + ":print_format=json",
    ]
      .filter(Boolean)
      .join(","),
    "-vn",
    "-f",
    "null",
    "-",
  ]);
  const spans = [
    ...stderr.matchAll(
      /silence_end: ([-\d.]+)\s*\| silence_duration: ([-\d.]+)/g,
    ),
  ];
  const actualEnd = spans.at(-1);
  const first = spans[0];
  return {
    duration,
    codec: stream.codec_name,
    sampleRate: Number(stream.sample_rate),
    channels: stream.channels,
    leadingSilence:
      first && Math.abs(Number(first[1]) - Number(first[2])) < 0.004
        ? Number(first[2])
        : 0,
    trailingSilence:
      actualEnd && Math.abs(Number(actualEnd[1]) - duration) < 0.02
        ? Number(actualEnd[2])
        : 0,
    ...parseLoudness(stderr),
  };
}

function atempo(factor: number) {
  const parts = [];
  while (factor < 0.5) {
    parts.push("atempo=0.5");
    factor /= 0.5;
  }
  while (factor > 2) {
    parts.push("atempo=2");
    factor /= 2;
  }
  if (Math.abs(factor - 1) > 0.000001)
    parts.push("atempo=" + factor.toFixed(9));
  return parts.join(",");
}

interface TimedWord {
  word: string;
  start: number;
  end: number;
}
const wordsOf = (text: string) =>
  text
    .toLowerCase()
    .match(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)
    ?.map((word) => word.replaceAll("’", "'")) ?? [];

export function alignmentWords(data: unknown): TimedWord[] {
  if (!data || typeof data !== "object")
    throw new Error("Invalid alignment JSON");
  const outer = data as Record<string, unknown>;
  const alignment = (outer.alignment ??
    outer.normalized_alignment ??
    outer) as Record<string, unknown>;
  const chars = alignment.characters,
    starts = alignment.character_start_times_seconds,
    ends = alignment.character_end_times_seconds;
  if (
    !Array.isArray(chars) ||
    !Array.isArray(starts) ||
    !Array.isArray(ends) ||
    chars.length !== starts.length ||
    chars.length !== ends.length ||
    chars.some(
      (char, i) =>
        typeof char !== "string" ||
        char.length !== 1 ||
        !Number.isFinite(starts[i]) ||
        !Number.isFinite(ends[i]) ||
        starts[i] < 0 ||
        ends[i] < starts[i] ||
        (i > 0 && starts[i] < starts[i - 1]),
    )
  )
    throw new Error(
      "Expected ElevenLabs character start and end times in seconds",
    );
  const matches = [
    ...chars.join("").matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu),
  ];
  return matches.map((match) => ({
    word: wordsOf(match[0])[0]!,
    start: starts[match.index!] as number,
    end: ends[match.index! + match[0].length - 1] as number,
  }));
}

function checkPhrases(
  words: TimedWord[],
  factor: number,
  firstAudioOffset: number,
  episode?: string,
) {
  const checks = [];
  let cursor = 0;
  const episodeNarration =
    episode === OUTBOX_ID
      ? { timeline: outboxTimeline, script: requireOutboxNarration() }
      : episode === BLOOM_FILTER_ID
        ? { timeline: bloomTimeline, script: BLOOM_SCRIPT }
        : undefined;
  const timeline = episodeNarration?.timeline ?? productionTimeline;
  const fps = timeline.fps,
    tolerance = 0.8;
  for (const [index, scene] of timeline.scenes.entries()) {
    const phrases = episodeNarration
      ? [
          [
            scene.startFrame,
            scene.endFrame,
            episodeNarration.script[index]!,
          ] as const,
        ]
      : PHRASES[scene.id as ProductionSceneId];
    for (const [first, last, phrase] of phrases) {
      const needle = wordsOf(phrase);
      const start = words.findIndex(
        (_, i) =>
          i >= cursor && needle.every((word, j) => words[i + j]?.word === word),
      );
      const expected = [first / fps, last / fps];
      if (start < 0) {
        checks.push({
          scene: scene.id,
          phrase,
          expected,
          actual: null,
          withinWindow: false,
        });
        continue;
      }
      cursor = start + needle.length;
      const actual = [
        words[start]!.start / factor + firstAudioOffset,
        words[cursor - 1]!.end / factor + firstAudioOffset,
      ];
      checks.push({
        scene: scene.id,
        phrase,
        expected,
        actual,
        withinWindow:
          actual[0]! >= expected[0]! - tolerance &&
          actual[1]! <= expected[1]! + tolerance,
      });
    }
  }
  return {
    tolerance,
    checks,
    withinWindows: checks.every((entry) => entry.withinWindow),
  };
}

async function requireUnused(...files: string[]) {
  for (const file of files) {
    try {
      await stat(file);
      throw new Error("Output already exists: " + file);
    } catch (error) {
      if (!exists(error)) throw error;
    }
  }
}

export interface AudioOptions {
  input: string;
  video: string;
  root: string;
  preset: ExportPreset;
  alignment?: string;
  correctDuration: boolean;
  normalize: boolean;
  confirmSync: boolean;
}

export async function mergeAudio(options: AudioOptions) {
  const { input, video, root, preset } = options;
  try {
    await stat(input);
  } catch (error) {
    if (exists(error)) {
      console.log(
        "Narration file is absent. The silent master remains the delivery.",
      );
      return;
    }
    throw error;
  }
  await verifyVideo(video, preset, false);
  const lock = await lockJob(join(root, ".audio.lock"));
  const id = randomUUID(),
    stage = join(root, "." + id + "-work.wav"),
    prepared = join(root, "." + id + "-prepared.wav"),
    muxed = join(root, "." + id + ".mp4");
  const outputWav = join(root, "voiceover-adjusted.wav");
  const reports = join(root, "reports");
  try {
    const ffmpeg = mediaTool("ffmpeg");
    await requireUnused(outputWav);
    const source = await analyzeAudio(input);
    if (
      Math.abs(source.duration - preset.seconds) > 0.002 &&
      !options.correctDuration
    )
      throw new Error(
        `Narration is ${source.duration}s and the cut is ${preset.seconds}s. Supply matching audio or enable --correct-duration.`,
      );
    let factor = options.correctDuration
      ? tempoFactor(source.duration, preset.seconds)
      : 1;
    if (Math.abs(factor - 1) > 0.1)
      console.warn(
        "Tempo change exceeds 10%. A timed replacement recording usually sounds more natural.",
      );
    let staged: Awaited<ReturnType<typeof analyzeAudio>>;
    for (let attempt = 0; ; attempt++) {
      const tempo = atempo(factor);
      const analysis = options.normalize
        ? await analyzeAudio(input, tempo || undefined)
        : undefined;
      let normalizer = "";
      if (analysis) {
        const { integrated, peak, range, threshold, offset } = analysis;
        if (
          [integrated, peak, range, threshold, offset].some(
            (value) => value === null,
          )
        )
          throw new Error("Voice loudness could not be measured");
        normalizer = `loudnorm=${targets}:measured_I=${integrated}:measured_TP=${peak}:measured_LRA=${range}:measured_thresh=${threshold}:offset=${offset}:linear=true`;
      }
      const filters = [tempo, normalizer].filter(Boolean).join(",");
      await runTool(ffmpeg.command, [
        "-hide_banner",
        "-v",
        "error",
        "-nostdin",
        "-y",
        "-i",
        input,
        "-map",
        "0:a:0",
        ...(filters ? ["-af", filters] : []),
        "-ar",
        String(rate),
        "-c:a",
        "pcm_s24le",
        stage,
      ]);
      staged = await analyzeAudio(stage);
      if (canTrim(staged.duration, preset.seconds, staged.trailingSilence))
        break;
      if (!options.correctDuration || attempt === 2)
        throw new Error(
          "Narration is still too long and does not end in enough confirmed silence to trim safely",
        );
      factor *= (staged.duration / preset.seconds) * 1.001;
    }
    const length = Math.round(preset.seconds * rate);
    await runTool(ffmpeg.command, [
      "-hide_banner",
      "-v",
      "error",
      "-nostdin",
      "-n",
      "-i",
      stage,
      "-af",
      `apad=whole_len=${length},atrim=end_sample=${length}`,
      "-ar",
      String(rate),
      "-c:a",
      "pcm_s24le",
      prepared,
    ]);
    const adjusted = await analyzeAudio(prepared);
    const pcm = await probeMedia(prepared);
    if (
      pcm.streams[0]?.duration_ts !== length ||
      adjusted.sampleRate !== rate ||
      adjusted.channels !== source.channels
    )
      throw new Error(
        "Prepared narration did not produce the required samples and channel layout",
      );
    const alignment = options.alignment
      ? checkPhrases(
          alignmentWords(JSON.parse(await readFile(options.alignment, "utf8"))),
          factor,
          0,
          preset.video,
        )
      : null;
    const confirmed = options.confirmSync && alignment?.withinWindows === true;
    const output = join(
      root,
      (preset.video ?? PROJECT_ID) +
        (confirmed ? "-final" : "-narrated-review") +
        ".mp4",
    );
    await requireUnused(output);
    await runTool(ffmpeg.command, [
      "-hide_banner",
      "-v",
      "error",
      "-nostdin",
      "-n",
      "-i",
      video,
      "-i",
      prepared,
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-c:v",
      "copy",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      String(rate),
      "-movflags",
      "+faststart",
      muxed,
    ]);
    const verification = await verifyVideo(muxed, preset, true);
    await mkdir(reports, { recursive: true });
    await link(muxed, output);
    await link(prepared, outputWav);
    const status = confirmed
      ? "User-confirmed synchronization with phrase alignment"
      : "Narrated review requires synchronization review";
    await writeJson(join(reports, "audio-sync-report.json"), {
      input,
      video,
      output,
      source,
      adjusted,
      factor,
      status,
      alignment,
      normalized: options.normalize,
      verification: { ...verification, file: output },
    });
    await atomicWrite(
      join(reports, "audio-sync-report.md"),
      [
        "# Narration integration",
        "",
        status + ".",
        "",
        `The source measures ${source.duration.toFixed(3)} s. The prepared ${adjusted.channels}-channel PCM contains ${length} samples per channel at 48 kHz. Tempo factor ${factor.toFixed(6)}.`,
        `Source loudness ${source.integrated ?? "unmeasured"} LUFS and ${source.peak ?? "unmeasured"} dBTP. Prepared loudness ${adjusted.integrated ?? "unmeasured"} LUFS and ${adjusted.peak ?? "unmeasured"} dBTP.`,
        `Leading and trailing silence were estimated below −50 dBFS. Source ${source.leadingSilence.toFixed(3)} s and ${source.trailingSilence.toFixed(3)} s. Prepared ${adjusted.leadingSilence.toFixed(3)} s and ${adjusted.trailingSilence.toFixed(3)} s.`,
        `Video stream copied. AAC at 48 kHz, 192 kbps target. Verified ${verification.frames} decoded frames and exact ${verification.duration} s video.`,
        "",
        ...(alignment
          ? [
              "| Phrase | Expected time | Estimated time | Within cue window |",
              "| --- | --- | --- | --- |",
              ...alignment.checks.map(
                (check) =>
                  `| ${check.phrase} | ${check.expected.map((n) => n.toFixed(3)).join("–")} s | ${check.actual ? check.actual.map((n) => n.toFixed(3)).join("–") + " s" : "Unavailable"} | ${check.withinWindow ? "Yes" : "Review"} |`,
              ),
            ]
          : ["No word-alignment timestamps were available for this input."]),
        "",
      ].join("\n"),
    );
    console.log(status + " · " + output);
    return { output, outputWav, verification, status };
  } finally {
    try {
      for (const file of [stage, prepared, muxed])
        await rm(file, { force: true });
    } finally {
      await lock();
    }
  }
}
