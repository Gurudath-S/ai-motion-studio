import { easing } from "../../animation/easing";
import type { SceneState } from "../../scenes/Scene";
import type { OutboxArt } from "./art";
import { reveal, tone } from "./art";
import type { outboxCues } from "./story";

type Beat = (art: OutboxArt, time: number) => SceneState;
const pulse = (time: number, at: number) =>
  reveal(time, at, 0.18) * (1 - reveal(time, at + 0.2, 0.85));

const hook: Beat = (art, t) => {
  const failed = t >= 2.13;
  art.heading(
    "Order saved.",
    "Kitchen waiting.",
    reveal(t + 0.18, 0),
    reveal(t, 1.9),
  );
  art.fade(reveal(t + 0.14, 0), () =>
    art.card(373, "register", "Register", tone.green, "Saved", pulse(t, 0.45)),
  );
  art.fade(reveal(t, 0.63), () => art.kitchen(534));
  art.fade(reveal(t, 0.95), () => {
    const color = failed ? tone.red : tone.cyan;
    art.line(270, 452, 270, 482, color + "ad", true);
    art.line(270, 504, 270, 533, color + "ad", true);
    if (failed) art.icon("cross", 270, 493, 25, tone.red);
  });
  if (t >= 1.22 && !failed)
    art.ticketPacket(
      270,
      451 + 41 * easing.cubicInOut((t - 1.22) / 0.91),
      tone.cyan,
    );
  return { orderSaved: true, eventPublished: false };
};

const order: Beat = (art, t) => {
  const saved = t >= 2.65;
  art.heading("Where’s the", "burger?", reveal(t + 0.14, 0));
  art.card(
    373,
    "register",
    "Order #42",
    saved ? tone.green : tone.cyan,
    saved ? "Saved" : undefined,
    pulse(t, 2.65),
  );
  art.kitchen(534, true);
  if (t >= 0.36 && !saved) {
    const move = easing.cubicInOut((t - 0.36) / 2.29);
    art.fade(reveal(t, 0.36) * (1 - reveal(t, 2.48, 0.17)), () =>
      art.ticketPacket(270, 296 + 95 * move, tone.cyan),
    );
  }
  const exiting = reveal(t, 4.4, 1.2);
  art.fade(
    exiting,
    () => {
      const x = 267 + 103 * exiting;
      art.line(108, 492, x - 23, 492, tone.red + "83", true);
      art.icon("leave", x, 492, 26, tone.red);
    },
    0,
  );
  return { orderSaved: saved, kitchenCount: 0 };
};

const dualWrite: Beat = (art, t) => {
  const crashed = t >= 5.45;
  art.heading("The dual-write", "problem", reveal(t + 0.13, 0));
  art.fade(reveal(t + 0.22, 0), () =>
    art.card(
      365,
      "database",
      "Save order",
      tone.green,
      "Saved",
      pulse(t, 2.08),
    ),
  );
  art.fade(reveal(t, 1.52), () =>
    art.card(
      535,
      "kafka",
      "Publish event",
      crashed ? tone.red : tone.muted,
      crashed ? "Unsent" : undefined,
    ),
  );
  if (crashed) art.fade(reveal(t, 5.45, 0.22), () => art.crash(490, true), 0);
  else
    art.fade(
      reveal(t, 1.52),
      () => art.arrow(270, 445, 532, tone.muted, true),
      0,
    );
  return { orderSaved: true, eventPublished: false, crashed };
};

const commit: Beat = (art, t) => {
  const committed = t >= 7.38;
  art.heading("Save both in", "one transaction", reveal(t + 0.14, 0));
  art.fade(reveal(t, 0.38), () => {
    const color = committed ? tone.green : tone.cyan;
    art.rect(66, 328, 408, 317, 17, "#0e2432", color + "a4");
    art.icon("database", 111, 365, 28, color);
    art.text("Orders database", 140, 366, 27);
  });
  art.fade(reveal(t, 1.02), () =>
    art.card(
      405,
      "order",
      "Order #42",
      committed ? tone.green : tone.cyan,
      undefined,
      pulse(t, 7.38),
    ),
  );
  art.fade(reveal(t, 2.36), () =>
    art.card(
      501,
      "ticket",
      "OrderCreated",
      committed ? tone.green : tone.amber,
      "E-42",
      pulse(t, 7.38),
    ),
  );
  art.fade(reveal(t, 7.38), () => {
    art.icon("check", 176, 611, 23, tone.green);
    art.text("Committed", 199, 612, 25, tone.green);
  });
  art.fade(reveal(t, 4.4), () => {
    art.icon("kafka", 228, 691, 25, tone.muted);
    art.text("Kafka", 249, 692, 23, tone.neutral);
  });
  return { orderId: 42, eventId: "E-42", committed, eventPublished: false };
};

