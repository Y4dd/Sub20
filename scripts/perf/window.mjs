// Measures the desktop window as a user meets it (P1-T2), on Windows: launch to a usable window,
// CPU and memory idle, with a 30- and a 200-video drop and while compressing, filmstrip time and
// preview seeks. It drives a release test copy built under its own identifier, never the installed
// Sub20 or its data:
//
//   CARGO_TARGET_DIR="$LOCALAPPDATA/sub20-target" npx tauri build --no-bundle --config '{"identifier":"io.github.y4dd.sub20.test"}'
//   copy sub20.exe from %LOCALAPPDATA%\sub20-target\release to %LOCALAPPDATA%\sub20-perf\app (the --exe default)
//   node scripts/perf/clips.mjs
//   node scripts/perf/window.mjs [--exe PATH] [--clips DIR] [--clip NAME] [--mb 500] [--only launch,idle,drop30,drop200,filmstrip,seek,compress,preview,long]
//
// Each run resets the test copy's data (bench, history, watch memory, thumbnails) and writes its
// settings with update checks off, since a test copy older than the latest release would install it
// over the real Sub20. --clip picks the one clip that filmstrip, seek, preview and compress open (default
// game.mp4 in --clips). The "compressing" sample is 20 s from the first percent shown, so a clip
// that compresses faster than that gives an idle sample there. "preview" (P2-T8, not in the default
// list) samples memory 20 s after the clip is shown, again after ten seeks, and checks it still plays.
//
// The window is reached over WebView2's DevTools port (WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS) with
// playwright-core; nothing is clicked on screen and nothing is captured. CPU is the processes' total
// processor time over a window, as a share of one core; memory is private bytes. Sub20's own process
// and its WebView2 processes are summed apart, FFmpeg apart from both.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { chromium } from "playwright-core";

const ID = "io.github.y4dd.sub20.test";
if (!ID.endsWith(".test")) throw new Error("only a test copy's data may be reset");
const LOCAL = process.env.LOCALAPPDATA;
const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at > 0 ? process.argv[at + 1] : fallback;
};
const EXE = arg("exe", join(LOCAL, "sub20-perf", "app", "sub20.exe"));
// The identifier is in the binary's embedded config; an installed or ordinary build would run on
// the owner's own settings and bench, so refuse anything but a test copy.
if (!readFileSync(EXE).includes(ID)) throw new Error(`${EXE} is not a test copy built under ${ID}`);
const CLIPS = arg("clips", join(LOCAL, "sub20-perf", "clips"));
const ONLY = arg("only", "launch,idle,drop30,drop200,filmstrip,seek,compress").split(",");
const DATA = join(process.env.APPDATA, ID);
const CACHE = join(LOCAL, ID);
const OUT = join(LOCAL, "sub20-perf", "out");
const PORT = 9341;

