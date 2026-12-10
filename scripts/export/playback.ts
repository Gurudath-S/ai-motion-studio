import { createServer } from "node:http";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "@playwright/test";
import { contactSheet } from "./browser.ts";
import { atomicWrite, writeJson } from "./files.ts";

const checkpoints = [
  0, 90, 195, 450, 719, 810, 989, 1050, 1259, 1425, 1619, 1895, 2075, 2220,
  2450, 2640, 2759, 2884, 3059, 3179,
];

export async function inspectPlayback(
  file: string,
  root: string,
  fps: number,
  duration = 53,
  reviewFrames: readonly number[] = checkpoints,
) {
  const mp4 = await readFile(file);
  const server = createServer((request, response) => {
    if (request.url === "/") {
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      response.end(
        '<!doctype html><meta charset="utf-8"><title>Encoded quality review</title><video muted controls playsinline preload="auto" src="/master.mp4"></video>',
      );
      return;
    }
    if (request.url !== "/master.mp4") {
      response.writeHead(404).end();
      return;
    }
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "");
    const first = range ? Number(range[1]) : 0,
      last = range?.[2]
        ? Math.min(Number(range[2]), mp4.length - 1)
        : mp4.length - 1;
    if (first > last || first >= mp4.length) {
      response
        .writeHead(416, { "Content-Range": "bytes */" + mp4.length })
        .end();
      return;
    }
    response.writeHead(range ? 206 : 200, {
      "Content-Type": "video/mp4",
      "Accept-Ranges": "bytes",
      "Content-Length": last - first + 1,
      ...(range
        ? { "Content-Range": `bytes ${first}-${last}/${mp4.length}` }
        : {}),
    });
    response.end(
      request.method === "HEAD" ? undefined : mp4.subarray(first, last + 1),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  try {
    const address = server.address();
    if (typeof address !== "object" || !address)
      throw new Error("Playback server did not bind");
    browser = await chromium.launch({
      args: [
        "--autoplay-policy=no-user-gesture-required",
        ...(process.platform === "win32"
          ? ["--enable-gpu", "--use-angle=d3d11"]
          : []),
      ],
    });
    const page = await browser.newPage({
      viewport: { width: 900, height: 1000 },
    });
    await page.goto(`http://127.0.0.1:${address.port}/`);
    await page.waitForFunction(() => {
      const v = document.querySelector("video");
      return (v?.readyState ?? 0) >= 2 || v?.error;
    });
    const result = await page.evaluate(
      async ({ checkpoints, fps }) => {
        const video = document.querySelector("video")!;
        if (video.error) throw new Error(video.error.message);
        const canvas = document.createElement("canvas");
        canvas.width = 360;
        canvas.height = 640;
        const context = canvas.getContext("2d")!;
        const samples: { frame: number; mediaSeconds: number; png: string }[] =
          [];
        let next = 0,
          callbacks = 0,
          previousTime = -1,
          maxFrameGap = 0,
          presentedFrames = 0;
        function still(time: number) {
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          samples.push({
            frame: Math.round(time * fps),
            mediaSeconds: time,
            png: canvas.toDataURL("image/png").split(",")[1]!,
          });
        }
        still(0);
        next++;
        const start = performance.now();
        const completion = new Promise<void>((resolve, reject) => {
          const limit = setTimeout(
            () =>
              reject(
                new Error("Encoded playback did not finish in 85 seconds"),
              ),
            85000,
          );
          video.addEventListener(
            "ended",
            () => {
              clearTimeout(limit);
              resolve();
            },
            { once: true },
          );
          video.addEventListener(
            "error",
            () => {
              clearTimeout(limit);
              reject(new Error(video.error?.message));
            },
            { once: true },
          );
        });
        const onFrame: VideoFrameRequestCallback = (_, metadata) => {
          const time = metadata.mediaTime;
          callbacks++;
          presentedFrames = metadata.presentedFrames;
          if (previousTime >= 0)
            maxFrameGap = Math.max(maxFrameGap, time - previousTime);
          previousTime = time;
          if (
            next < checkpoints.length &&
            Math.round(time * fps) >= checkpoints[next]!
          ) {
            still(time);
            next++;
          }
          if (!video.ended) video.requestVideoFrameCallback(onFrame);
        };
        video.requestVideoFrameCallback(onFrame);
        try {
          await video.play();
          await completion;
        } catch (error) {
          void completion.catch(() => undefined);
          throw error;
        }
        if (
          samples.at(-1)?.frame !== Math.round((video.duration - 1 / fps) * fps)
        )
          still(video.duration - 1 / fps);
        const quality = video.getVideoPlaybackQuality();
        return {
          duration: video.duration,
          rate: video.playbackRate,
          elapsed: (performance.now() - start) / 1000,
          callbacks,
          presentedFrames,
          totalVideoFrames: quality.totalVideoFrames,
          droppedVideoFrames: quality.droppedVideoFrames,
          maxFrameGap,
          completed: video.ended,
          samples,
        };
      },
      { checkpoints: reviewFrames, fps },
    );
    if (
      !result.completed ||
      result.rate !== 1 ||
      Math.abs(result.duration - duration) > 0.001
    )
      throw new Error(
        "Encoded playback did not traverse the complete cut at 1×",
      );
    await writeJson(join(root, "reports", "playback-review.json"), {
      ...result,
      browser: browser.version(),
      samples: result.samples.map(({ frame, mediaSeconds }) => ({
        frame,
        mediaSeconds,
      })),
    });
    await atomicWrite(
      join(root, "reports", "playback-contact-sheet.png"),
      await contactSheet(
        browser,
        "Encoded MP4 · Samples during 1× playback",
        result.samples.map(({ frame, mediaSeconds, png }) => ({
          label: `${frame} · ${mediaSeconds.toFixed(2)} s`,
          png: Buffer.from(png, "base64"),
        })),
        5,
        188,
      ),
    );
    console.log(
      `Encoded playback finished at 1× in ${result.elapsed.toFixed(2)} s · ${result.droppedVideoFrames} display drops`,
    );
  } finally {
    try {
      await browser?.close();
    } finally {
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    }
  }
}
