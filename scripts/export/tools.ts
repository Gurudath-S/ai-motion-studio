import { execFile, execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { promisify } from "node:util";

const exec = promisify(execFile);
export const runTool = (command: string, args: readonly string[]) =>
  exec(command, [...args], {
    windowsHide: true,
    maxBuffer: 32 * 1024 * 1024,
    encoding: "utf8",
  });

export function mediaTool(name: "ffmpeg" | "ffprobe") {
  const override =
    process.env[name === "ffmpeg" ? "FFMPEG_PATH" : "FFPROBE_PATH"];
  const local = resolve(
    ".tools",
    name + (process.platform === "win32" ? ".exe" : ""),
  );
  const candidates = [...(override ? [override] : [local, name])];
  if (!override && name === "ffmpeg") {
    try {
      const python = execFileSync(
        "python",
        ["-c", "import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())"],
        {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
          windowsHide: true,
        },
      ).trim();
      if (python && existsSync(python)) candidates.push(python);
    } catch {
      /* imageio-ffmpeg is an optional local installation */
    }
  }
  for (const candidate of candidates) {
    try {
      if (candidate === local && !existsSync(candidate)) continue;
      const version = execFileSync(candidate, ["-version"], {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        windowsHide: true,
        timeout: 10000,
      }).split(/\r?\n/)[0]!;
      return { command: candidate, version };
    } catch {
      /* try the next installation candidate */
    }
  }
  throw new Error(
    name +
      " was not found. Set " +
      (name === "ffmpeg" ? "FFMPEG_PATH" : "FFPROBE_PATH") +
      " to its executable or put it on PATH.",
  );
}

export async function toolPreflight() {
  const ffmpeg = mediaTool("ffmpeg"),
    ffprobe = mediaTool("ffprobe");
  const { stdout: encoders } = await runTool(ffmpeg.command, [
    "-hide_banner",
    "-encoders",
  ]);
  const { stdout: filters } = await runTool(ffmpeg.command, [
    "-hide_banner",
    "-filters",
  ]);
  if (!/\blibx264\b/.test(encoders) || !/\bzscale\b/.test(filters))
    throw new Error(
      "FFmpeg must include libx264 and zscale for the production master",
    );
  return {
    ffmpeg,
    ffprobe,
    aac: /\baac\b/.test(encoders),
    quickSyncListed: /\bh264_qsv\b/.test(encoders),
  };
}