/** Starts each run from the same place: test settings, no bench, no thumbnails. */
function reset() {
  mkdirSync(DATA, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  for (const file of ["bench.json", "history.json", "watch.json"]) rmSync(join(DATA, file), { force: true });
  rmSync(join(CACHE, "thumbs"), { recursive: true, force: true });
  // No update check (a test copy must never install a release), results kept out of the clip folder.
  writeFileSync(join(DATA, "settings.json"), JSON.stringify({ checkUpdates: false, historyEnabled: false, outputMode: "folder", outputFolder: OUT }));
}

/** Every process under `root`, with its CPU seconds and private bytes. */
function tree(root) {
  const script = `
    $all = Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name
    $want = @{ ${root} = $true }; $grew = $true
    while ($grew) { $grew = $false; foreach ($p in $all) { if ($want.ContainsKey([int]$p.ParentProcessId) -and -not $want.ContainsKey([int]$p.ProcessId)) { $want[[int]$p.ProcessId] = $true; $grew = $true } } }
    $out = foreach ($id in $want.Keys) { $p = Get-Process -Id $id -ErrorAction SilentlyContinue; if ($p) { [pscustomobject]@{ id = $id; name = $p.ProcessName; cpu = $p.TotalProcessorTime.TotalSeconds; priv = $p.PrivateMemorySize64 } } }
    ConvertTo-Json @($out) -Compress`;
  return JSON.parse(execFileSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8" }));
}

const group = (name) => (/^sub20$/i.test(name) ? "sub20" : /webview/i.test(name) ? "webview" : /ffmpeg|ffprobe/i.test(name) ? "ffmpeg" : "other");

/** CPU (share of one core) and private MB per group over `seconds`. */
async function sample(root, seconds) {
  const before = tree(root);
  const began = performance.now();
  await sleep(seconds * 1000);
  const after = tree(root);
  const wall = (performance.now() - began) / 1000;
  const sums = {};
  for (const p of after) {
    const g = (sums[group(p.name)] ??= { processes: 0, cpu: 0, privateMB: 0 });
    const was = before.find((b) => b.id === p.id)?.cpu ?? 0;
    g.processes += 1;
    g.cpu += (p.cpu - was) / wall;
    g.privateMB += p.priv / 1048576;
  }
  for (const g of Object.values(sums)) {
    g.cpu = `${(g.cpu * 100).toFixed(2)}%`;
    g.privateMB = Math.round(g.privateMB);
  }
  return sums;
}

/** Launches the test copy with `args`, and returns it with its page once the window is usable. */
async function launch(args = []) {
  reset();
  const began = performance.now();
  const app = spawn(EXE, args, { env: { ...process.env, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--remote-debugging-port=${PORT}` }, stdio: "ignore" });
  let browser;
  while (!browser) {
    try {
      browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`, { timeout: 2000 });
    } catch {
      await sleep(25);
      if (performance.now() - began > 60_000) throw new Error("the window never opened a DevTools port");
    }
  }
  let page;
  while (!(page = browser.contexts().flatMap((c) => c.pages()).find((p) => !p.url().startsWith("about:")))) await sleep(25);
  const attached = performance.now() - began;
  const readyAtAttach = await page.evaluate(() => !!document.querySelector("main")).catch(() => false);
  await page.waitForSelector("main", { timeout: 60_000 });
  const usable = performance.now() - began;
  return { app, browser, page, began, attached, usable, readyAtAttach };
}

async function close({ app, browser }) {
  // Let the startup encoder test (about 2 s) finish first: a forced kill in the middle of it left an
  // FFmpeg behind once.
  await sleep(3000);
  await browser.close().catch(() => {});
  try {
    execFileSync("taskkill", ["/T", "/F", "/PID", String(app.pid)], { stdio: "ignore" });
  } catch {}
  await sleep(1500);
}

// The clip list's rows, not the stage's plan rows (also `li`s). A row shows its filmstrip's middle
// frame, so "every filmstrip" means every row's picture is in, not every frame of every strip.
const RAIL = "main ul:not(.plan) > li";
const seconds = (ms) => +(ms / 1000).toFixed(2);
const results = {};

if (ONLY.includes("launch") || ONLY.includes("idle")) {
  const runs = [];
  for (let n = 0; n < 3; n++) {
    const run = await launch();
    runs.push({ usable: seconds(run.usable), devtoolsAttached: seconds(run.attached), readyAtAttach: run.readyAtAttach });
    if (n === 2 && ONLY.includes("idle")) {
      await sleep(8000);
      results.idleEmpty = await sample(run.app.pid, 30);
    }
    await close(run);
  }
  results.launch = runs;
}

for (const count of [30, 200]) {
  if (!ONLY.includes(`drop${count}`)) continue;
  const files = readdirSync(join(CLIPS, "drop")).sort().slice(0, count).map((name) => join(CLIPS, "drop", name));
  const run = await launch(files);
  const listed = await run.page
    .waitForFunction(([sel, n]) => document.querySelectorAll(sel).length >= n, [RAIL, count], { timeout: 600_000, polling: 100 })
    .then(() => seconds(performance.now() - run.began));
  const strips = await run.page
    .waitForFunction(([sel, n]) => [...document.querySelectorAll(sel)].filter((li) => li.querySelector("img")).length >= n, [RAIL, count], { timeout: 900_000, polling: 250 })
    .then(() => seconds(performance.now() - run.began))
    .catch(() => "not all within 15 min");
  await sleep(5000);
  results[`drop${count}`] = { listedAfterLaunch: listed, everyFilmstripAfterLaunch: strips, settled: await sample(run.app.pid, 30) };
  await close(run);
}

/** Ten far seeks across the shown clip, out of order, as a user's clicks on the timeline would be. */
const seeks = (page) =>
  page.evaluate(async () => {
    const video = document.querySelector("main video");
    if (!video) return "no video element (still frames)";
    if (video.readyState < 1) await new Promise((r) => video.addEventListener("loadedmetadata", r, { once: true }));
    const times = [];
    for (const at of [0.08, 0.83, 0.2, 0.67, 0.02, 0.97, 0.5, 0.33, 0.75, 0.13]) {
      const began = performance.now();
      video.currentTime = at * video.duration;
      await new Promise((r) => video.addEventListener("seeked", r, { once: true }));
      if (video.readyState < 2) await new Promise((r) => video.addEventListener("loadeddata", r, { once: true }));
      times.push(Math.round(performance.now() - began));
    }
    const sorted = [...times].sort((a, b) => a - b);
    return { ms: times, median: sorted[5], max: sorted[9] };
  });

if (["filmstrip", "seek", "compress", "preview"].some((step) => ONLY.includes(step))) {
  const run = await launch([join(CLIPS, arg("clip", "game.mp4"))]);
  const page = run.page;
  await page.waitForSelector("main li", { timeout: 60_000 });
  const shown = performance.now();
  await page.waitForFunction(() => {
    const strip = document.querySelector(".strip");
    return strip && !strip.classList.contains("loading") && [...strip.querySelectorAll("img")].every((img) => img.complete);
  }, null, { timeout: 120_000, polling: 50 });
  results.filmstrip = { coldSeconds: seconds(performance.now() - shown), frames: await page.locator(".strip img").count() };

  if (ONLY.includes("seek")) results.seek = await seeks(page);

  if (ONLY.includes("preview")) {
    await sleep(3000);
    const shownSample = await sample(run.app.pid, 20);
    const seek = await seeks(page);
    await sleep(3000);
    const afterSeeks = await sample(run.app.pid, 20);
    // Playback as before: it starts, and the playhead moves.
    const plays = await page.evaluate(async () => {
      const video = document.querySelector("main video");
      if (!video) return false;
      // Muted, so the check makes no sound on the machine it runs on.
      video.muted = true;
      const from = video.currentTime;
      try {
        await video.play();
        await new Promise((r) => setTimeout(r, 2000));
        video.pause();
        return video.currentTime - from > 1;
      } catch (e) {
        return String(e);
      } finally {
        video.muted = false;
      }
    });
    results.preview = { shown: shownSample, seek, afterSeeks, plays };
  }

  if (ONLY.includes("compress")) {
    await sleep(3000);
    results.idleOneClip = await sample(run.app.pid, 20);
    await page.getByRole("button", { name: /^Compress/ }).last().click();
    await page.waitForFunction(() => /\d+%/.test(document.querySelector("main")?.textContent ?? ""), null, { timeout: 120_000 }).catch(() => {});
    results.compressing = await sample(run.app.pid, 20);
  }
  await close(run);
}

// A long recording (P3-T3): memory every 2 s while it loads, while its filmstrip fills, idle, through a
// whole compress at --mb (an hour doesn't fit 20 MB) and after it, with the window's time left read at
// each milestone against the time the compress really took.
if (ONLY.includes("long")) {
  const run = await launch([join(CLIPS, arg("clip", "game.mp4"))]);
  const { page } = run;
  const stages = {};
  /** Snapshots every 2 s until `done()`: each group's private MB, peak and last, and the status line. */
  async function watch(name, done, onStatus, limit = 120) {
    const began = performance.now();
    const peak = {};
    let last = {};
    for (;;) {
      last = {};
      for (const p of tree(run.app.pid)) last[group(p.name)] = (last[group(p.name)] ?? 0) + p.priv / 1048576;
      for (const [g, mb] of Object.entries(last)) peak[g] = Math.max(peak[g] ?? 0, Math.round(mb));
      const status = await page.locator(".status").innerText().catch(() => "");
      onStatus?.(status, (performance.now() - began) / 1000);
      if (await done(status)) break;
      // A failed, canceled or refused compress never says "down from": give up rather than poll forever.
      if (performance.now() - began > limit * 1000) throw new Error(`${name} took over ${limit} s; the status said: ${status}`);
      await sleep(2000);
    }
    stages[name] = { seconds: seconds(performance.now() - began), peakMB: peak, lastMB: Object.fromEntries(Object.entries(last).map(([g, mb]) => [g, Math.round(mb)])) };
  }
  const strip = () =>
    page.evaluate(() => {
      const s = document.querySelector(".strip");
      return !!s && !s.classList.contains("loading") && [...s.querySelectorAll("img")].every((img) => img.complete);
    });
  try {
    await watch("loading", async () => (await page.locator(RAIL).count()) > 0);
    await watch("filmstrip", strip);
    const idleFrom = performance.now();
    await watch("idle", async () => performance.now() - idleFrom > 20_000);

    // The size, typed as a user would.
    await page.locator('button[aria-haspopup="dialog"]').click();
    await page.getByLabel("Another size in MB").fill(arg("mb", "500"));
    await page.keyboard.press("Enter");
    await page.waitForTimeout(1000);
    const plan = await page.locator(".status").innerText();
    const estimates = [];
    let next = 0;
    const MARKS = [5, 10, 25, 50, 75, 90];
    await page.getByRole("button", { name: /^Compress/ }).last().click();
    await watch("compressing", async (status) => /down from/.test(status), (status, at) => {
      const percent = Number(/(\d+)%/.exec(status)?.[1] ?? -1);
      while (next < MARKS.length && percent >= MARKS[next]) {
        estimates.push({ mark: MARKS[next], atSeconds: Math.round(at), percent, says: /(a few seconds|about [\d.]+ (?:s|min|h)) left/.exec(status)?.[0] ?? null });
        next++;
      }
    }, 3600);
    const afterFrom = performance.now();
    await watch("after", async () => performance.now() - afterFrom > 20_000);
    results.long = { clip: arg("clip", "game.mp4"), plan, stages, estimates, result: await page.locator(".status").innerText() };
  } finally {
    await close(run);
  }
}

console.log(JSON.stringify(results, null, 2));
if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
