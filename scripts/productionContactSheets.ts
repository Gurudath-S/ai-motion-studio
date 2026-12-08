import { mkdir, readFile, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { productionTimeline } from "../src/choreography/production.ts";
import {
  REVIEW_FRAMES,
  SCENE_REVIEW_FRAMES,
  reviewFilename,
} from "../src/choreography/reviewFrames.ts";

const directory = new URL("../output/production-review/", import.meta.url);
const sheets = new URL("contact-sheets/", directory);
await mkdir(sheets, { recursive: true });
const humanize = (id: string) =>
  id
    .split("-")
    .map((word) => word[0]!.toUpperCase() + word.slice(1))
    .join(" ");
const groups = [
  {
    id: "master",
    title: "Consistent Hashing · Production review",
    frames: SCENE_REVIEW_FRAMES,
  },
  ...productionTimeline.scenes.map(({ id, startFrame, endFrame }) => ({
    id,
    title: humanize(id),
    frames: REVIEW_FRAMES.filter(
      (frame) => frame >= startFrame && frame < endFrame,
    ),
  })),
];
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const { id, title, frames } of groups) {
    const items = await Promise.all(
      frames.map(async (frame) => ({
        label:
          `${String(frame).padStart(4, "0")} · ${(frame / productionTimeline.fps).toFixed(2)} s` +
          (id === "master"
            ? " · " + humanize(productionTimeline.sceneAt(frame).id)
            : ""),
        data: (
          await readFile(
            new URL(`keyframes/${reviewFilename(frame)}`, directory),
          )
        ).toString("base64"),
      })),
    );
    const image = await page.evaluate(
      async ({ title, items }) => {
        const columns = Math.min(items.length, 4);
        const width = 240;
        const height = Math.round((width * 1920) / 1080);
        const gap = 12;
        const header = 54;
        const footer = 26;
        const canvas = document.createElement("canvas");
        canvas.width = gap + columns * (width + gap);
        canvas.height =
          header + Math.ceil(items.length / columns) * (height + footer + gap);
        const context = canvas.getContext("2d")!;
        context.fillStyle = "#161c25";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = "#e8eef5";
        context.font = "600 22px system-ui";
        context.fillText(title, gap, 34);
        context.imageSmoothingQuality = "high";
        context.font = "13px system-ui";
        for (const [index, item] of items.entries()) {
          const source = new Image();
          source.src = "data:image/png;base64," + item.data;
          await source.decode();
          const x = gap + (index % columns) * (width + gap);
          const y =
            header + Math.floor(index / columns) * (height + footer + gap);
          context.drawImage(source, x, y, width, height);
          context.fillText(item.label, x, y + height + 18, width);
        }
        return canvas.toDataURL("image/png").split(",")[1]!;
      },
      { title, items },
    );
    await writeFile(
      new URL(`contact-${id}.png`, sheets),
      Buffer.from(image, "base64"),
    );
  }
} finally {
  await browser.close();
}
