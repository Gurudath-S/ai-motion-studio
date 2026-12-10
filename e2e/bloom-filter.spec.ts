import { expect, test } from "@playwright/test";
import type {} from "../src/types/browser";

test("finds both Bloom Filter outcomes after nonsequential seeks", async ({
  page,
}) => {
  await page.goto("/?video=bloom-filter");
  await page.waitForFunction(() => window.__MOTION_GRAPHICS__?.ready);
  const frames = await page.evaluate(async () => {
    const api = window.__MOTION_GRAPHICS__;
    const checks = [];
    for (const frame of [3190, 700, 2310, 2840, 3479, 3190]) {
      await api.renderFrame(frame);
      checks.push({
        info: api.getFrameInfo(),
        clipped: api.getDiagnostics()?.essentialContentClipped,
        health: api.inspectFrame(),
      });
    }
    return checks;
  });
  expect(frames[0]).toEqual(frames[5]);
  expect(frames[0]?.info).toMatchObject({
    totalFrames: 3480,
    state: { decision: "maybe-present", diskRead: true },
  });
  expect(frames[2]?.info?.state).toMatchObject({
    bits: [0, 1, 0, 0, 1, 0, 0, 0],
  });
  expect(frames[3]?.info?.state).toMatchObject({
    decision: "definitely-absent",
    diskRead: false,
  });
  for (const item of frames) {
    expect(item.clipped).toBe(false);
    expect(item.health.invalidNodes).toEqual([]);
  }
});
