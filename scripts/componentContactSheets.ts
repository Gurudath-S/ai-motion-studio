import { readFile, readdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";

const output = new URL("../output/component-review/", import.meta.url);
const files = (await readdir(output))
  .filter((name) => /^\d\d-.+\.png$/.test(name))
  .sort();
const groups = [
  {
    id: "infrastructure",
    title: "Infrastructure and failure feedback",
    frames: [1, 2, 3, 4, 5, 6, 7, 8, 34, 35],
  },
  {
    id: "hashing",
    title: "Hash-space geometry",
    frames: [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 40],
  },
  {
    id: "requests",
    title: "Connections and requests",
    frames: [20, 29, 30, 36, 37, 38, 39],
  },
  {
    id: "typography",
    title: "Typography and data displays",
    frames: [21, 22, 31, 32],
  },
  {
    id: "integrated",
    title: "Simulation-driven compositions",
    frames: [23, 24, 25, 26, 27, 28, 19, 33],
  },
];

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const group of groups) {
    const items = await Promise.all(
      group.frames.map(async (frame) => {
        const prefix = String(frame).padStart(2, "0");
        const file = files.find((name) => name.startsWith(prefix + "-"));
        if (!file)
          throw new Error(
            `Missing review frame ${prefix}; run the showcase capture first`,
          );
        const label = file.slice(3, -4).replaceAll("-", " ");
        return {
          label: label[0]!.toUpperCase() + label.slice(1),
          data: `data:image/png;base64,${(await readFile(new URL(file, output))).toString("base64")}`,
        };
      }),
    );
    const png = await page.evaluate(
      async ({ title, items }) => {
        const width = 200,
          height = 356,
          gap = 14,
          titleHeight = 52,
          labelHeight = 28;
        const columns = Math.min(items.length, 5);
        const rows = Math.ceil(items.length / columns);
        const canvas = document.createElement("canvas");
        canvas.width = columns * width + (columns + 1) * gap;
        canvas.height = titleHeight + rows * (height + labelHeight + gap);
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Cannot compose the review images");
        ctx.fillStyle = "#161C25";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.fillStyle = "#F8FAFC";
        ctx.font = "600 20px system-ui";
        ctx.fillText(title, gap, 32);
        ctx.imageSmoothingQuality = "high";
        ctx.font = "12px system-ui";
        for (const [i, item] of items.entries()) {
          const image = new Image();
          image.src = item.data;
          await image.decode();
          const x = gap + (i % columns) * (width + gap);
          const y =
            titleHeight +
            Math.floor(i / columns) * (height + labelHeight + gap);
          const scale = Math.min(width / image.width, height / image.height);
          const w = image.width * scale,
            h = image.height * scale;
          ctx.fillStyle = "#111720";
          ctx.fillRect(x, y, width, height);
          ctx.drawImage(image, x + (width - w) / 2, y + (height - h) / 2, w, h);
          ctx.fillStyle = "#D7E3F3";
          ctx.fillText(item.label, x, y + height + 19, width);
        }
        return canvas.toDataURL("image/png").split(",")[1]!;
      },
      { title: group.title, items },
    );
    const name = `contact-${group.id}.png`;
    await writeFile(new URL(name, output), Buffer.from(png, "base64"));
    console.log(`Wrote output/component-review/${name}`);
  }
} finally {
  await browser.close();
}
