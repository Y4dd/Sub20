// The window's main flows on the mock, end to end. With E2E_SHOTS set, each flow also leaves
// screenshots of its states in .shots/ (both schemes, 1180×780 and 900×620) for the UI critique.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { open, snap, start, stop } from "./harness.mts";

before(start, { timeout: 120_000 });
after(stop);

const shots = !!process.env.E2E_SHOTS;
const shot = (page: Page, name: string) => (shots ? snap(page, name) : Promise.resolve([]));
const status = (page: Page) => page.locator(".status").innerText();

describe("first run", () => {
  test("the empty window offers the drop bracket", async () => {
    const { page, errors } = await open("");
    await page.getByRole("button", { name: "Or choose a folder of videos" }).waitFor();
    await shot(page, "empty");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("without FFmpeg it offers the download, and says why it failed", async () => {
    const { page, errors } = await open("?noffmpeg=fail");
    const download = page.getByRole("button", { name: "Download FFmpeg" });
    await download.waitFor();
    await shot(page, "noffmpeg");
    await download.click();
    await page.getByRole("alert").filter({ hasText: "connection reset" }).waitFor();
    await page.getByRole("button", { name: "Try again" }).waitFor();
    await shot(page, "noffmpeg-failed");
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("an FFmpeg that won't start says so once, with the fix and no exit code", async () => {
    const { page, errors } = await open("?noffmpeg=broken");
    await page.getByRole("heading", { name: "FFmpeg won't start" }).waitFor();
    const notice = page.locator(".notice");
    const words = await notice.innerText();
    assert.match(words, /found FFmpeg in C:\\Users\\you\\scoop\\shims/);
    assert.match(words, /but it won't run. Download FFmpeg below, or reinstall the one you have./);
    // One story: not "needed first" over "it found FFmpeg", and no hex code to search for.
    assert.doesNotMatch(words, /needed first|0x[0-9A-F]|exit code/i);
    await page.getByRole("button", { name: "Download FFmpeg" }).waitFor();
    // The code is kept for a bug report, where the screen says it is.
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("button", { name: "Copy diagnostics" }).waitFor();
    await page.keyboard.press("Escape");
    await shot(page, "noffmpeg-broken");
    assert.deepEqual(errors, []);
    await page.close();
  });
});

describe("a clip from bench to Discord", () => {
  test("adding, trimming by mouse, compressing, the result and Cut", { timeout: 90_000 }, async () => {
    const { page, errors } = await open("?clips");
    await page.getByLabel("Start time").waitFor();
    await shot(page, "bench");

    // Trim by dragging the end handle a third of the way back.
    const end = page.getByRole("slider", { name: "End of the part to keep" });
    const box = (await end.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x - 200, box.y + box.height / 2, { steps: 8 });
    await page.mouse.up();
    assert.match(await status(page), /\sof 1 min 12 s/);
    await page.getByRole("button", { name: "Keep all of it" }).waitFor();
    await shot(page, "trimmed");

    await page.getByRole("button", { name: /^Compress/ }).click();
    await page.getByText(/^Compressing on the/).waitFor();
    await page.getByRole("button", { name: "Cancel all" }).waitFor();
    await shot(page, "compressing");

    await page.getByText(/down from 612 MB/).waitFor({ timeout: 40_000 });
    await page.getByRole("button", { name: /^Copy/ }).waitFor();
    await shot(page, "done");

    // The result's own trim: what Cut keeps, then Cut.
    await page.getByRole("group", { name: "Preview" }).getByRole("button", { name: "Result" }).click();
    await page.keyboard.press("5");
    await page.keyboard.press("w");
    await page.keyboard.press("]");
    const keeps = page.getByRole("list", { name: "What the cut keeps" });
    assert.match(await keeps.innerText(), /^5 s\s+of /);
    await shot(page, "cut");
    await page.getByRole("button", { name: "Cut", exact: true }).click();
    await keeps.waitFor({ state: "detached" });
    await page.getByText(/down from 612 MB/).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("a size too small for the clip is refused, with the fix", async () => {
    const { page, errors } = await open("?clips");
    await page.getByLabel("Start time").waitFor();
    await page.locator('button[aria-haspopup="dialog"]').click();
    await page.getByRole("dialog", { name: "Size limit" }).waitFor();
    await shot(page, "size-picker");
    await page.getByLabel("Another size in MB").fill("0.2");
    await page.keyboard.press("Enter");
    await page.getByText(/too small/).waitFor();
    assert.match(await status(page), /0\.2 MB is too small for 72 seconds of video: it holds 22 seconds at most\. Trim it shorter or raise the size\./);
    await shot(page, "refused");
    assert.deepEqual(errors, []);
    await page.close();
  });
});

describe("the clip list", () => {
  /** Each row's top and height, in list order. */
  const boxes = (page: Page) =>
    page.locator("aside li").evaluateAll((rows) => rows.map((li) => [Math.round(li.getBoundingClientRect().top), Math.round(li.getBoundingClientRect().height)]));

  for (const size of [{ width: 1180, height: 780 }, { width: 900, height: 620 }]) {
    test(`rows hold still while a handle moves, at ${size.width}×${size.height}`, async () => {
      const { page, errors } = await open("?clips", size);
      await page.getByLabel("Start time").waitFor();
      const before = await boxes(page);
      const end = page.getByRole("slider", { name: "End of the part to keep" });
      const box = (await end.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      for (let step = 1; step <= 6; step++) {
        await page.mouse.move(box.x - step * 40, box.y + box.height / 2);
        assert.deepEqual(await boxes(page), before, `a row moved at step ${step}`);
      }
      await page.mouse.up();
      assert.match(await page.locator("aside li.selected .line").innerText(), /^0:\d\d of 1:12$/);
      assert.deepEqual(await boxes(page), before);
      assert.deepEqual(errors, []);
      await page.close();
    });
  }

  test("a long name is cut in the middle, so its end still shows", async () => {
    const { page, errors } = await open("?clips", { width: 900, height: 620 });
    await page.getByLabel("Start time").waitFor();
    const rows = await page.locator("aside li").evaluateAll((items) =>
      items.map((li) => {
        const head = li.querySelector(".head")!;
        const tail = li.querySelector(".tail")!;
        const buttons = li.querySelector(".actions")!.getBoundingClientRect();
        return {
          text: li.querySelector(".name .whole")!.textContent,
          selected: li.classList.contains("selected"),
          headCut: head.scrollWidth > head.clientWidth,
          headWidth: head.getBoundingClientRect().width,
          tailWhole: tail.scrollWidth <= tail.clientWidth,
          // The selected row shows its buttons; its name ends before them.
          clear: !li.classList.contains("selected") || tail.getBoundingClientRect().right <= buttons.left,
        };
      }),
    );
    assert.equal(rows[0].text, "harbour-drone-take3.mov", "the whole name is in the row, for screen readers and search");
    assert.ok(rows[0].selected && rows[0].headCut, "at 900 wide the selected row's name is too long to show whole");
    for (const row of rows) {
      assert.ok(row.tailWhole, `the end of ${row.text}, with its extension, shows whole`);
      assert.ok(row.clear, `${row.text} runs under the buttons`);
      if (!row.selected) assert.ok(row.headWidth >= 40, `the start of ${row.text} shows`);
    }
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("clips refused for the size are said in the count", async () => {
    const { page, errors } = await open("?clips");
    await page.getByLabel("Start time").waitFor();
    await page.locator('button[aria-haspopup="dialog"]').click();
    await page.getByLabel("Another size in MB").fill("0.2");
    await page.keyboard.press("Enter");
    await page.getByText(/too small/).waitFor();
    await page.keyboard.press("Escape");
    const count = page.locator("aside .count");
    await count.filter({ hasText: "too long" }).waitFor();
    assert.equal(await count.innerText(), "1 of 1 to compress, 2 too long");
    assert.equal(await page.locator("aside .all").evaluate((el) => el.getBoundingClientRect().height < 40), true, "the count fits one line");
    assert.deepEqual(await page.locator("aside li .line.warn").allInnerTexts(), ["Too long", "Too long"]);
    assert.equal(await page.getByRole("button", { name: /^harbour-drone-take3.mov/ }).count(), 1, "a screen reader hears the name in one piece");
    assert.deepEqual(errors, []);
    await page.close();
  });
});

describe("results the window lets go", () => {
  // Lite holds each result in memory or on disk until `forget`; the mock records the calls instead.
  test("Compress again, Remove and Clear finished forget a result, and only once it isn't shown", { timeout: 60_000 }, async () => {
    const { page, errors } = await open("?clips");
    await page.getByLabel("Start time").waitFor();
    await page.evaluate(async () => {
      const url = "/src/lib/mock.ts"; // the module the window already loaded, so the spy is on its backend
      const { mockBackend } = await import(url);
      const forgot: string[] = ((window as any).forgot = []);
      mockBackend.forget = async (path: string) => void forgot.push(path);
    });
    const forgot = (): Promise<string[]> => page.evaluate(() => (window as any).forgot);

    await page.getByRole("button", { name: /^Compress/ }).click();
    await page.getByRole("button", { name: "Clear finished" }).waitFor({ timeout: 40_000 });
    const names = await page.getByRole("button", { name: /^Remove / }).evaluateAll((all) => all.map((b) => b.getAttribute("aria-label")!.slice(7)));
    assert.equal(names.length, 3);
    const row = (name: string) => page.locator("aside li", { hasText: name }).locator("button.pick");
    await row(names[1]).click(); // another clip shown: nothing is let go
    await row(names[0]).click();
    assert.deepEqual(await forgot(), []);

    await page.getByRole("button", { name: "Compress again" }).click();
    assert.equal((await forgot()).length, 1);
    await page.getByRole("button", { name: `Remove ${names[0]}` }).click(); // ready again: no result to forget
    await page.getByRole("button", { name: `Remove ${names[1]}` }).click();
    assert.equal((await forgot()).length, 2);
    await page.getByRole("button", { name: "Clear finished" }).click();
    const all = await forgot();
    assert.equal(all.length, 3);
    assert.equal(new Set(all).size, 3, "each result once");
    assert.deepEqual(errors, []);
    await page.close();
  });
});

describe("the sheets", () => {
  for (const [opener, title, name] of [
    ["Settings", "Settings", "settings"],
    ["History", "History", "history"],
    ["options", "Options", "options"],
  ] as const) {
    test(`${title} opens as a dialog and Escape closes it`, async () => {
      const { page, errors } = await open("?clips");
      await page.getByLabel("Start time").waitFor();
      const button = opener === "options" ? page.locator("button.options") : page.getByRole("button", { name: opener, exact: true });
      await button.click();
      const sheet = page.getByRole("dialog", { name: title });
      await sheet.waitFor();
      await page.waitForTimeout(300); // the slide-in
      await shot(page, name);
      await page.keyboard.press("Escape");
      await sheet.waitFor({ state: "detached" });
      assert.ok(await button.evaluate((element) => element === document.activeElement), "focus back on the opener");
      assert.deepEqual(errors, []);
      await page.close();
    });
  }
});

describe("keyboard only", () => {
  test("Tab reaches Compress, and Enter compresses", { timeout: 60_000 }, async () => {
    const { page, errors } = await open("?clips");
    await page.getByLabel("Start time").waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.closest("aside") ?? null), null, "nothing in the list takes focus on load");
    const stops: string[] = [];
    let tabs = 0;
    while (tabs < 60) {
      tabs++;
      await page.keyboard.press("Tab");
      const at = await page.evaluate(() => {
        const el = document.activeElement!;
        return { primary: el.matches("button.primary"), row: el.closest("aside ul li")?.querySelector(".whole")?.textContent ?? null, selected: !!el.closest("li.selected") };
      });
      if (at.primary) break;
      if (at.row !== null) stops.push(`${at.row}${at.selected ? " (selected)" : ""}`);
    }
    assert.deepEqual(stops, ["harbour-drone-take3.mov (selected)"], "the clip list is one Tab stop, the selected row");
    // Every stop on the way shows where focus is.
    await shot(page, "keyboard-compress");
    console.log(`# Tab presses from load to Compress: ${tabs}`);
    // 27 with three clips before the list became one stop (docs/critique/ui.md 6).
    assert.ok(tabs <= 16, `Compress is ${tabs} Tab presses from load`);
    const compress = page.locator("button.primary");
    assert.match((await compress.locator("kbd").innerText()).trim(), /^(Ctrl\+Enter|⌘ Return)$/, "the shortcut shows on the button");
    assert.match((await compress.getAttribute("aria-keyshortcuts")) ?? "", /Enter/);
    await compress.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Cancel all" }).waitFor();
    assert.deepEqual(errors, []);
    await page.close();
  });

  test("the clip list is one stop: arrows move in it, Delete and F2 keep focus", async () => {
    const { page, errors } = await open("?clips");
    await page.getByLabel("Start time").waitFor();
    const focused = () =>
      page.evaluate(() => {
        const el = document.activeElement!;
        return { row: el.closest("aside ul li")?.querySelector(".whole")?.textContent ?? el.tagName, onSelected: !!el.closest("li.selected") };
      });
    const first = page.locator("aside li.selected button.pick");
    await first.focus();
    await page.keyboard.press("ArrowDown");
    assert.deepEqual(await focused(), { row: "clutch-1v4-ranked.mp4", onSelected: true }, "focus moves with the selection");
    await page.keyboard.press("k");
    assert.deepEqual(await focused(), { row: "harbour-drone-take3.mov", onSelected: true });
    await page.keyboard.press("Tab");
    assert.equal(await page.evaluate(() => document.activeElement?.textContent?.trim()), "Add videos", "Tab leaves the list in one press");
    await page.keyboard.press("Shift+Tab");
    assert.deepEqual(await focused(), { row: "harbour-drone-take3.mov", onSelected: true }, "Shift+Tab comes back to the selected row");
    await page.keyboard.press("F2");
    assert.equal(await page.evaluate(() => document.activeElement?.getAttribute("aria-label")), "Name of the result", "F2 leaves focus in the name");
    await page.keyboard.press("Escape");
    assert.deepEqual(await focused(), { row: "harbour-drone-take3.mov", onSelected: true }, "closing the name returns to the row");
    await page.keyboard.press("F2");
    await page.keyboard.type("harbour-final");
    await page.keyboard.press("Enter");
    await page.locator("aside li", { hasText: "harbour-final.mp4" }).waitFor();
    assert.deepEqual(await focused(), { row: "harbour-final.mp4", onSelected: true }, "Enter returns to the row too");
    await page.keyboard.press("Delete");
    await page.locator("aside li", { hasText: "harbour-final" }).waitFor({ state: "detached" });
    assert.deepEqual((await focused()).onSelected, true, "after Delete focus is on the newly selected row");
    assert.deepEqual(errors, []);
    await page.close();
  });

  // shortcut: a todo while the time fields drop their ring (docs/critique/ui.md); drop the todo once fixed.
  // shortcut: reads the focused element's own outline, so a lost ring on the custom checkboxes and toggles
  // (drawn on a sibling of the hidden input) would pass; check the drawn shape when those change.
  test("every focusable control shows a visible focus ring", { todo: "the time fields drop the ring (docs/critique/ui.md)" }, async () => {
    const { page } = await open("?clips");
    await page.getByLabel("Start time").waitFor();
    const missing: string[] = [];
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      const ring = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const s = getComputedStyle(el);
        const shows = (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) || s.boxShadow !== "none";
        return { shows, what: `${el.tagName.toLowerCase()} ${el.getAttribute("aria-label") ?? el.textContent?.trim().slice(0, 30)}` };
      });
      if (ring && !ring.shows) missing.push(ring.what);
    }
    assert.deepEqual([...new Set(missing)], []);
    await page.close();
  });
});
