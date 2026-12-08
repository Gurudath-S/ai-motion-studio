import type { ProductionSceneId } from "./production.ts";

export const NARRATION = {
  hook: "How do distributed caches survive a server failure without remapping every single key?",
  "modulo-routing":
    "One simple approach hashes each key, divides by the number of servers, and uses the remainder to select a server.",
  "cache-misses":
    "But when a server fails, the divisor changes. Many keys move, even from healthy servers, causing cache misses and extra database traffic.",
  "ring-morph":
    "Consistent hashing maps the entire hash space onto a circle, where the end wraps back to zero.",
  "clockwise-lookup":
    "Hash both keys and servers onto this ring. For each key, walk clockwise until you reach the first server. That server owns the key.",
  failover:
    "Now, when Server B fails, only its keys get reassigned to Server C. Their hash positions never change, and everyone else keeps their original server.",
  "virtual-nodes":
    "Virtual nodes improve balance by spreading servers around the ring. New servers take over only part of the keyspace.",
} satisfies Record<ProductionSceneId, string>;

/** Approximate phrase windows for a first narration read, in absolute frames. */
export const PHRASES = {
  hook: [
    [0, 161, "How do distributed caches survive"],
    [161, 210, "a server failure"],
    [210, 291, "without remapping every single key?"],
  ],
  "modulo-routing": [
    [300, 420, "One simple approach hashes each key"],
    [420, 492, "divides by the number of servers"],
    [492, 645, "and uses the remainder to select a server"],
  ],
  "cache-misses": [
    [720, 780, "But when a server fails"],
    [780, 840, "the divisor changes"],
    [840, 990, "Many keys move, even from healthy servers"],
    [990, 1140, "causing cache misses and extra database traffic"],
  ],
  "ring-morph": [
    [1260, 1350, "Consistent hashing maps"],
    [1350, 1500, "the entire hash space onto a circle"],
    [1500, 1614, "where the end wraps back to zero"],
  ],
  "clockwise-lookup": [
    [1620, 1860, "Hash both keys and servers onto this ring"],
    [
      1860,
      2050,
      "For each key, walk clockwise until you reach the first server",
    ],
    [2050, 2142, "That server owns the key"],
  ],
  failover: [
    [2220, 2310, "Now, when Server B fails"],
    [2310, 2520, "only its keys get reassigned to Server C"],
    [2520, 2640, "Their hash positions never change"],
    [2640, 2740, "and everyone else keeps their original server"],
  ],
  "virtual-nodes": [
    [
      2760,
      2910,
      "Virtual nodes improve balance by spreading servers around the ring",
    ],
    [2940, 3008, "New servers take over"],
    [3008, 3065, "only part of the keyspace"],
  ],
} as const satisfies Record<
  ProductionSceneId,
  readonly (readonly [number, number, string])[]
>;
