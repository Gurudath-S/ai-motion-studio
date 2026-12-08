export const SHOWCASES = {
  infrastructure: {
    label: "Infrastructure",
    variants: {
      overview: "Overview",
      "server-healthy": "Healthy server",
      "server-failed": "Failed server",
      "server-ghost": "Offline ghost",
      "server-joining": "Joining server",
      "database-normal": "Normal database",
      "database-warning": "Database warning",
      processor: "Routing processor",
      buckets: "Routing buckets",
    },
  },
  hashing: {
    label: "Hashing geometry",
    variants: {
      "number-line": "Number line",
      morph: "Line-to-ring morph",
      ring: "Complete ring",
      lookup: "Clockwise lookup",
      wrap: "Seam wraparound",
      failover: "205° failover arc",
      ownership: "Former ownership",
      "virtual-node": "Virtual node",
    },
  },
  connections: {
    label: "Connections",
    variants: { overview: "Connection styles", tether: "Error tether" },
  },
  particles: {
    label: "Request particles",
    variants: {
      stream: "300-particle stream",
      straight: "Straight path",
      bezier: "Bézier path",
      clockwise: "Clockwise path",
      redirect: "Redirect stream",
      failed: "Failed request",
    },
  },
  effects: {
    label: "Failure effects",
    variants: {
      shatter: "Server shatter",
      pulse: "Confirmation pulse",
      shake: "Database shake",
    },
  },
  typography: {
    label: "Typography",
    variants: {
      overview: "Type hierarchy",
      formula: "Segmented formula",
      flap: "Split-flap digit",
      counter: "Animated counter",
    },
  },
  modulo: {
    label: "Modulo routing",
    variants: {
      before: "Before B fails",
      after: "After B fails",
      transition: "Bucket reflow",
    },
  },
  consistent: {
    label: "Consistent hashing",
    variants: { before: "Before B fails", after: "After B fails" },
  },
  virtual: {
    label: "Virtual-node scaling",
    variants: {
      before: "Nine tokens",
      after: "Twelve tokens",
      associations: "Parent associations",
    },
  },
} as const;

export type ShowcaseId = keyof typeof SHOWCASES;

export function isShowcaseId(value: string): value is ShowcaseId {
  return Object.hasOwn(SHOWCASES, value);
}

export interface ShowcaseSelection {
  readonly variant: string;
  readonly reveal?: number;
}
export interface ShowcasePatch {
  readonly variant?: string;
  readonly reveal?: number | null;
  readonly progress?: number;
}

export function showcaseSelection(
  id: ShowcaseId,
  previous?: ShowcaseSelection,
  patch: ShowcasePatch = {},
): ShowcaseSelection {
  const options = SHOWCASES[id].variants;
  const variant =
    patch.variant ?? previous?.variant ?? Object.keys(options)[0]!;
  if (!Object.hasOwn(options, variant))
    throw new RangeError(`Unknown ${id} state: ${variant}`);
  const reveal =
    patch.reveal === null ? undefined : (patch.reveal ?? previous?.reveal);
  for (const value of [reveal, patch.progress]) {
    if (
      value !== undefined &&
      (!Number.isFinite(value) || value < 0 || value > 1)
    )
      throw new RangeError("Showcase progress must be between 0 and 1");
  }
  return { variant, reveal };
}
