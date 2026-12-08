import { createHash } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { createServer } from "node:http";
import { once } from "node:events";
import { arch, platform, release } from "node:os";
import { chromium } from "@playwright/test";
import type { Browser, Page } from "@playwright/test";
import type {} from "../../src/types/browser.ts";
import type { ExportPreset, RenderOptions } from "./config.ts";
import type { CaptureEnvironment } from "./manifest.ts";
import { validatePng } from "./png.ts";

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".ttf": "font/ttf",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".json": "application/json",
};

export async function startBuiltSite(directory = resolve("dist")) {
  const files = new Map<string, Buffer>();
  try {
    for (const file of (
      await readdir(directory, { recursive: true, withFileTypes: true })
    ).filter((entry) => entry.isFile())) {
      const path = join(file.parentPath, file.name);
      files.set(
        "/" + path.slice(directory.length + 1).replaceAll("\\", "/"),
        await readFile(path),
      );
    }
  } catch (error) {
    throw new Error("Could not read the production build. Run npm run build.", {
      cause: error,
    });
  }
  if (!files.has("/index.html"))
    throw new Error("No production index.html. Run npm run build.");
  const hash = createHash("sha256").update(await readFile("package-lock.json"));
  for (const name of [...files.keys()].sort())
    hash.update(name).update("\0").update(files.get(name)!);
  const buildDigest = hash.digest("hex");
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://127.0.0.1").pathname;
    const name = path === "/" ? "/index.html" : path;
    const data = files.get(name);
    response.writeHead(data ? 200 : 404, {
      "Content-Type": contentTypes[extname(name)] ?? "application/octet-stream",
    });
    response.end(data ?? "Not found");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (typeof address !== "object" || address === null)
    throw new Error("Could not obtain the preview URL");
  return {
    url: `http://127.0.0.1:${address.port}/`,
    buildDigest,
    close: async () => {
      server.close();
      server.closeAllConnections();
      await once(server, "close");
    },
  };
}

export function fingerprint(
  buildDigest: string,
  preset: ExportPreset,
  environment: CaptureEnvironment,
) {
  return createHash("sha256")
    .update(
      JSON.stringify({
        captureSchema: 1,
        buildDigest,
        preset,
        environment,
        platform: platform(),
        release: release(),
        arch: arch(),
      }),
    )
    .digest("hex");
}

export async function openCapture(
  url: string,
  preset: ExportPreset,
  gpu: RenderOptions["gpu"],
) {
  const args =
    gpu === "software"
      ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
      : ["--enable-gpu", "--use-angle=d3d11"];
  const browser = await chromium.launch({ args, timeout: 30000 });
  try {
    const page = await browser.newPage({
      viewport: { width: 1360, height: 1000 },
      deviceScaleFactor: 1,
    });
    await page.route("http{s,}://**/*", (route) =>
      new URL(route.request().url()).origin === new URL(url).origin
        ? route.continue()
        : route.abort("blockedbyclient"),
    );
    await page.goto(url, { timeout: 30000 });
    await page.waitForFunction(
      () =>
        window.__MOTION_GRAPHICS__?.ready ||
        window.__MOTION_GRAPHICS__?.initializationError,
      {},
      { timeout: 30000 },
    );
    const details = await page.evaluate(async (name) => {
      const api = window.__MOTION_GRAPHICS__;
      if (api.initializationError || !api.ready || api.mode !== "production")
        throw new Error(
          api.initializationError ?? "Production canvas did not initialize",
        );
      await api.setExportMode(true);
      await api.setRenderPreset(name);
      const canvas = document.querySelector("canvas");
      const gl = canvas?.getContext("webgl2");
      if (!gl || gl.isContextLost())
        throw new Error("A production WebGL 2 canvas is required");
      const info = gl.getExtension("WEBGL_debug_renderer_info");
      return {
        renderer: String(
          gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
        ),
        vendor: String(
          gl.getParameter(info?.UNMASKED_VENDOR_WEBGL ?? gl.VENDOR),
        ),
        webgl: String(gl.getParameter(gl.VERSION)),
        maxSamples: Number(gl.getParameter(gl.MAX_SAMPLES)),
      };
    }, preset.name);
    if (
      gpu === "hardware" &&
      /swiftshader|software|basic render/i.test(details.renderer)
    )
      throw new Error(
        "Hardware WebGL is unavailable. Use --gpu software for a separate job.",
      );
    if (details.maxSamples < preset.samples)
      throw new Error(
        "This renderer cannot supply the requested compositor samples",
      );
    return {
      browser,
      page,
      environment: {
        browser: browser.version(),
        ...details,
      } satisfies CaptureEnvironment,
    };
  } catch (error) {
    await browser.close();
    throw error;
  }
}
export type Capture = Awaited<ReturnType<typeof openCapture>>;

