import { PALETTE } from "./palette";

export const VISUAL = Object.freeze({
  graphite: "#252d3a",
  face: "#161e2b",
  metal: "#334155",
  groove: "#0B0E14",
  metalness: 0.31,
  roughness: 0.53,
  lineWidth: 4,
  outlineWidth: 3,
  ringSamples: 320,
  ringLabelPx: 32,
  technicalTracking: 0.085,
  cornerRadius: 0.1,
  boundsMargin: 0.05,
});

export const SIGNAL = Object.freeze({
  neutral: PALETTE.textSecondary,
  active: PALETTE.cyan,
  healthy: PALETTE.healthy,
  failure: PALETTE.failure,
  reroute: PALETTE.reroute,
  virtual: PALETTE.virtualNode,
  inactive: PALETTE.inactive,
});

export type Signal = keyof typeof SIGNAL;
