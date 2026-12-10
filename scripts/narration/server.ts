import { createReadStream } from "node:fs";
import { pipeline } from "node:stream/promises";
import type { IncomingMessage } from "node:http";
import type { Plugin } from "vite";
import { analyzeRecording, exportRecording } from "./production.ts";

async function readBody(request: IncomingMessage, limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw new Error("Upload exceeds the size limit.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export function narrationServer(): Plugin {
  return {
    name: "local-narration",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/api/narration", async (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        const host = req.headers.host ?? "";
        if (
          req.method !== "POST" ||
          !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(host) ||
          req.headers.origin !== "http://" + host ||
          req.headers["x-studio-narration"] !== "1"
        ) {
          res.statusCode = 403;
          res.end("Open the local studio to use narration sync.");
          return;
        }
        try {
          const url = new URL(req.url ?? "/", "http://" + host);
          const episode = url.searchParams.get("episode") ?? "";
          if (url.pathname === "/analyze") {
            const bytes = await readBody(req, 64 * 1024 * 1024);
            const form = await new Response(new Uint8Array(bytes), {
              headers: { "Content-Type": req.headers["content-type"] ?? "" },
            }).formData();
            const audio = form.get("audio");
            const timing = form.get("timing");
            if (!audio || typeof audio === "string" || !audio.size)
              throw new Error("Choose an audio file.");
            const timestamps =
              timing && typeof timing !== "string"
                ? JSON.parse(await timing.text())
                : undefined;
            const result = await analyzeRecording(
              episode,
              new Uint8Array(await audio.arrayBuffer()),
              timestamps,
            );
            res.setHeader("Content-Type", "application/json");
            res.end(JSON.stringify(result));
            return;
          }
          if (url.pathname === "/export") {
            const { id, times } = JSON.parse(
              (await readBody(req, 65536)).toString("utf8"),
            );
            const file = await exportRecording(episode, id, times);
            res.setHeader("Content-Type", "video/mp4");
            res.setHeader(
              "Content-Disposition",
              'attachment; filename="' + episode + '-synced.mp4"',
            );
            await pipeline(createReadStream(file), res);
            return;
          }
          res.statusCode = 404;
          res.end("Unknown narration action.");
        } catch (error) {
          if (res.headersSent) {
            res.destroy();
            return;
          }
          res.statusCode = 400;
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          res.end(
            error instanceof Error
              ? error.message.slice(-1000)
              : "Narration processing failed.",
          );
        }
      });
    },
  };
}
