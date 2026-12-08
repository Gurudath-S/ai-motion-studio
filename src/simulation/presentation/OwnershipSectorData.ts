import { hashToDegrees } from "../../algorithms/hashSpace.ts";
import type { OwnershipInterval } from "../../algorithms/types.ts";

export interface OwnershipSectorData extends OwnershipInterval {
  readonly startAngleDegrees: number;
  readonly endAngleDegrees: number;
  readonly clockwiseSweepDegrees: number;
}

export function createOwnershipSector(
  interval: OwnershipInterval,
): OwnershipSectorData {
  return Object.freeze({
    ...interval,
    startAngleDegrees: hashToDegrees(interval.startHashExclusive),
    endAngleDegrees: hashToDegrees(interval.endHashInclusive),
    clockwiseSweepDegrees: interval.fractionOfRing * 360,
  });
}
