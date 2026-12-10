import type { RenderPreset } from "../config/renderPresets";
import type { ShowcaseAutomation } from "../showcase/PreviewShowcase";
import type { bloomActiveCues } from "../videos/bloom-filter/story";
import type { outboxActiveCues } from "../videos/transactional-outbox/story";
import type { getActiveCues } from "../choreography/production";
import type {
  FrameInfo,
  FrameHealth,
  RenderDiagnostics,
} from "../engine/MotionGraphicsEngine";

export interface CanvasInfo {
  readonly width: number;
  readonly height: number;
  readonly pixelRatio: number;
  readonly preset: RenderPreset;
}

export interface MotionGraphicsBrowserAPI {
  readonly mode: "production" | "diagnostic" | "showcase";
  readonly showcase?: ShowcaseAutomation;
  readonly ready: boolean;
  readonly initializationError: string | null;
  renderFrame(frameIndex: number): Promise<void>;
  captureFrame(frameIndex?: number): Promise<Blob>;
  getFrameInfo(): FrameInfo | undefined;
  getActiveCues():
    | ReturnType<typeof getActiveCues>
    | ReturnType<typeof bloomActiveCues>
    | ReturnType<typeof outboxActiveCues>;
  getCanvasInfo(): CanvasInfo;
  getDiagnostics(): RenderDiagnostics | undefined;
  inspectFrame(): FrameHealth;
  setRenderPreset(preset: RenderPreset): Promise<void>;
  setExportMode(enabled: boolean): Promise<void>;
}

declare global {
  interface Window {
    __MOTION_GRAPHICS__: MotionGraphicsBrowserAPI;
  }
}
