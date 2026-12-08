import { isRenderPreset, RENDER_PRESETS } from "../config/renderPresets";
import type { MotionGraphicsEngine } from "../engine/MotionGraphicsEngine";
import { PLAYBACK_SPEEDS } from "./PreviewController";
import type { PlaybackSpeed } from "./PreviewController";

export function mountPreview(root: HTMLElement): HTMLCanvasElement {
  root.innerHTML = `
    <header class="masthead">
      <div class="brand">
        <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i></span>
        <div><h1>Motion Graphics Engine</h1><p>Diagnostic preview</p></div>
      </div>
      <p class="format" data-format></p>
    </header>
    <main class="workspace">
      <section class="viewer" aria-label="Video preview">
        <div class="viewer-header">
          <h2>Composition</h2>
          <span class="state" data-state>Loading renderer</span>
        </div>
        <div class="stage">
          <div class="composition">
            <canvas aria-label="Diagnostic animation"></canvas>
            <div class="safe-overlay" aria-hidden="true" hidden>
              <div class="safe-rect"><span class="crosshair"></span></div>
              <span class="crosshair canvas-center"></span>
              <span class="safe-caption">Safe area</span>
            </div>
          </div>
        </div>
        <div class="timeline">
          <label for="scrubber">Timeline</label>
          <span class="timestamp" data-timestamp></span>
          <input id="scrubber" type="range" min="0" step="1" value="0" aria-label="Timeline frame" data-interactive />
          <div class="timeline-scale"><span>00:00</span><span data-runtime></span></div>
        </div>
      </section>
      <aside class="settings" aria-label="Preview controls">
        <section class="panel">
          <h2>Playback</h2>
          <div class="transport">
            <button id="play" type="button" class="primary" data-interactive>Play</button>
            <button id="restart" type="button" title="Restart at frame 0" data-interactive>Restart</button>
            <button id="previous" type="button" data-interactive>Previous frame</button>
            <button id="next" type="button" data-interactive>Next frame</button>
          </div>
          <label class="field" for="scene">Scene marker<select id="scene" data-interactive></select></label>
          <label class="field" for="speed">Playback speed<select id="speed" data-interactive></select></label>
          <label class="toggle"><input id="loop" type="checkbox" data-interactive /> Loop playback</label>
        </section>
        <section class="panel">
          <h2>Rendering</h2>
          <label class="field" for="preset">Render preset<select id="preset" data-interactive></select></label>
          <label class="toggle"><input id="bloom" type="checkbox" data-interactive /> Selective bloom</label>
          <label class="toggle"><input id="grid" type="checkbox" data-interactive /> Background grid</label>
          <label class="toggle"><input id="safe" type="checkbox" data-interactive /> Safe-area guides</label>
          <button id="screenshot" type="button" class="capture" data-interactive>Download frame PNG</button>
        </section>
        <section class="panel diagnostics">
          <h2>Frame diagnostics</h2>
          <dl>
            <div><dt>Draw calls</dt><dd data-draws>–</dd></div>
            <div><dt>Triangles</dt><dd data-triangles>–</dd></div>
            <div><dt>Geometries</dt><dd data-geometries>–</dd></div>
            <div><dt>Textures</dt><dd data-textures>–</dd></div>
            <div><dt>Frame time</dt><dd data-frame-time>–</dd></div>
            <div><dt>Essential content</dt><dd data-clipping>–</dd></div>
          </dl>
        </section>
      </aside>
      <p class="error" role="alert" hidden></p>
    </main>
  `;
  return get<HTMLCanvasElement>(root, "canvas");
}

