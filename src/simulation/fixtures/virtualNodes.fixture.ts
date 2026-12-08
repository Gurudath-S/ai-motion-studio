import type { PhysicalServer } from "../../algorithms/types.ts";
import { tokenAtDegrees } from "./consistentHashing.fixture.ts";
import { SERVER_A, SERVER_B, SERVER_C } from "./modulo.fixture.ts";

export const SERVER_D: PhysicalServer = Object.freeze({
  id: "D",
  label: "Server D",
});

export const INITIAL_VIRTUAL_TOKENS = Object.freeze([
  tokenAtDegrees("A1", SERVER_A.id, 5, true),
  tokenAtDegrees("B1", SERVER_B.id, 45, true),
  tokenAtDegrees("C1", SERVER_C.id, 85, true),
  tokenAtDegrees("A2", SERVER_A.id, 125, true),
  tokenAtDegrees("B2", SERVER_B.id, 165, true),
  tokenAtDegrees("C2", SERVER_C.id, 205, true),
  tokenAtDegrees("A3", SERVER_A.id, 245, true),
  tokenAtDegrees("B3", SERVER_B.id, 285, true),
  tokenAtDegrees("C3", SERVER_C.id, 325, true),
]);

export const JOINING_VIRTUAL_TOKENS = Object.freeze([
  tokenAtDegrees("D1", SERVER_D.id, 40, true),
  tokenAtDegrees("D2", SERVER_D.id, 150, true),
  tokenAtDegrees("D3", SERVER_D.id, 300, true),
]);
