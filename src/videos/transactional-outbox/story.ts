import { Timeline } from "../../engine/Timeline.ts";

export const OUTBOX_ID = "transactional-outbox";

const beats = [
  { id: "outbox-hook", start: 0, cue: "Order saved, kitchen waiting" },
  { id: "outbox-order", start: 5, cue: "The missing burger" },
  { id: "outbox-dual-write", start: 14, cue: "The dual-write problem" },
  { id: "outbox-commit", start: 23, cue: "One database transaction" },
  { id: "outbox-relay", start: 34, cue: "The relay publishes the event" },
  { id: "outbox-retry", start: 46, cue: "Retry the same event" },
  { id: "outbox-consumer", start: 55, cue: "Skip the duplicate" },
  { id: "outbox-recap", start: 60, cue: "Transactional outbox recap" },
] as const;

const fps = 60;
const seconds = 64;

export const outboxCues = beats.map(({ id, start, cue }, index) => ({
  id,
  sceneId: id,
  frame: start * fps,
  startFrame: start * fps,
  endFrame: (beats[index + 1]?.start ?? seconds) * fps,
  startSeconds: start,
  label: cue,
}));

export const outboxTimeline = new Timeline(fps, seconds, outboxCues);

export function outboxActiveCues(frame: number) {
  return outboxCues
    .filter(
      ({ startFrame, endFrame }) => frame >= startFrame && frame < endFrame,
    )
    .map((cue) => ({
      ...cue,
      progress: (frame - cue.startFrame) / (cue.endFrame - cue.startFrame - 1),
    }));
}

export const OUTBOX_REVIEW_FRAMES = [
  0, 195, 299, 300, 670, 839, 840, 1210, 1379, 1380, 1880, 2039, 2040, 2600,
  2759, 2760, 2930, 3210, 3299, 3300, 3520, 3599, 3600, 3750, 3839,
] as const;

export const OUTBOX_COVERS = {
  "01-kitchen": 195,
  "02-dual-write": 1210,
  "03-commit": 1880,
  "04-relay": 2600,
  "05-duplicate": 3520,
  "06-recap": 3839,
} as const;
