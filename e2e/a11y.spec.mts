// The accessibility pass: IBM's Equal Access engine (accessibility-checker-engine, Apache-2.0)
// injected into the window on the mock, WCAG 2.2 A and AA, in each state and both schemes.
// Known violations are listed with the UI critique finding that covers them, so only new ones fail.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import type { Page } from "playwright-core";
import { open, start, stop } from "./harness.mts";

const engine = createRequire(import.meta.url).resolve("accessibility-checker-engine/ace.js");

before(start, { timeout: 120_000 });
after(stop);

/** Each state: its query, and how to get there once the window is up. */
const STATES: [string, string, (page: Page) => Promise<unknown>][] = [
  ["empty", "", (page) => page.getByRole("button", { name: "Or choose a folder of videos" }).waitFor()],
  ["no FFmpeg", "?noffmpeg", (page) => page.getByRole("button", { name: "Download FFmpeg" }).waitFor()],
  ["bench", "?clips", (page) => page.getByLabel("Start time").waitFor()],
  ["size picker", "?clips", async (page) => {
    await page.getByLabel("Start time").waitFor();
    await page.locator('button[aria-haspopup="dialog"]').click();
    await page.getByRole("dialog", { name: "Size limit" }).waitFor();
  }],
  ["refused", "?clips", async (page) => {
    await page.getByLabel("Start time").waitFor();
    await page.locator('button[aria-haspopup="dialog"]').click();
    await page.getByLabel("Another size in MB").fill("0.2");
    await page.keyboard.press("Enter");
    await page.getByText(/too small/).waitFor();
  }],
  ["done", "?clips", async (page) => {
    await page.getByLabel("Start time").waitFor();
    await page.getByRole("button", { name: /^Compress/ }).click();
    await page.getByText(/down from 612 MB/).waitFor({ timeout: 40_000 });
  }],
  ...(["Settings", "History", "Keyboard"] as const).map((title): [string, string, (page: Page) => Promise<unknown>] => [title, "?clips", async (page) => {
    await page.getByLabel("Start time").waitFor();
    if (title === "Keyboard") await page.keyboard.press("?");
    else await page.getByRole("button", { name: title, exact: true }).click();
    await page.getByRole("dialog", { name: title }).waitFor();
    await page.waitForTimeout(300);
  }]),
  ["Options", "?clips", async (page) => {
    await page.getByLabel("Start time").waitFor();
    await page.locator("button.options").click();
    await page.getByRole("dialog", { name: "Options" }).waitFor();
    // Open "More": the engine flags the labelled selects inside a closed <details> (a false positive).
    await page.getByText("More", { exact: true }).click();
    await page.waitForTimeout(300);
  }],
];

/** Violations the UI critique already covers (docs/critique/ui.md, finding numbers), by rule and where. */
const KNOWN: { rule: string; where: RegExp; snippet?: RegExp; finding: string }[] = [
  { rule: "aria_complementary_labelled", where: /\/main\[1\]\/aside\[1\]$/, finding: "15: the clip list's <aside> has no name" },
  { rule: "input_checkboxes_grouped", where: /\/li\[\d+\]\/label\[1\]\/input\[1\]$/, snippet: /name="default-profile"/, finding: "15: default-profile radios not grouped" },
  // A false positive (docs/critique/ui.md, "Checked and clean"): checkboxes named by their own aria-label inside an empty <label>.
  { rule: "label_content_exists", where: /\/main\[1\]\/aside\[1\]\/ul\[1\]\/li\[\d+\]\/label\[1\]$/, finding: "false positive: the input has aria-label" },
];

for (const [name, query, reach] of STATES) {
  for (const scheme of ["dark", "light"] as const) {
    test(`${name} (${scheme})`, { timeout: 90_000 }, async (t) => {
      const { page } = await open(query, undefined, scheme);
      await reach(page);
      // Let entrances finish (the empty bracket fades in over 700 ms), or contrast reads mid-fade.
      await page.evaluate(() => Promise.all(document.getAnimations().filter((a) => a.effect?.getTiming().iterations !== Infinity).map((a) => a.finished)));
      await page.addScriptTag({ path: engine });
      const found: { rule: string; where: string; message: string; snippet: string }[] = await page.evaluate(async () => {
        const report = await new (window as any).ace.Checker().check(document, ["WCAG_2_2"]);
        return report.results
          .filter((r: any) => r.value[0] === "VIOLATION" && r.value[1] === "FAIL")
          .map((r: any) => ({ rule: r.ruleId, where: r.path.dom, message: r.message, snippet: r.snippet }));
      });
      const fresh = found.filter((v) => !KNOWN.some((k) => k.rule === v.rule && k.where.test(v.where) && (!k.snippet || k.snippet.test(v.snippet))));
      for (const v of found) t.diagnostic(`${v.rule} ${v.where} :: ${v.message} :: ${v.snippet}`);
      assert.deepEqual(fresh.map((v) => `${v.rule} ${v.where}: ${v.message}`), []);
      await page.close();
    });
  }
}
