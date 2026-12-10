export interface Word {
  word: string;
  start: number;
  end: number;
  probability?: number;
}

export interface Target {
  anchorOnly?: boolean;
  source: number;
  scene: string;
  label: string;
  phrase: string;
}

export interface SyncCue extends Target {
  at: number;
  status: "matched" | "review" | "estimated" | "manual";
  coverage: number;
  extraSpeech?: boolean;
}

export interface SyncPlan {
  audioHash?: string;
  episode: string;
  fps: number;
  sourceFrames: number;
  frames: number;
  method: "local speech" | "supplied timestamps";
  words: Word[];
  cues: SyncCue[];
}

export function validateWords(input: unknown, duration: number): Word[] {
  if (!Array.isArray(input) || !input.length || input.length > 4000)
    throw new Error("Expected 1 to 4,000 timed words.");
  let previous = 0;
  return input.map((value: Word) => {
    if (
      !value ||
      typeof value.word !== "string" ||
      !value.word.trim() ||
      !Number.isFinite(value.start) ||
      !Number.isFinite(value.end) ||
      value.start < previous ||
      value.end < value.start ||
      value.end > duration + 0.25 ||
      (value.probability !== undefined &&
        (!Number.isFinite(value.probability) ||
          value.probability < 0 ||
          value.probability > 1))
    )
      throw new Error(
        "Word timestamps must be ordered and fit this recording.",
      );
    previous = value.start;
    return {
      word: value.word.trim(),
      start: value.start,
      end: value.end,
      probability: value.probability,
    };
  });
}

