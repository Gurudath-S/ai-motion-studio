import { BLOOM, VIDEO } from "./config/video.config";
import { getActiveCues, PRODUCTION_CUES } from "./choreography/production";
import { MotionGraphicsEngine } from "./engine/MotionGraphicsEngine";
import {
  bindControls,
  mountPreview,
  showPreviewError,
} from "./preview/PreviewControls";
import { diagnosticRegistration } from "./scenes/DiagnosticScene";
import { registerProductionScenes } from "./scenes/production/ProductionSceneRegistry";
import type { MotionGraphicsBrowserAPI } from "./types/browser";
import "./preview/preview.css";
import {
  bloomTimeline,
  bloomCues,
  bloomActiveCues,
} from "./videos/bloom-filter/story";
import { registerBloomScenes } from "./videos/bloom-filter/scene";
import {
  OUTBOX_ID,
  outboxTimeline,
  outboxCues,
  outboxActiveCues,
} from "./videos/transactional-outbox/story";
import { registerOutboxScenes } from "./videos/transactional-outbox/scene";

const app = document.querySelector<HTMLElement>("#app");
if (!app) throw new Error("Missing application root");
const canvas = mountPreview(app);
const path = location.pathname.replace(/\/$/, "");
const mode =
  import.meta.env.DEV && path === "/showcase"
    ? "showcase"
    : path === "/diagnostic"
      ? "diagnostic"
      : "production";
const selectedVideo = new URLSearchParams(location.search).get("video");
const bloomVideo =
  mode === "production" &&
  (path === "/bloom-filter" || selectedVideo === "bloom-filter");
const outboxVideo =
  mode === "production" &&
  (path === "/" + OUTBOX_ID || selectedVideo === OUTBOX_ID);
const showcase =
  mode === "showcase"
    ? (await import("./showcase/PreviewShowcase")).mountShowcase(app, canvas)
    : undefined;
const navigationItems = [
  {
    mode: "production",
    active: !bloomVideo && !outboxVideo,
    url: "/",
    title: "Consistent Hashing",
  },
  {
    mode: "production",
    active: bloomVideo,
    url: "/?video=bloom-filter",
    title: "Bloom Filter",
  },
  {
    mode: "production",
    active: outboxVideo,
    url: "/?video=" + OUTBOX_ID,
    title: "Transactional Outbox",
  },
  { mode: "diagnostic", url: "/diagnostic", title: "Diagnostic preview" },
  ...(import.meta.env.DEV
    ? [{ mode: "showcase", url: "/showcase", title: "Component showcase" }]
    : []),
];
const subtitle = app.querySelector(".brand p");
if (subtitle)
  subtitle.textContent = navigationItems.find(
    (item) => item.mode === mode && item.active !== false,
  )!.title;
for (const item of navigationItems) {
  if (item.mode === mode && item.active !== false) continue;
  const navigation = document.createElement("a");
  navigation.className = "preview-mode-link";
  navigation.href = item.url;
  navigation.textContent = item.title;
  subtitle?.append("  ·  ", navigation);
}
const engine =
  showcase?.engine ??
  new MotionGraphicsEngine(canvas, {
    timeline: outboxVideo
      ? outboxTimeline
      : bloomVideo
        ? bloomTimeline
        : undefined,
    fallbackScene: mode === "diagnostic" ? diagnosticRegistration : undefined,
    ...(mode === "production" &&
      !outboxVideo && {
        bloom: { ...BLOOM, strength: 0.29, radius: 0.18 },
        grid: { spacing: 0.6, opacity: 0.33, fadeRadius: 0.91, depth: 0.21 },
      }),
    onError: (error) => showPreviewError(app, error),
  });
if (mode === "production") {
  if (outboxVideo) registerOutboxScenes(engine);
  else if (bloomVideo) registerBloomScenes(engine);
  else registerProductionScenes(engine);
  canvas.setAttribute(
    "aria-label",
    (outboxVideo
      ? "Transactional Outbox"
      : bloomVideo
        ? "Bloom Filter"
        : "Consistent hashing") + " production video",
  );
}
const productionMarkers = Object.values(PRODUCTION_CUES)
  .flatMap((cues) => Object.values(cues))
  .map((cue) => ({ frame: cue.start, label: cue.label }))
  .sort((a, b) => a.frame - b.frame)
  .filter(
    (cue, index, markers) =>
      index === 0 || cue.frame !== markers[index - 1]!.frame,
  );
const unbind = bindControls(
  app,
  engine,
  mode === "production"
    ? outboxVideo
      ? outboxCues
      : bloomVideo
        ? bloomCues
        : productionMarkers
    : [],
);
const unmountNarration =
  import.meta.env.DEV && mode === "production"
    ? (await import("./preview/NarrationPanel")).mountNarration(
        app,
        engine,
        outboxVideo
          ? OUTBOX_ID
          : bloomVideo
            ? "bloom-filter"
            : "consistent-hashing",
      )
    : undefined;
let initializationError: string | null = null;

const api: MotionGraphicsBrowserAPI = {
  mode,
  ...(showcase ? { showcase: showcase.api } : {}),
  get ready() {
    return engine.isReady();
  },
  get initializationError() {
    return initializationError;
  },
  renderFrame: (frame) => engine.renderFrame(frame),
  captureFrame: (frame) => engine.captureFrame(frame),
  getFrameInfo: () => engine.getFrameInfo(),
  getActiveCues: () =>
    mode === "production"
      ? (outboxVideo
          ? outboxActiveCues
          : bloomVideo
            ? bloomActiveCues
            : getActiveCues)(engine.getCurrentFrame())
      : [],
  getDiagnostics: () => engine.getDiagnostics(),
  inspectFrame: () => engine.inspectFrame(),
  getCanvasInfo: () => ({
    width: canvas.width,
    height: canvas.height,
    pixelRatio: VIDEO.pixelRatio,
    preset: engine.renderPreset,
  }),
  setRenderPreset: (preset) => engine.setRenderPreset(preset),
  setExportMode: (enabled) => engine.setExportMode(enabled),
};
window.__MOTION_GRAPHICS__ = api;

void engine.initialize().catch((error: unknown) => {
  initializationError = error instanceof Error ? error.message : String(error);
  showPreviewError(app, error);
});

const lifetime = new AbortController();
function dispose(): void {
  lifetime.abort();
  showcase?.dispose();
  unmountNarration?.();
  unbind();
  void engine.dispose().catch(console.error);
}
window.addEventListener(
  "pagehide",
  (event) => {
    if (event.persisted) engine.pause();
    else dispose();
  },
  { signal: lifetime.signal },
);
import.meta.hot?.dispose(dispose);
