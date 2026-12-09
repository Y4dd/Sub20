// The browser driver: the window on the mock backend, served by Vite on a free port and opened in the
// system's own browser (Edge on Windows, Chrome elsewhere; nothing is downloaded), always headless.
// `npm run e2e` runs the specs in e2e/*.spec.mts; `start()` in a spec's `before`, `stop()` in `after`.
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { chromium, type Browser, type Page } from "playwright-core";
import { createServer, type ViteDevServer } from "vite";

const root = resolve(import.meta.dirname, "..");
let server: ViteDevServer | undefined;
let browser: Browser | undefined;
let base = "";

/** Starts Vite and the browser once, and loads the window once so Vite's first dependency scan
 * (which reloads the page) is over before any test looks. */
export async function start() {
  server = await createServer({ root, configFile: join(root, "vite.config.ts"), server: { port: 0, strictPort: false }, logLevel: "error",
    // e2e/fake-shell.ts imports it, and no app page does: found mid-spec, Vite would reload the page.
    optimizeDeps: { include: ["@tauri-apps/api/mocks"] } });
  await server.listen();
  base = server.resolvedUrls!.local[0];
  browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? (process.platform === "win32" ? "msedge" : "chrome"), headless: true });
  const page = await browser.newPage();
  await page.goto(base + "?clips");
  await page.getByLabel("Start time").waitFor({ timeout: 60_000 });
  await page.close();
}

export async function stop() {
  await browser?.close();
  await server?.close();
}

export interface Opened {
  page: Page;
  /** Uncaught exceptions and console errors since the page opened. */
  errors: string[];
}

/** Opens the window at `query` (such as "?clips") in a fresh page of its own. `setup` runs before the
 * page loads (init scripts, routes). */
export async function open(
  query = "",
  size = { width: 1180, height: 780 },
  colorScheme: "dark" | "light" = "dark",
  setup?: (page: Page) => Promise<unknown>,
  scale = 1,
): Promise<Opened> {
  const page = await browser!.newPage({ viewport: size, colorScheme, deviceScaleFactor: scale });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await setup?.(page);
  await page.goto(base + query);
  return { page, errors };
}

/** The two sizes the critique judges the window at. */
export const SIZES = [
  { width: 1180, height: 780 },
  { width: 900, height: 620 },
];

/**
 * Screenshots a page as it stands, in both colour schemes at each size, into `.shots/` (or `dir`),
 * then puts the page back to dark at its first size. Returns the files.
 */
export async function snap(page: Page, name: string, { sizes = SIZES, dir = join(root, ".shots") } = {}): Promise<string[]> {
  mkdirSync(dir, { recursive: true });
  const files: string[] = [];
  const was = page.viewportSize();
  for (const size of sizes) {
    await page.setViewportSize(size);
    for (const scheme of ["dark", "light"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      const file = join(dir, `${name}-${size.width}x${size.height}-${scheme}.png`);
      await page.screenshot({ path: file, animations: "disabled" });
      files.push(file);
    }
  }
  await page.emulateMedia({ colorScheme: "dark" });
  if (was) await page.setViewportSize(was);
  return files;
}

/**
 * Screenshots the window at `query` in both colour schemes, at a fixed size and scale, into
 * `.shots/` (git-ignored). `act` drives the page into the state to capture. Returns the files.
 */
export async function shoot(
  query: string,
  name: string,
  { size = { width: 1180, height: 780 }, act, dir = join(root, ".shots") }: { size?: { width: number; height: number }; act?: (page: Page) => Promise<void>; dir?: string } = {},
): Promise<string[]> {
  mkdirSync(dir, { recursive: true });
  const files: string[] = [];
  for (const scheme of ["dark", "light"] as const) {
    const { page } = await open(query, size, scheme);
    // The demo clips arrive a moment after the page; without them the window is drawn first.
    await (query.includes("clips") ? page.getByLabel("Start time") : page.getByRole("button", { name: "Settings" })).waitFor();
    await act?.(page);
    const file = join(dir, `${name}-${size.width}x${size.height}-${scheme}.png`);
    await page.screenshot({ path: file, animations: "disabled" });
    await page.close();
    files.push(file);
  }
  return files;
}
