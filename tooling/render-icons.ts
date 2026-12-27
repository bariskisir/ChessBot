import { chromium } from "@playwright/test";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";

const dir = resolve(import.meta.dirname, "../public/icons");
const browser = await chromium.launch({ channel: "chromium" });
try {
  const page = await browser.newPage();
  await page.setContent(await readFile(resolve(dir, "icon.svg"), "utf8"));
  await page.addStyleTag({ path: resolve(import.meta.dirname, "icon-size.css") });
  for (const width of [16, 32, 48, 128]) {
    await page.setViewportSize({ width, height: width });
    await page.screenshot({ omitBackground: true, path: resolve(dir, `icon-${width}.png`) });
  }
} finally {
  await browser.close();
}
