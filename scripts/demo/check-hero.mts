// Checks the site's hero demo in the system's browser, headless, against a built site:
//   cd site && export MSYS_NO_PATHCONV=1 BASE=/ && npx astro build && npx astro preview   (BASE for both)
//   node scripts/demo/check-hero.mts http://localhost:4321/
// With reduced motion, no video is added and no video is fetched, on a computer and a phone.
// Without it, the cut for the screen's width plays over the screenshot, which stays the largest paint,
// and the pause button stops it.
import { chromium } from "playwright-core";

const url = process.argv[2];
if (!url) throw new Error("usage: node scripts/demo/check-hero.mts URL");
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? (process.platform === "win32" ? "msedge" : "chrome"), headless: true });
const failures: string[] = [];
const expect = (ok: boolean, what: string) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) failures.push(what);
};

const SCREENS = {
  computer: { viewport: { width: 1440, height: 900 }, cut: "demo-wide" },
  phone: { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 3, cut: "demo-narrow" },
} as const;

try {
  for (const [name, { cut, ...screen }] of Object.entries(SCREENS)) {
    for (const reducedMotion of ["reduce", "no-preference"] as const) {
      const context = await browser.newContext({ ...screen, reducedMotion });
      const page = await context.newPage();
      const videos: string[] = [];
      page.on("request", (r) => (r.resourceType() === "media" || /\.(mp4|webm)(\?|$)/.test(r.url())) && videos.push(r.url()));
      await page.addInitScript(() => {
        new PerformanceObserver((list) => {
          const last = list.getEntries().at(-1) as PerformanceEntry & { element?: Element };
          (window as unknown as { lcp?: string }).lcp = last.element?.tagName ?? "";
        }).observe({ type: "largest-contentful-paint", buffered: true });
      });
      await page.goto(url, { waitUntil: "load" });
      const label = `${name}, ${reducedMotion}:`;
      if (reducedMotion === "reduce") {
        await page.waitForTimeout(3000);
        expect((await page.locator("video").count()) === 0, `${label} no video in the page`);
        expect(videos.length === 0, `${label} no video fetched${videos.length ? ` (${videos.join(", ")})` : ""}`);
      } else {
        const playing = await page.waitForSelector(".hero__window .is-playing", { timeout: 15000 }).then(() => true, () => false);
        expect(playing, `${label} the demo plays`);
        expect(videos.length > 0 && videos.every((v) => v.includes(cut)), `${label} only ${cut} is fetched (${videos.map((v) => v.split("/").pop()).join(", ")})`);
        expect(await page.evaluate(() => (window as unknown as { lcp?: string }).lcp) === "IMG", `${label} the screenshot is the largest paint`);
        const video = page.locator(".hero__demo");
        await page.waitForFunction(() => document.querySelector<HTMLVideoElement>(".hero__demo")!.currentTime > 0.2);
        await page.locator(".hero__pause").click();
        expect(await video.evaluate((v: HTMLVideoElement) => v.paused), `${label} the pause button stops it`);
        expect(await page.locator(".hero__pause").getAttribute("aria-pressed") === "true", `${label} the button says it is pressed`);
        // Turned (or resized) across 639px, the other cut plays.
        await page.locator(".hero__pause").click();
        const turned = cut === "demo-wide" ? SCREENS.phone.viewport : { width: 844, height: 390 };
        const other = cut === "demo-wide" ? "demo-narrow" : "demo-wide";
        await page.setViewportSize(turned);
        await page.locator(".hero__window").scrollIntoViewIfNeeded();
        const swapped = await page.waitForFunction((other) => {
          const v = document.querySelector<HTMLVideoElement>(".hero__demo")!;
          return v.currentSrc.includes(other) && !v.paused && v.currentTime > 0.2;
        }, other, { timeout: 15000 }).then(() => true, async () => {
          console.log(await page.evaluate(() => { const v = document.querySelector<HTMLVideoElement>(".hero__demo")!; return { src: v.currentSrc, paused: v.paused, t: v.currentTime }; }));
          return false;
        });
        expect(swapped, `${label} at ${turned.width}x${turned.height}, ${other} plays`);
      }
      await context.close();
    }
  }
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(`${failures.length} failed`);
  process.exit(1);
}
