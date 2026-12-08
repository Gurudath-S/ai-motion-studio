export const REVIEW_FRAMES = [
  0, 30, 90, 179, 180, 195, 240, 299, 300, 390, 450, 570, 659, 719, 720, 810,
  900, 989, 1050, 1140, 1259, 1260, 1350, 1425, 1499, 1559, 1619, 1620, 1740,
  1860, 1950, 2050, 2099, 2219, 2220, 2280, 2350, 2450, 2519, 2639, 2700, 2759,
  2760, 2840, 2899, 2940, 3000, 3059, 3119, 3179,
] as const;

export const SCENE_REVIEW_FRAMES = [
  195, 719, 1050, 1425, 2219, 2519, 3059,
] as const;

export function reviewFilename(frame: number) {
  return `frame-${String(frame).padStart(4, "0")}.png`;
}
