import { RENDER_PRESETS } from "../config/renderPresets";

export interface Dimensions {
  readonly width: number;
  readonly height: number;
}
export interface Margins {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}
export interface PixelRect extends Dimensions {
  readonly x: number;
  readonly y: number;
}

export const PORTRAIT_MARGINS: Margins = Object.freeze({
  left: 100,
  right: 230,
  top: 240,
  bottom: 420,
});
export const LANDSCAPE_MARGINS: Margins = Object.freeze({
  left: 120,
  right: 120,
  top: 96,
  bottom: 120,
});

export function createSafeArea(
  output: Dimensions,
  margins?: Margins,
  reference?: Dimensions,
): PixelRect {
  const portrait = output.height >= output.width;
  const base =
    reference ?? RENDER_PRESETS[portrait ? "production" : "landscape"];
  const { left, right, top, bottom } =
    margins ?? (portrait ? PORTRAIT_MARGINS : LANDSCAPE_MARGINS);
  if (
    ![output.width, output.height, base.width, base.height].every(
      (v) => Number.isFinite(v) && v > 0,
    ) ||
    ![left, right, top, bottom].every((v) => Number.isFinite(v) && v >= 0) ||
    left + right >= base.width ||
    top + bottom >= base.height
  ) {
    throw new RangeError("Invalid dimensions or safe-area margins");
  }
  const sx = output.width / base.width;
  const sy = output.height / base.height;
  return {
    x: left * sx,
    y: top * sy,
    width: (base.width - left - right) * sx,
    height: (base.height - top - bottom) * sy,
  };
}
