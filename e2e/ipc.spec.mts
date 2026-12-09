// The window's state (`src/lib/app.svelte.ts`) on its real Tauri backend (`src/lib/tauri.ts`), with the
// shell's commands and events faked by Tauri's `mockIPC` (`e2e/fake-shell.ts`): what only the desktop does
// at start-up and on the shell's events, which the mock backend never exercises.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { open, start, stop } from "./harness.mts";
import type { Setup } from "./fake-shell.ts";

before(start, { timeout: 120_000 });
after(stop);

const VIDEOS = String.raw`C:\Users\demo\Videos`;
const HARBOUR = `${VIDEOS}\\harbour-drone-take3.mov`;
const CLUTCH = `${VIDEOS}\\clutch-1v4-ranked.mp4`;
const CANDLES = `${VIDEOS}\\birthday-candles.mp4`;

/** Opens the window with the faked shell loaded ahead of the app. */
async function openShell(setup: Setup = {}) {
  return open("", undefined, undefined, async (page) => {
    await page.addInitScript((s) => ((window as any).__setup = s), setup);
    await page.route((url) => url.pathname === "/", async (route) => {
      const response = await route.fetch();
      const html = (await response.text()).replace(
        '<script type="module" src="/src/main.ts">',
        '<script type="module" src="/e2e/fake-shell.ts"></script><script type="module" src="/src/main.ts">',
      );
      assert.match(html, /fake-shell/, "the faked shell is in the page");
      await route.fulfill({ response, body: html });
    });
  });
}

const rows = (page: Page) => page.locator("aside li").evaluateAll((items) => items.map((li) => li.textContent ?? ""));
const selected = (page: Page) => page.locator("aside li.selected").textContent();
const saves = (page: Page): Promise<{ path: string; trim: unknown; outputName: string | null; leftOut: boolean }[][]> =>
  page.evaluate(() => (window as any).shell.calls.filter((c: any) => c.cmd === "save_bench").map((c: any) => c.args.clips));
const emit = (page: Page, event: string, payload: unknown) =>
  page.evaluate(([e, p]) => (window as any).shell.emit(e, p), [event, payload] as const);

test("the bench isn't saved until the saved bench is back, and early arrivals join after it", { timeout: 60_000 }, async () => {
  const kept = { path: HARBOUR, trim: { start: 2, end: 10 }, outputName: "kept", leftOut: false };
  const { page } = await openShell({ bench: [kept], holdRestore: true, benchedDuringBoot: [CLUTCH] });
  await page.getByRole("button", { name: "Settings" }).waitFor();
  // A clip opened while the saved bench is still being read shows, but nothing is saved yet:
  // a save now would write over the clip still coming back.
  await emit(page, "opened", [CANDLES]);
  await page.locator("aside li", { hasText: "birthday-candles" }).waitFor();
  await page.waitForTimeout(1200);
  assert.deepEqual(await saves(page), [], "nothing saved before the saved bench is back");

  await page.evaluate(() => (window as any).shell.release());
  await page.locator("aside li", { hasText: "clutch-1v4" }).waitFor();
  await page.waitForFunction(() => (window as any).shell.calls.some((c: any) => c.cmd === "save_bench"));
  const order = await rows(page);
  assert.ok(order.findIndex((r) => r.includes("harbour")) < order.findIndex((r) => r.includes("clutch")), "the saved bench before the early arrival");
  assert.match((await selected(page)) ?? "", /birthday-candles/, "a benched clip doesn't take the selection");

  await page.waitForTimeout(600);
  const last = (await saves(page)).at(-1)!;
  assert.deepEqual(last.map((c) => c.path).sort(), [CANDLES, CLUTCH, HARBOUR].sort());
  assert.deepEqual(last.find((c) => c.path === HARBOUR), kept, "the saved clip keeps its trim and name");
  await page.close();
});

test("a saved clip that can't be read stays in the saved bench", { timeout: 60_000 }, async () => {
  const unread = { path: CANDLES, trim: null, outputName: null, leftOut: true };
  const { page } = await openShell({
    bench: [{ path: HARBOUR, trim: null, outputName: null, leftOut: false }, unread],
    unreadable: [CANDLES],
  });
  await page.locator("aside li", { hasText: "harbour" }).waitFor();
  await page.waitForFunction(() => (window as any).shell.calls.some((c: any) => c.cmd === "save_bench"));
  await page.waitForTimeout(600);
  const last = (await saves(page)).at(-1)!;
  assert.deepEqual(last.find((c) => c.path === CANDLES), unread);
  await page.close();
});

test("opened clips take the selection, benched ones join without it", { timeout: 60_000 }, async () => {
  const { page } = await openShell();
  await page.getByRole("button", { name: "Settings" }).waitFor();
  await emit(page, "opened", [HARBOUR]);
  await page.locator("aside li.selected", { hasText: "harbour" }).waitFor();
  await emit(page, "benched", [CLUTCH]);
  await page.locator("aside li", { hasText: "clutch-1v4" }).waitFor();
  assert.match((await selected(page)) ?? "", /harbour/);
  await emit(page, "opened", [CANDLES]);
  await page.locator("aside li.selected", { hasText: "birthday-candles" }).waitFor();
  assert.equal((await rows(page)).length, 3);
  await page.close();
});

test("job events that beat compress's reply are kept until the ids are known", { timeout: 60_000 }, async () => {
  const { page } = await openShell({ eventsBeforeReply: true });
  await page.getByRole("button", { name: "Settings" }).waitFor();
  await emit(page, "opened", [CLUTCH]);
  await page.getByLabel("Start time").waitFor();
  await page.getByRole("button", { name: /^Compress/ }).click();
  await page.locator(".status").getByText(/down from 248 MB/).waitFor({ timeout: 10_000 });
  await page.close();
});
