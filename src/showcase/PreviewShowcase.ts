import { VIDEO } from "../config/video.config";
import { MotionGraphicsEngine } from "../engine/MotionGraphicsEngine";
import { Timeline } from "../engine/Timeline";
import { showPreviewError } from "../preview/PreviewControls";
import { ComponentShowcase } from "./ComponentShowcase";
import { isShowcaseId, SHOWCASES } from "./ShowcaseRegistry";
import type {
  ShowcaseId,
  ShowcasePatch,
  ShowcaseSelection,
} from "./ShowcaseRegistry";

const sceneId = "component-showcase";
const seconds = 6;

export interface ShowcaseAutomation {
  readonly id: ShowcaseId;
  readonly selection: ShowcaseSelection;
  selectShowcase(id: ShowcaseId): Promise<void>;
  setShowcaseState(patch: ShowcasePatch): Promise<void>;
  renderShowcaseFrame(frame: number): Promise<void>;
}

export function mountShowcase(
  root: HTMLElement,
  canvas: HTMLCanvasElement,
): {
  engine: MotionGraphicsEngine;
  api: ShowcaseAutomation;
  dispose: () => void;
} {
  const timeline = new Timeline(VIDEO.fps, seconds, [
    { id: sceneId, startFrame: 0, endFrame: seconds * VIDEO.fps },
  ]);
  const engine = new MotionGraphicsEngine(canvas, {
    timeline,
    onError: (error) => showPreviewError(root, error),
  });
  let current = new ComponentShowcase("infrastructure");
  engine.registerScene({ id: sceneId, create: () => current });
  const settings = root.querySelector<HTMLElement>(".settings")!;
  const subtitle = root.querySelector<HTMLElement>(".brand p")!;
  subtitle.textContent = "Component showcase";
  canvas.setAttribute("aria-label", "Motion graphics component showcase");
  root.querySelector("#scene")?.closest("label")?.setAttribute("hidden", "");
  const panel = document.createElement("section");
  panel.className = "panel showcase-settings";
  panel.innerHTML = `
    <h2>Component showcase</h2>
    <label class="field">Component<select id="showcase-component" data-interactive></select></label>
    <label class="field">State<select id="showcase-state" data-interactive></select></label>
    <label class="toggle" data-reveal-controls><input id="showcase-override" type="checkbox" data-interactive /> Set path reveal independently</label>
    <label class="field" data-reveal-controls>Path reveal<input id="showcase-reveal" type="range" min="0" max="100" value="100" data-interactive /></label>
  `;
  settings.prepend(panel);
  const components = panel.querySelector<HTMLSelectElement>(
    "#showcase-component",
  )!;
  const variants = panel.querySelector<HTMLSelectElement>("#showcase-state")!;
  const override = panel.querySelector<HTMLInputElement>("#showcase-override")!;
  const reveal = panel.querySelector<HTMLInputElement>("#showcase-reveal")!;
  const revealControls = panel.querySelectorAll<HTMLElement>(
    "[data-reveal-controls]",
  );
  for (const [id, { label }] of Object.entries(SHOWCASES))
    components.add(new Option(label, id));
  let pending: Promise<unknown> = Promise.resolve();
  let closed = false;
  const enqueue = (operation: () => Promise<void>) => {
    if (closed)
      return Promise.reject(new Error("Showcase controls are disposed"));
    engine.pause();
    const result = pending.then(operation);
    pending = result.catch(() => undefined);
    return result;
  };
  let previousId: ShowcaseId | undefined;
  function updateControls(): void {
    const { id, selection } = current;
    components.value = id;
    if (id !== previousId) {
      variants.replaceChildren(
        ...Object.entries(SHOWCASES[id].variants).map(
          ([value, label]) => new Option(label, value),
        ),
      );
      previousId = id;
    }
    variants.value = selection.variant;
    const canReveal =
      (id === "hashing" && selection.variant !== "virtual-node") ||
      id === "consistent" ||
      (id === "virtual" && selection.variant !== "before");
    revealControls.forEach((element) => (element.hidden = !canReveal));
    override.checked = selection.reveal !== undefined;
    reveal.value = String(Math.round((selection.reveal ?? 1) * 100));
  }
  const api: ShowcaseAutomation = {
    get id() {
      return current.id;
    },
    get selection() {
      return current.selection;
    },
    selectShowcase(id) {
      return enqueue(async () => {
        if (!isShowcaseId(id)) throw new RangeError(`Unknown showcase: ${id}`);
        if (id === current.id) return;
        const next = new ComponentShowcase(id);
        await engine.replaceScene({ id: sceneId, create: () => next });
        current = next;
        updateControls();
      });
    },
    setShowcaseState(patch) {
      return enqueue(async () => {
        current.update(patch);
        const frame =
          patch.progress === undefined
            ? engine.getCurrentFrame()
            : Math.round((timeline.totalFrames - 1) * patch.progress);
        await engine.renderFrame(frame);
        updateControls();
      });
    },
    renderShowcaseFrame(frame) {
      return enqueue(() => engine.renderFrame(frame));
    },
  };

  const abort = new AbortController();
  function listen(
    input: HTMLInputElement | HTMLSelectElement,
    event: string,
    run: () => Promise<void>,
  ): void {
    input.addEventListener(
      event,
      () => {
        if (!engine.isReady() || engine.exporting) return;
        void run().catch((error) => showPreviewError(root, error));
      },
      { signal: abort.signal },
    );
  }
  listen(components, "change", () =>
    isShowcaseId(components.value)
      ? api.selectShowcase(components.value)
      : Promise.resolve(),
  );
  listen(variants, "change", () =>
    api.setShowcaseState({ variant: variants.value }),
  );
  listen(override, "change", () =>
    api.setShowcaseState({
      reveal: override.checked ? Number(reveal.value) / 100 : null,
    }),
  );
  listen(reveal, "change", () =>
    api.setShowcaseState({ reveal: Number(reveal.value) / 100 }),
  );
  updateControls();

  return {
    engine,
    api,
    dispose: () => {
      closed = true;
      abort.abort();
    },
  };
}
