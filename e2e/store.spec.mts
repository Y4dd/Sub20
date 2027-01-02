// Where Lite keeps large results (`web/store.ts`), with more than one tab of the site open: each page here is a
// real one of the same browser context. Needs neither FFmpeg nor plan.wasm.
import { after, afterEach, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { open, start, stop } from "./harness.mts";

const STORE = "/src/lib/web/store.ts";
type Store = typeof import("../src/lib/web/store");
type Kept = { kept: Awaited<ReturnType<Awaited<ReturnType<Store["newResult"]>>["read"]>> };

let first: Page;

before(start, { timeout: 120_000 });
after(stop);
// A context of its own for each test, so its own storage. The mock's page: only Lite's clears the store by itself.
beforeEach(async () => { ({ page: first } = await open()); });
afterEach(() => first.context().close());

/** Another tab of the same site. */
async function tab(query = ""): Promise<Page> {
  const [page] = await Promise.all([
    first.waitForEvent("popup"),
    first.evaluate((query) => { window.open(location.pathname + query); }, query),
  ]);
  await page.getByRole("button", { name: "Settings" }).waitFor();
  return page;
}

/** Makes a result through the store, and keeps its file the way a finished clip does. False when the store has no folder. */
const make = (page: Page) => page.evaluate(async (path) => {
  const { newResult, resultsFolder } = await import(/* @vite-ignore */ path) as Store;
  const folder = await resultsFolder();
  if (!folder) return false;
  const { writable, read } = await newResult(folder);
  await writable.write("a finished clip");
  await writable.close();
  (window as unknown as Kept).kept = await read();
  return true;
}, STORE);

const read = (page: Page) => page.evaluate(() => (window as unknown as Kept).kept.text().catch((e) => String(e)));
const clear = (page: Page) => page.evaluate(async (path) => (await import(/* @vite-ignore */ path) as Store).clearResults(), STORE);

/** How many files the site keeps in the browser's private folder, at any depth. */
const files = (page: Page) => page.evaluate(async () => {
  const count = async (folder: FileSystemDirectoryHandle): Promise<number> => {
    let found = 0;
    for await (const entry of (folder as unknown as { values(): AsyncIterable<FileSystemHandle> }).values()) {
      found += entry.kind === "file" ? 1 : await count(entry as FileSystemDirectoryHandle);
    }
    return found;
  };
  return count(await navigator.storage.getDirectory());
});

/** Clears until `left` files remain: a closed page's lock can take a moment to go. */
async function clearsTo(page: Page, left: number) {
  const until = Date.now() + 5_000;
  do await clear(page); while (await files(page) > left && Date.now() < until);
  assert.equal(await files(page), left);
}

/** Leaves a file where results went before each visit had a folder. */
const leaveOld = (page: Page) => page.evaluate(async () => {
  const folder = await (await navigator.storage.getDirectory()).getDirectoryHandle("results", { create: true });
  await folder.getFileHandle("old.mp4", { create: true });
});

test("Lite opened in a second tab leaves the first tab's result alone", async () => {
  await leaveOld(first);
  assert.ok(await make(first));
  const second = await tab("?lite");
  // The old file goes when Lite has cleared, which it does by itself as it opens.
  await second.waitForFunction(async () => (await navigator.storage.getDirectory()).getDirectoryHandle("results").then(() => false, () => true));
  // Once more, so that visit's clearing has surely ended.
  await clear(second);
  assert.equal(await read(first), "a finished clip");
  assert.ok(await make(second));
  await clear(first);
  assert.equal(await read(second), "a finished clip");
});

test("what a closed or reloaded tab left is cleared, and only that", async () => {
  assert.ok(await make(first));
  const second = await tab();
  assert.ok(await make(second));
  const third = await tab();
  await second.close();
  await clearsTo(third, 1);
  assert.equal(await read(first), "a finished clip");
  await first.reload();
  await clearsTo(first, 0);
  assert.ok(await make(first));
  assert.equal(await read(first), "a finished clip");
});

test("files from before each visit had a folder are cleared", async () => {
  await leaveOld(first);
  assert.equal(await files(first), 1);
  await clear(first);
  assert.equal(await files(first), 0);
});

test("without Web Locks results stay in memory, and another tab's are left alone", async () => {
  assert.ok(await make(first));
  const second = await tab();
  await second.evaluate(() => Object.defineProperty(navigator, "locks", { value: undefined }));
  await clear(second);
  assert.equal(await read(first), "a finished clip");
  assert.equal(await make(second), false);
});