function get<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Missing preview element ${selector}`);
  return element;
}

function timestamp(seconds: number, precise = false): string {
  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const whole = String(Math.floor(seconds % 60)).padStart(2, "0");
  const ms = String(Math.floor((seconds % 1) * 1000 + 1e-8)).padStart(3, "0");
  return `${minutes}:${whole}${precise ? "." + ms : ""}`;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function showPreviewError(root: HTMLElement, error: unknown): void {
  const message = get<HTMLElement>(root, ".error");
  message.hidden = false;
  message.textContent = errorText(error);
  get(root, "[data-state]").textContent = "Render error";
}

export interface PreviewCue {
  readonly frame: number;
  readonly label: string;
}

export function bindControls(
  root: HTMLElement,
  engine: MotionGraphicsEngine,
  cues: readonly PreviewCue[] = [],
): () => void {
  const { timeline } = engine;
  const abort = new AbortController();
  const play = get<HTMLButtonElement>(root, "#play");
  const previous = get<HTMLButtonElement>(root, "#previous");
  const next = get<HTMLButtonElement>(root, "#next");
  const scrubber = get<HTMLInputElement>(root, "#scrubber");
  const scene = get<HTMLSelectElement>(root, "#scene");
  const preset = get<HTMLSelectElement>(root, "#preset");
  const speed = get<HTMLSelectElement>(root, "#speed");
  const bloom = get<HTMLInputElement>(root, "#bloom");
  const grid = get<HTMLInputElement>(root, "#grid");
  const safe = get<HTMLInputElement>(root, "#safe");
  const loop = get<HTMLInputElement>(root, "#loop");
  const composition = get<HTMLElement>(root, ".composition");
  const overlay = get<HTMLElement>(root, ".safe-overlay");
  const diagnostics = get<HTMLElement>(root, ".diagnostics");
  const state = get<HTMLElement>(root, "[data-state]");
  const format = get<HTMLElement>(root, "[data-format]");
  const frameDisplay = get<HTMLElement>(root, "[data-timestamp]");
  const cueSelect = cues.length ? document.createElement("select") : undefined;
  if (cueSelect) {
    cueSelect.id = "production-cue";
    cueSelect.dataset.interactive = "";
    cueSelect.add(new Option("Jump to a cue", ""));
    for (const cue of cues)
      cueSelect.add(
        new Option(
          `${timestamp(cue.frame / timeline.fps)}  ${cue.label}`,
          String(cue.frame),
        ),
      );
    const field = document.createElement("label");
    field.className = "field";
    field.append("Choreography cue", cueSelect);
    scene.closest("label")?.after(field);
  }
  const readings = [
    "draws",
    "triangles",
    "geometries",
    "textures",
    "frame-time",
    "clipping",
  ].map((key) => get<HTMLElement>(root, `[data-${key}]`));
  const inputs = root.querySelectorAll<
    HTMLInputElement | HTMLSelectElement | HTMLButtonElement
  >("[data-interactive]");
  const capture = get<HTMLButtonElement>(root, "#screenshot");
  let scrubTarget: number | undefined;
  let scrubbing = false;
  let lastPreset: string | undefined;

  for (const item of timeline.scenes) {
    const name = item.id
      .split("-")
      .map((word) => word[0]?.toUpperCase() + word.slice(1))
      .join(" ");
    scene.add(
      new Option(
        `${timestamp(item.startFrame / timeline.fps)}  ${name}`,
        item.id,
      ),
    );
  }
  for (const [name, output] of Object.entries(RENDER_PRESETS)) {
    const label = (name[0]?.toUpperCase() ?? "") + name.slice(1);
    preset.add(
      new Option(`${label} · ${output.width} × ${output.height}`, name),
    );
  }
  for (const rate of PLAYBACK_SPEEDS)
    speed.add(new Option(`${rate}×`, String(rate)));
  speed.value = "1";
  scrubber.max = String(timeline.totalFrames - 1);
  get(root, "[data-runtime]").textContent = timestamp(timeline.durationSeconds);

  function refresh(): void {
    const info = engine.getFrameInfo();
    const frame = info?.frameIndex ?? 0;
    const locked = !engine.isReady() || engine.exporting;
    for (const input of inputs) input.disabled = locked;
    previous.disabled ||= frame === 0;
    next.disabled ||= frame === timeline.totalFrames - 1;
    play.disabled ||= frame === timeline.totalFrames - 1 && !loop.checked;
    capture.disabled ||= scrubbing;
    play.textContent = engine.playing ? "Pause" : "Play";
    play.setAttribute("aria-pressed", String(engine.playing));
    state.dataset.status = engine.isReady() ? "ready" : "loading";
    state.textContent = engine.exporting
      ? "Export mode"
      : engine.isReady()
        ? engine.playing
          ? "Playing"
          : "Ready"
        : "Loading renderer";
    if (!scrubbing) scrubber.value = String(frame);
    scrubber.setAttribute(
      "aria-valuetext",
      `Frame ${scrubbing ? scrubber.value : frame}`,
    );
    frameDisplay.textContent = `${timestamp(frame / timeline.fps, true)} / ${timestamp(timeline.durationSeconds)} · Frame ${frame} / ${timeline.totalFrames - 1}`;
    if (info) scene.value = info.sceneId;
    bloom.checked = engine.bloomEnabled;
    grid.checked = engine.gridEnabled;
    overlay.hidden = engine.exporting || !safe.checked;
    diagnostics.hidden = engine.exporting;
    if (engine.renderPreset !== lastPreset) {
      lastPreset = engine.renderPreset;
      preset.value = lastPreset;
      const { width, height } = RENDER_PRESETS[engine.renderPreset];
      const rect = engine.layout.safeArea;
      format.textContent = `${width} × ${height}  /  ${timeline.fps} FPS`;
      composition.style.setProperty("--aspect", String(width / height));
      overlay.style.setProperty("--safe-x", `${(rect.x / width) * 100}%`);
      overlay.style.setProperty("--safe-y", `${(rect.y / height) * 100}%`);
      overlay.style.setProperty("--safe-w", `${(rect.width / width) * 100}%`);
      overlay.style.setProperty("--safe-h", `${(rect.height / height) * 100}%`);
    }
    const stats = engine.getDiagnostics();
    if (stats)
      [
        stats.drawCalls,
        stats.triangles,
        stats.geometries,
        stats.textures,
        `${stats.frameMs.toFixed(1)} ms`,
        stats.essentialContentClipped == null
          ? "–"
          : stats.essentialContentClipped
            ? "Outside safe area"
            : "Inside safe area",
      ].forEach((value, index) => {
        readings[index]!.textContent = String(value);
      });
  }

  const on = (element: HTMLElement, event: string, work: () => unknown) => {
    element.addEventListener(
      event,
      () => {
        if (!engine.isReady() || engine.exporting) return;
        try {
          void Promise.resolve(work()).catch((error) =>
            showPreviewError(root, error),
          );
        } catch (error) {
          showPreviewError(root, error);
        }
      },
      { signal: abort.signal },
    );
  };

  on(play, "click", () => (engine.playing ? engine.pause() : engine.play()));
  on(get(root, "#restart"), "click", async () => {
    const resume = engine.playing;
    await engine.seek(0);
    if (resume) engine.play();
  });
  on(previous, "click", () =>
    engine.seek(Math.max(0, engine.getCurrentFrame() - 1)),
  );
  on(next, "click", () =>
    engine.seek(
      Math.min(timeline.totalFrames - 1, engine.getCurrentFrame() + 1),
    ),
  );
  on(scrubber, "input", async () => {
    scrubTarget = scrubber.valueAsNumber;
    if (scrubbing) return;
    scrubbing = true;
    try {
      while (scrubTarget !== undefined && !engine.exporting) {
        const frame = scrubTarget;
        scrubTarget = undefined;
        await engine.seek(frame);
      }
    } finally {
      scrubTarget = undefined;
      scrubbing = false;
      refresh();
    }
  });
  on(scene, "change", () => {
    const item = timeline.scenes.find(({ id }) => id === scene.value);
    if (item) return engine.seek(item.startFrame);
  });
  if (cueSelect)
    on(cueSelect, "change", () => {
      if (cueSelect.value === "") return;
      const frame = Number(cueSelect.value);
      cueSelect.value = "";
      return engine.seek(frame);
    });
  on(speed, "change", () =>
    engine.setPlaybackSpeed(Number(speed.value) as PlaybackSpeed),
  );
  on(loop, "change", () => {
    engine.setLoop(loop.checked);
    refresh();
  });
  on(preset, "change", () => {
    if (isRenderPreset(preset.value))
      return engine.setRenderPreset(preset.value);
  });
  on(bloom, "change", () => engine.setBloomEnabled(bloom.checked));
  on(grid, "change", () => engine.setGridEnabled(grid.checked));
  on(safe, "change", refresh);
  on(capture, "click", async () => {
    const frame = engine.getCurrentFrame();
    const blob = await engine.captureFrame(frame);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `frame-${String(frame).padStart(4, "0")}.png`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const unsubscribe = engine.subscribe(refresh);
  refresh();
  return () => {
    abort.abort();
    unsubscribe();
  };
}