const tokens = (text: string) =>
  text
    .toLowerCase()
    .replace(/['’]/g, "")
    .match(/[\p{L}\p{N}]+/gu) ?? [];

// Align the complete script in order so a repeated phrase stays with its own scene.
// Gaps tolerate paraphrases and recognition errors without moving every later cue.
function matchedIndices(expected: string[], heard: string[]) {
  if (expected.length > 2000 || heard.length > 5000)
    throw new Error("This transcript is too long for a short episode.");
  const width = heard.length + 1;
  const scores = new Uint16Array((expected.length + 1) * width);
  for (let i = 1; i <= expected.length; i++) {
    for (let j = 1; j <= heard.length; j++) {
      const p = i * width + j;
      scores[p] =
        expected[i - 1] === heard[j - 1]
          ? scores[p - width - 1]! + 1
          : Math.max(scores[p - width]!, scores[p - 1]!);
    }
  }
  const matches = new Map<number, number>();
  let i = expected.length,
    j = heard.length;
  while (i && j) {
    const p = i * width + j;
    if (expected[i - 1] === heard[j - 1]) {
      matches.set(--i, --j);
    } else if (scores[p - width]! > scores[p - 1]!) i--;
    else j--;
  }
  return matches;
}

export function align(
  episode: string,
  fps: number,
  sourceFrames: number,
  duration: number,
  targets: Target[],
  input: unknown,
  method: SyncPlan["method"],
): SyncPlan {
  const words = validateWords(input, duration);
  const frames = Math.ceil(duration * fps - 1e-7);
  if (
    !Number.isSafeInteger(frames) ||
    frames < targets.length ||
    targets[0]?.source !== 0
  )
    throw new Error("The recording is too short for the episode.");
  const heard = words.flatMap((word) =>
    tokens(word.word).map((token) => ({ token, word })),
  );
  const script = targets.map((target) => tokens(target.phrase));
  const matches = matchedIndices(
    script.flat(),
    heard.map((item) => item.token),
  );
  if (matches.size < Math.max(2, script.flat().length * 0.18))
    throw new Error(
      "Too little speech matches this episode. Check the recording and selected video.",
    );
  let offset = 0;
  let previous = 0;
  const cues = targets.map((target, index): SyncCue => {
    const expected = script[index]!;
    const pairs = expected.flatMap((_, position) => {
      const actual = matches.get(offset + position);
      return actual === undefined
        ? []
        : [{ position, word: heard[actual]!.word }];
    });
    offset += expected.length;
    const coverage = pairs.length / expected.length;
    const first = pairs[0];
    const reliable =
      first &&
      first.position <= 1 &&
      coverage >= 0.45 &&
      (pairs.length >= 2 || expected.length === 1);
    const proposed = Math.round((first?.word.start ?? 0) * fps);
    const usable =
      reliable &&
      proposed - previous >= 1 &&
      proposed <= frames - (targets.length - index);
    const uncertain =
      !first ||
      first.position > 0 ||
      coverage < 0.65 ||
      (first.word.probability ?? 1) < 0.45;
    const at = index === 0 ? 0 : usable ? proposed : -1;
    if (at >= 0) previous = at;
    const status = at < 0 ? "estimated" : uncertain ? "review" : "matched";
    return { ...target, at, status, coverage };
  });
  // Reserve room for every unresolved cue and interpolate within its nearest anchors.
  const end = { source: sourceFrames, at: frames };
  let left = 0;
  for (let right = 1; right <= cues.length; right++) {
    const next = cues[right] ?? end;
    if (next.at < 0) continue;
    const start = cues[left]!;
    if (next.at - start.at < right - left) {
      const rejected = cues[right]!;
      rejected.at = -1;
      rejected.status = "estimated";
      continue;
    }
    for (let k = left + 1; k < right; k++) {
      const cue = cues[k]!;
      const fraction =
        (cue.source - start.source) / (next.source - start.source);
      cue.at = Math.min(
        next.at - (right - k),
        Math.max(
          cues[k - 1]!.at + 1,
          Math.round(start.at + fraction * (next.at - start.at)),
        ),
      );
    }
    left = right;
  }
  const plan = { episode, fps, sourceFrames, frames, method, words, cues };
  checkPlan(plan);
  // A long unscripted aside can leave both surrounding anchors looking reliable.
  for (const [index, cue] of cues.entries()) {
    const expected = script[index]!.length;
    const spoken = tokens(excerpt(plan, index)).length;
    if (
      !cue.anchorOnly &&
      cue.status === "matched" &&
      spoken - expected >= Math.max(6, expected * 0.55)
    ) {
      cue.status = "review";
      cue.extraSpeech = true;
    }
  }
  return plan;
}

export function checkPlan(plan: SyncPlan) {
  const { cues, sourceFrames, frames } = plan;
  if (
    cues[0]?.at !== 0 ||
    cues[0]?.source !== 0 ||
    cues.some(
      (cue, i) =>
        !Number.isSafeInteger(cue.at) ||
        !Number.isSafeInteger(cue.source) ||
        cue.at >= frames ||
        cue.source >= sourceFrames ||
        (i > 0 &&
          (cue.at <= cues[i - 1]!.at || cue.source <= cues[i - 1]!.source)),
    )
  )
    throw new Error(
      "Cue times must increase by at least one frame and fit the recording.",
    );
}

export function sourceAt(plan: SyncPlan, seconds: number) {
  const frame = Math.max(
    0,
    Math.min(plan.frames - 1, Math.floor(seconds * plan.fps + 1e-7)),
  );
  let index = 0;
  while (index + 1 < plan.cues.length && plan.cues[index + 1]!.at <= frame)
    index++;
  const a = plan.cues[index]!;
  const b = plan.cues[index + 1] ?? {
    at: plan.frames,
    source: plan.sourceFrames,
  };
  return (
    a.source +
    Math.floor(((frame - a.at) * (b.source - a.source)) / (b.at - a.at))
  );
}

export function excerpt(plan: SyncPlan, index: number) {
  const start = plan.cues[index]!.at;
  const end = plan.cues[index + 1]?.at ?? plan.frames;
  return plan.words
    .filter((word) => {
      const frame = Math.round(word.start * plan.fps);
      return frame >= start && frame < end;
    })
    .map((word) => word.word)
    .join(" ");
}

export function notes(plan: SyncPlan) {
  checkPlan(plan);
  return [
    "# " + plan.episode + " · narration notes",
    "",
    "Timing follows " + plan.method + ". Times are in seconds.",
    "",
    ...plan.cues.flatMap((cue, i) => [
      "## " + (cue.at / plan.fps).toFixed(3) + " · " + cue.label,
      "",
      "Source frame " +
        cue.source +
        " · Output frame " +
        cue.at +
        " · " +
        cue.status +
        (cue.extraSpeech ? " · extra speech" : ""),
      "",
      (cue.anchorOnly ? "**Timing cue** " : "**Script** ") + cue.phrase,
      "",
      "**Transcript** " + (excerpt(plan, i) || "No words in this interval."),
      "",
    ]),
  ].join("\n");
}