export async function grab(
  capture: Pick<Capture, "page">,
  index: number,
  preset: ExportPreset,
  scene: string,
) {
  const timelineFrame = index * preset.step;
  const start = performance.now();
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await Promise.race([
      capture.page.evaluate(async (requested) => {
        const api = window.__MOTION_GRAPHICS__;
        // captureFrame awaits scene/text evaluation, submits WebGL, and snapshots the transient back buffer.
        const blob = await api.captureFrame(requested);
        const info = api.getFrameInfo();
        const size = api.getCanvasInfo();
        const diagnostics = api.getDiagnostics();
        const health = api.inspectFrame();
        const guide = Boolean(
          document.querySelector(".safe-overlay")?.getClientRects().length,
        );
        const data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result).split(",")[1]!);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
        const heap =
          (performance as Performance & { memory?: { usedJSHeapSize: number } })
            .memory?.usedJSHeapSize ?? null;
        return {
          data,
          info,
          size,
          clipped: diagnostics?.essentialContentClipped,
          health,
          guide,
          heap,
        };
      }, timelineFrame),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("Canvas capture timed out after 30 seconds")),
          30000,
        );
      }),
    ]);
    if (
      result.size.width !== preset.width ||
      result.size.height !== preset.height ||
      result.size.preset !== preset.name ||
      result.size.pixelRatio !== 1 ||
      result.info?.frameIndex !== timelineFrame ||
      result.info.sceneId !== scene ||
      result.info.renderedSceneId !== scene ||
      result.info.timeSeconds !== timelineFrame / preset.timelineFps ||
      result.clipped !== false ||
      result.guide ||
      result.health.visibleMeshes < 2 ||
      result.health.invalidNodes.length
    )
      throw new Error(
        `Invalid capture at timeline frame ${timelineFrame}: ${JSON.stringify({ ...result, data: undefined })}`,
      );
    const png = Buffer.from(result.data, "base64");
    const record = validatePng(png, preset.width, preset.height);
    return {
      png,
      record,
      ms: performance.now() - start,
      heap: result.heap,
      state: result.info,
    };
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export interface SheetTile {
  label: string;
  png: Buffer;
}
export async function contactSheet(
  browser: Browser,
  title: string,
  tiles: readonly SheetTile[],
  columns = 5,
  width = 190,
) {
  const page: Page = await browser.newPage();
  try {
    const base64 = await page.evaluate(
      async ({ title, tiles, columns, width }) => {
        const height = Math.round((width * 16) / 9),
          gap = 12,
          rowHeight = height + 32,
          header = 52;
        const canvas = document.createElement("canvas");
        canvas.width = gap + columns * (width + gap);
        canvas.height = header + Math.ceil(tiles.length / columns) * rowHeight;
        const context = canvas.getContext("2d")!;
        context.fillStyle = "#151a22";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = "#f8fafc";
        context.font = "600 20px system-ui";
        context.fillText(title, gap, 33);
        context.font = "13px system-ui";
        context.imageSmoothingQuality = "high";
        for (const [i, tile] of tiles.entries()) {
          const image = new Image();
          image.src = "data:image/png;base64," + tile.png;
          await image.decode();
          const x = gap + (i % columns) * (width + gap),
            y = header + Math.floor(i / columns) * rowHeight;
          context.drawImage(image, x, y, width, height);
          context.fillText(tile.label, x, y + height + 18, width);
        }
        return canvas.toDataURL("image/png").split(",")[1]!;
      },
      {
        title,
        columns,
        width,
        tiles: tiles.map((tile) => ({
          ...tile,
          png: tile.png.toString("base64"),
        })),
      },
    );
    return Buffer.from(base64, "base64");
  } finally {
    await page.close();
  }
}
