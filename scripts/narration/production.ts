import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { existsSync } from "node:fs";
import { mkdir, readFile, rename, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { align, checkPlan, notes } from "../../src/narration/sync.ts";
import type { SyncPlan } from "../../src/narration/sync.ts";
import { alignmentWords } from "../export/audio.ts";
import {
  exportVideo,
  getPreset,
  presetRoot,
  PROJECT_ID,
} from "../export/config.ts";
import { atomicWrite, writeJson } from "../export/files.ts";
import { mediaTool, runTool } from "../export/tools.ts";
import { outputName, probeMedia, verifyVideo } from "../export/video.ts";
import { targetsFor } from "./targets.ts";

const execute = promisify(execFile);

function paths(episode: string, id: string) {
  exportVideo(episode);
  if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error("Invalid recording ID.");
  const dir = resolve("output", episode, "sync", id);
  const master = join(
    presetRoot("production", episode === PROJECT_ID ? undefined : episode),
    outputName("master", episode),
  );
  return {
    dir,
    master,
    wav: join(dir, "narration.wav"),
    planPath: join(dir, "timing.json"),
  };
}

async function transcribe(wav: string) {
  const python =
    process.env.STUDIO_SPEECH_PYTHON ??
    resolve(
      ".tools",
      "speech",
      process.platform === "win32" ? "Scripts/python.exe" : "bin/python",
    );
  if (!existsSync(python))
    throw new Error(
      "Set up local transcription in docs/narration.md or attach ElevenLabs timing JSON.",
    );
  const { stdout } = await execute(
    python,
    [resolve("scripts/narration/transcribe.py"), wav],
    {
      windowsHide: true,
      timeout: 300000,
      maxBuffer: 4 * 1024 * 1024,
    },
  );
  return JSON.parse(stdout) as unknown;
}

export async function analyzeRecording(
  episode: string,
  audio: Uint8Array,
  timing?: unknown,
) {
  const project = exportVideo(episode);
  const id = randomUUID();
  const { dir, master, wav, planPath } = paths(episode, id);
  await mkdir(dir, { recursive: true });
  const input = join(dir, "input");
  try {
    await atomicWrite(input, audio);
    await runTool(mediaTool("ffmpeg").command, [
      "-nostdin",
      "-v",
      "error",
      "-n",
      "-protocol_whitelist",
      "file",
      "-format_whitelist",
      "mp3,wav,mov,flac,ogg,aac",
      "-i",
      input,
      "-map",
      "0:a:0",
      "-t",
      "601",
      "-ar",
      "48000",
      "-c:a",
      "pcm_s16le",
      wav,
    ]);
    const track = (await probeMedia(wav)).streams[0];
    const duration = Number(track?.duration_ts) / 48000;
    if (!Number.isFinite(duration) || duration <= 0 || duration > 600)
      throw new Error("Choose an audio recording up to ten minutes long.");
    let inputWords: unknown;
    if (timing === undefined) inputWords = await transcribe(wav);
    else if (Array.isArray(timing)) inputWords = timing;
    else if (timing && typeof timing === "object" && "words" in timing) {
      const words = timing.words;
      inputWords = Array.isArray(words)
        ? words
            .filter(
              (word) =>
                word?.type !== "spacing" && word?.type !== "audio_event",
            )
            .map((word) => ({ ...word, word: word?.word ?? word?.text }))
        : words;
    } else inputWords = alignmentWords(timing);
    let plan = align(
      episode,
      project.timeline.fps,
      project.timeline.totalFrames,
      duration,
      targetsFor(episode),
      inputWords,
      timing === undefined ? "local speech" : "supplied timestamps",
    );
    const audioHash = createHash("sha256").update(audio).digest("hex");
    plan.audioHash = audioHash;
    if (
      timing &&
      typeof timing === "object" &&
      "cues" in timing &&
      "audioHash" in timing
    ) {
      const saved = timing as SyncPlan;
      if (
        saved.audioHash !== audioHash ||
        saved.episode !== episode ||
        saved.frames !== plan.frames ||
        !Array.isArray(saved.cues) ||
        saved.cues.length !== plan.cues.length ||
        saved.cues.some((cue, i) => cue.source !== plan.cues[i]!.source)
      )
        throw new Error(
          "This saved timing belongs to a different recording or episode.",
        );
      plan = withTimes(
        plan,
        saved.cues.map((cue) => cue.at),
      );
    }
    await writeJson(planPath, plan);
    await atomicWrite(join(dir, "notes.md"), notes(plan));
    return { id, plan, hasMaster: existsSync(master) };
  } catch (error) {
    await rm(wav, { force: true });
    throw error;
  } finally {
    await rm(input, { force: true });
  }
}

export function withTimes(plan: SyncPlan, times: unknown): SyncPlan {
  if (!Array.isArray(times) || times.length !== plan.cues.length)
    throw new Error("Supply one time per cue.");
  const cues = plan.cues.map((cue, i) =>
    times[i] === cue.at
      ? cue
      : {
          ...cue,
          at: times[i] as number,
          status: "manual" as const,
        },
  );
  const edited = { ...plan, cues };
  checkPlan(edited);
  return edited;
}

// The first output frame that may display source frame N is ceil(inverseMap(N)).
// The fps filter keeps the last source frame at each timestamp, matching sourceAt().
export function retimeFilter(plan: SyncPlan) {
  checkPlan(plan);
  let expression = "";
  for (let i = plan.cues.length - 1; i >= 0; i--) {
    const a = plan.cues[i]!;
    const b = plan.cues[i + 1] ?? {
      source: plan.sourceFrames,
      at: plan.frames,
    };
    const segment =
      a.at +
      "+ceil((N-" +
      a.source +
      ")*" +
      (b.at - a.at) +
      "/" +
      (b.source - a.source) +
      ")";
    expression = expression
      ? "if(lt(N," + b.source + ")," + segment + "," + expression + ")"
      : segment;
  }
  return (
    "settb=1/" +
    plan.fps +
    ",setpts='" +
    expression +
    "',fps=" +
    plan.fps +
    ":start_time=0:round=up,tpad=stop_mode=clone:stop=" +
    plan.frames +
    ",trim=end_frame=" +
    plan.frames +
    ",setpts=N/(" +
    plan.fps +
    "*TB)"
  );
}

export async function exportRecording(
  episode: string,
  id: string,
  times: unknown,
) {
  const { dir, master, wav, planPath } = paths(episode, id);
  const original = JSON.parse(await readFile(planPath, "utf8")) as SyncPlan;
  const plan = withTimes(original, times);
  if (plan.episode !== episode)
    throw new Error("Recording belongs to a different video.");
  const preset = getPreset("production", episode);
  if (!existsSync(master))
    throw new Error(
      "Render the silent production master for this episode first.",
    );
  const video = (await probeMedia(master)).streams.find(
    (stream) => stream.codec_type === "video",
  );
  if (
    !video ||
    video.width !== preset.width ||
    video.height !== preset.height ||
    video.avg_frame_rate !== preset.fps + "/1" ||
    Math.abs(Number(video.duration) - preset.seconds) > 0.001
  )
    throw new Error(
      "The silent master does not match this episode’s production timeline.",
    );
  const cut = join(dir, randomUUID());
  await mkdir(cut);
  const temporary = join(cut, "encoding.mp4");
  const file = join(cut, episode + "-synced.mp4");
  const seconds = plan.frames / plan.fps;
  try {
    await runTool(mediaTool("ffmpeg").command, [
      "-nostdin",
      "-v",
      "error",
      "-n",
      "-i",
      master,
      "-i",
      wav,
      "-map",
      "0:v:0",
      "-map",
      "1:a:0",
      "-vf",
      retimeFilter(plan),
      "-af",
      "apad,atrim=end_sample=" + Math.round(seconds * 48000),
      "-c:v",
      "libx264",
      "-preset",
      "fast",
      "-crf",
      "16",
      "-threads",
      "8",
      "-pix_fmt",
      "yuv420p",
      "-colorspace",
      "bt709",
      "-color_trc",
      "bt709",
      "-color_primaries",
      "bt709",
      "-color_range",
      "tv",
      "-video_track_timescale",
      "60000",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      "48000",
      "-movflags",
      "+faststart",
      temporary,
    ]);
    const verification = await verifyVideo(
      temporary,
      { ...preset, totalFrames: plan.frames, seconds },
      true,
    );
    await writeJson(join(cut, "timing.json"), plan);
    await atomicWrite(join(cut, "notes.md"), notes(plan));
    await writeJson(join(cut, "verification.json"), { ...verification, file });
    await rename(temporary, file);
    return file;
  } finally {
    await rm(temporary, { force: true });
  }
}
