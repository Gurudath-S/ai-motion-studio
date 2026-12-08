import { createInjectedKey } from "../../algorithms/hash.ts";
import type { PhysicalServer } from "../../algorithms/types.ts";

export const SERVER_A: PhysicalServer = Object.freeze({
  id: "A",
  label: "Server A",
});
export const SERVER_B: PhysicalServer = Object.freeze({
  id: "B",
  label: "Server B",
});
export const SERVER_C: PhysicalServer = Object.freeze({
  id: "C",
  label: "Server C",
});
export const INITIAL_SERVERS = Object.freeze([SERVER_A, SERVER_B, SERVER_C]);

export const MODULO_KEYS = Object.freeze(
  Array.from({ length: 12 }, (_, hash) =>
    createInjectedKey(`M${hash}`, String(hash), hash),
  ),
);
