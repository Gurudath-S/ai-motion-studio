import { expect, test } from "@playwright/test";
import { grab } from "../scripts/export/browser.ts";
import { getPreset } from "../scripts/export/config.ts";

test("export capture returns opaque native PNGs with synchronized text after an arbitrary seek", async ({
  page,
}) => {
  await page.goto("/");
  await page.waitForFunction(
    () =>
      window.__MOTION_GRAPHICS__?.ready ||
      window.__MOTION_GRAPHICS__?.initializationError,
  );
  expect(
    await page.evaluate(() => window.__MOTION_GRAPHICS__.initializationError),
  ).toBeNull();
  await page.locator("#safe").check();
  await page.evaluate(async () => {
    const api = window.__MOTION_GRAPHICS__;
    await api.setExportMode(true);
    await api.setRenderPreset("production");
  });
  await expect(page.locator(".safe-overlay")).toBeHidden();
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeDisabled();
  const preset = getPreset("production");
  const start = await grab({ page }, 180, preset, "hook");
  const ending = await grab({ page }, 3179, preset, "virtual-nodes");
  expect(ending.state.state).toMatchObject({
    final: true,
    title: "CONSISTENT HASHING",
  });
  expect(ending.png.readUInt32BE(16)).toBe(1080);
  expect(ending.png.readUInt32BE(20)).toBe(1920);
  await grab({ page }, 2450, preset, "failover");
  const repeat = await grab({ page }, 180, preset, "hook");
  expect(repeat.state).toEqual(start.state);
  expect(repeat.record.sha256).toEqual(start.record.sha256);
});
