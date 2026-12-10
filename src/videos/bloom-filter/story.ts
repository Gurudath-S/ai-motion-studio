import { Timeline } from "../../engine/Timeline.ts";

export const BLOOM_FILTER_ID = "bloom-filter";
export const BLOOM_FPS = 60;
export const BLOOM_SECONDS = 58;
export const BLOOM_SCENES = [
  { id: "office", startFrame: 0, endFrame: 420 },
  { id: "checklist", startFrame: 420, endFrame: 840 },
  { id: "jordan", startFrame: 840, endFrame: 1260 },
  { id: "alex", startFrame: 1260, endFrame: 1920 },
  { id: "bits", startFrame: 1920, endFrame: 2640 },
  { id: "storage", startFrame: 2640, endFrame: 3480 },
] as const;
export const bloomTimeline = new Timeline(
  BLOOM_FPS,
  BLOOM_SECONDS,
  BLOOM_SCENES,
);
export const BLOOM_SCRIPT = [
  "The wedding guest list is in the office. Can the volunteer at the door save a trip?",
  "Alex Rivera and Sam Lee are invited. The volunteer makes a quick checklist using their first and last initials.",
  "Jordan Lee arrives. There’s no J in the first column. If Jordan were invited, that J would have been marked.",
  "Alex Lee arrives. Both initials are marked, but they came from different guests. The full list confirms there’s no Alex Lee. That’s a false positive.",
  "A Bloom filter does this with bits. Two hash functions turn the full key into two positions. Set those bits on insert. Check the same positions on lookup.",
  "A zero means definitely absent. Skip the disk read. All ones mean maybe present, so check disk. As more bits fill up, false positives become more likely.",
] as const;
const cues = [
  [0, 420, "The trip to the office"],
  [420, 840, "Make the checklist"],
  [840, 1260, "Jordan Lee is ruled out"],
  [1260, 1920, "Alex Lee passes the checklist"],
  [1680, 1920, "Reveal the false positive"],
  [1920, 2640, "From initials to bits"],
  [2180, 2370, "Insert Alex Rivera"],
  [2370, 2640, "Insert Sam Lee"],
  [2640, 2900, "Skip Jordan’s disk read"],
  [2900, 3240, "Check disk for Alex Lee"],
  [3240, 3480, "Definitely absent or maybe present"],
] as const;
export const bloomCues = cues.map(([startFrame, endFrame, label]) => ({
  frame: startFrame,
  startFrame,
  endFrame,
  label,
}));
export function bloomActiveCues(frame: number) {
  return bloomCues
    .filter(
      ({ startFrame, endFrame }) => frame >= startFrame && frame < endFrame,
    )
    .map((item) => ({
      ...item,
      id: String(item.startFrame),
      sceneId: bloomTimeline.sceneAt(frame)
        .id as (typeof BLOOM_SCENES)[number]["id"],
      startSeconds: item.startFrame / BLOOM_FPS,
      progress:
        (frame - item.startFrame) / (item.endFrame - item.startFrame - 1),
    }));
}
export const BLOOM_REVIEW_FRAMES = [
  0, 110, 260, 419, 420, 560, 700, 839, 840, 990, 1100, 1259, 1260, 1420, 1570,
  1680, 1800, 1919, 1920, 2080, 2190, 2290, 2430, 2560, 2639, 2640, 2750, 2899,
  2900, 3070, 3190, 3240, 3350, 3479,
];
