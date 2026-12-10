import { readFileSync } from "node:fs";
import { outboxCues } from "../../src/videos/transactional-outbox/story.ts";

// Read the private narration only on the server. The preview bundle contains visual cues.
export function readOutboxNarration(): string[] | undefined {
  const file = "transactional-outbox-narration.md";
  let markdown: string;
  try {
    markdown = readFileSync(file, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  const lines = Array.from(
    markdown.matchAll(/^```text[ \t]*\r?\n([\s\S]*?)^```[ \t]*\r?$/gm),
    (match) => match[1]!.trim().replace(/^\[[^\]\r\n]+\]\s*/, ""),
  );
  if (lines.length !== outboxCues.length || lines.some((line) => !line))
    throw new Error(file + " must contain one fenced text block per scene.");
  return lines;
}

export function requireOutboxNarration() {
  const lines = readOutboxNarration();
  if (!lines)
    throw new Error(
      "Full phrase verification needs the local transactional-outbox-narration.md file. The studio sync panel also supports short timing cues.",
    );
  return lines;
}
