import { PHRASES } from "../../src/choreography/voiceoverCues.ts";
import type { ProductionSceneId } from "../../src/choreography/production.ts";
import {
  bloomCues,
  BLOOM_FILTER_ID,
  BLOOM_SCRIPT,
} from "../../src/videos/bloom-filter/story.ts";
import {
  OUTBOX_ID,
  outboxCues,
} from "../../src/videos/transactional-outbox/story.ts";
import type { Target } from "../../src/narration/sync.ts";
import { exportVideo, PROJECT_ID } from "../export/config.ts";

import { readOutboxNarration } from "./local.ts";

const outboxStarts: Record<string, string> = {
  "outbox-hook": "database transaction",
  "outbox-order": "You order",
  "outbox-dual-write": "That’s the dual",
  "outbox-commit": "Save the order",
  "outbox-relay": "Even if the order",
  "outbox-retry": "Kafka accepts",
  "outbox-consumer": "The kitchen remembers",
  "outbox-recap": "That’s the transactional",
};

// Source frames identify the authored visual change. Phrase starts identify what to listen for.
const outboxMoments: Record<string, [number, string, string][]> = {
  "outbox-order": [
    [459, "saves your order", "Order saved"],
    [564, "then leaves", "Cashier leaves"],
  ],
  "outbox-dual-write": [[1167, "A crash in between", "Service crash"]],
  "outbox-commit": [
    [1522, "pending kitchen ticket", "Add the ticket"],
    [1823, "Either both", "Commit both rows"],
  ],
  "outbox-relay": [
    [2227, "a separate process", "Introduce the relay"],
    [2592, "to Kafka", "Kafka accepts the event"],
  ],
  "outbox-retry": [
    [2880, "crashes before", "Crash before marking sent"],
    [3117, "On retry", "Publish again"],
  ],
  "outbox-consumer": [[3459, "Same ID", "Skip the duplicate"]],
  "outbox-recap": [
    [3677, "Save atomically", "Save atomically"],
    [3726, "Retry delivery", "Retry delivery"],
    [3772, "Process idempotently", "Process idempotently"],
  ],
};

const bloomMoments: Record<string, [number, string, string][]> = {
  alex: [[1680, "The full list", "Check the full list"]],
  bits: [
    [2180, "Set those bits", "Set the bits"],
    [2370, "Check the same", "Check the positions"],
  ],
  storage: [
    [2900, "All ones", "Possible match"],
    [3240, "As more bits", "False positives"],
  ],
};

export function targetsFor(episode: string): Target[] {
  const { timeline } = exportVideo(episode);
  if (episode === PROJECT_ID) {
    return timeline.scenes.flatMap((scene) =>
      PHRASES[scene.id as ProductionSceneId].map(([source, , phrase]) => ({
        scene: scene.id,
        source,
        phrase,
        label: phrase,
      })),
    );
  }
  const outbox = episode === OUTBOX_ID;
  if (!outbox && episode !== BLOOM_FILTER_ID)
    throw new Error("Unknown narration episode.");
  const script = outbox ? readOutboxNarration() : BLOOM_SCRIPT;
  const moments = outbox ? outboxMoments : bloomMoments;
  return timeline.scenes.flatMap((scene, index) => {
    let phrase: string = script?.[index] ?? outboxStarts[scene.id]!;
    const rows: Target[] = [
      {
        scene: scene.id,
        source: scene.startFrame,
        phrase,
        anchorOnly: !script,
        label: outbox
          ? scene.id === "outbox-consumer"
            ? "Remember the ticket ID"
            : outboxCues[index]!.label
          : bloomCues.find((cue) => cue.startFrame === scene.startFrame)!.label,
      },
    ];
    for (const [source, start, label] of moments[scene.id] ?? []) {
      const offset = phrase.indexOf(start);
      if (
        (script && offset < 1) ||
        source >= scene.endFrame ||
        source <= rows.at(-1)!.source
      )
        throw new Error("Invalid narration landmark for " + scene.id);
      if (script) {
        rows.at(-1)!.phrase = phrase.slice(0, offset).trim();
        phrase = phrase.slice(offset);
      } else {
        phrase = start;
      }
      rows.push({
        scene: scene.id,
        source,
        phrase,
        label,
        anchorOnly: !script,
      });
    }
    return rows;
  });
}