const relay: Beat = (art, t) => {
  const accepted = t >= 9.2;
  art.heading("The relay", "publishes it", reveal(t + 0.12, 0));
  art.fade(reveal(t + 0.1, 0), () =>
    art.card(
      309,
      "order",
      "Order service",
      t >= 1.2 ? tone.red : tone.neutral,
      t >= 1.2 ? "Offline" : undefined,
    ),
  );
  art.fade(reveal(t, 0.64), () =>
    art.card(406, "database", "Outbox", tone.amber, "E-42", pulse(t, 5.55)),
  );
  art.fade(reveal(t, 3.12), () => {
    art.arrow(270, 487, 513, tone.cyan);
    art.card(516, "relay", "Event relay", tone.cyan, undefined, pulse(t, 6.55));
  });
  art.fade(reveal(t, 6.36), () => {
    art.arrow(270, 597, 627, accepted ? tone.green : tone.cyan);
    art.card(
      630,
      "kafka",
      "Kafka",
      accepted ? tone.green : tone.cyan,
      accepted ? "Accepted" : undefined,
      pulse(t, 9.2),
    );
  });
  if (t >= 5.55 && t < 9.2) {
    const travel =
      t < 6.55
        ? 485 + 31 * easing.cubicInOut((t - 5.55) / 1)
        : 516 + 115 * easing.cubicInOut((t - 6.55) / 2.65);
    art.fade(
      reveal(t, 5.55, 0.14),
      () => art.ticketPacket(270, travel, tone.cyan),
      0,
    );
  }
  return {
    eventId: "E-42",
    serviceOffline: t >= 1.2,
    eventPublished: accepted,
  };
};

const retry: Beat = (art, t) => {
  const crashed = t >= 2.0;
  const retried = t >= 5.95;
  art.heading(
    "One event.",
    "Two deliveries.",
    reveal(t + 0.14, 0),
    reveal(t, 5.95),
  );
  art.fade(reveal(t + 0.2, 0), () =>
    art.card(344, "database", "Outbox", tone.amber, "Pending"),
  );
  art.fade(reveal(t, 2.0), () => art.crash(463, true), 0);
  art.panel(84, 500, 372, 175);
  art.icon("kafka", 126, 534, 27, tone.cyan);
  art.text("Kafka", 163, 535, 28);
  art.fade(reveal(t + 0.1, 0), () =>
    art.ticket(104, 552, tone.cyan, "E-42", "First publish"),
  );
  art.fade(reveal(t, 5.95), () =>
    art.ticket(280, 552, tone.amber, "E-42", "Retry"),
  );
  return {
    eventId: "E-42",
    sentMarker: false,
    relayCrashed: crashed,
    deliveries: retried ? 2 : 1,
  };
};

const consumer: Beat = (art, t) => {
  const first = t >= 1.1;
  const skip = t >= 2.65;
  art.heading("Same ID.", "One burger.", reveal(t + 0.16, 0), reveal(t, 2.65));
  art.fade(reveal(t + 0.12, 0), () => art.ticket(104, 368, tone.cyan, "E-42"));
  art.fade(reveal(t, 1.8), () => art.ticket(280, 368, tone.amber, "E-42"));
  art.fade(reveal(t, 1.1), () => {
    art.icon("check", 139, 515, 23, tone.green);
    art.text("Process", 157, 515, 24, tone.green);
    art.rect(84, 566, 372, 100, 13, "#12332d", "#267b57");
    art.icon("burger", 163, 616, 48, tone.green);
    art.text("1 burger", 207, 616, 34);
  });
  art.fade(reveal(t, 2.65), () => {
    art.icon("cross", 327, 515, 23, tone.amber);
    art.text("Skip", 346, 515, 24, tone.amber);
  });
  return { eventId: "E-42", duplicateSkipped: skip, burgers: first ? 1 : 0 };
};

const recap: Beat = (art, t) => {
  art.heading("Transactional", "outbox", reveal(t + 0.33, 0));
  art.fade(reveal(t, 1.29), () =>
    art.card(
      356,
      "lock",
      "Save atomically",
      tone.cyan,
      undefined,
      pulse(t, 1.29),
    ),
  );
  art.fade(reveal(t, 2.1), () =>
    art.card(
      455,
      "retry",
      "Retry delivery",
      tone.amber,
      undefined,
      pulse(t, 2.1),
    ),
  );
  art.fade(reveal(t, 2.86), () =>
    art.card(
      554,
      "check",
      "Process idempotently",
      tone.green,
      undefined,
      pulse(t, 2.86),
    ),
  );
  return { pattern: "Transactional outbox" };
};

export const outboxBeats: Record<(typeof outboxCues)[number]["id"], Beat> = {
  "outbox-hook": hook,
  "outbox-order": order,
  "outbox-dual-write": dualWrite,
  "outbox-commit": commit,
  "outbox-relay": relay,
  "outbox-retry": retry,
  "outbox-consumer": consumer,
  "outbox-recap": recap,
};
