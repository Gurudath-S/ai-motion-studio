export const RENDER_PRESETS = Object.freeze({
  draft: Object.freeze({
    width: 360,
    height: 640,
    bloomScale: 0.5,
    samples: 2,
  }),
  preview: Object.freeze({
    width: 540,
    height: 960,
    bloomScale: 0.5,
    samples: 2,
  }),
  production: Object.freeze({
    width: 1080,
    height: 1920,
    bloomScale: 1,
    samples: 4,
  }),
  landscape: Object.freeze({
    width: 1920,
    height: 1080,
    bloomScale: 1,
    samples: 4,
  }),
});
export type RenderPreset = keyof typeof RENDER_PRESETS;
export const DEFAULT_PREVIEW_PRESET: RenderPreset = "preview";

export function isRenderPreset(value: string): value is RenderPreset {
  return Object.hasOwn(RENDER_PRESETS, value);
}
