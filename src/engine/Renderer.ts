import {
  NoToneMapping,
  PCFShadowMap,
  SRGBColorSpace,
  WebGLRenderer,
} from "three";
import { VIDEO } from "../config/video.config";
import type { Dimensions } from "../layout/SafeArea";

export interface RenderSettings {
  readonly exposure?: number;
  readonly shadows?: "off" | "draft" | "high";
  readonly postProcessing?: boolean;
}

export function createRenderer(
  canvas: HTMLCanvasElement,
  { exposure = 1, shadows = "off" }: RenderSettings,
): WebGLRenderer {
  if (!Number.isFinite(exposure) || exposure <= 0)
    throw new RangeError("Exposure must be positive");
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(VIDEO.pixelRatio);
  renderer.outputColorSpace = SRGBColorSpace;
  // The linear compositor maps HDR highlights before OutputPass.
  renderer.toneMapping = NoToneMapping;
  renderer.toneMappingExposure = exposure;
  renderer.shadowMap.enabled = shadows !== "off";
  renderer.shadowMap.type = PCFShadowMap;
  renderer.info.autoReset = false;
  renderer.setClearColor(VIDEO.backgroundColor, 1);
  return renderer;
}

export function resizeRenderer(
  renderer: WebGLRenderer,
  { width, height }: Dimensions,
): void {
  renderer.setSize(width, height, false);
}
