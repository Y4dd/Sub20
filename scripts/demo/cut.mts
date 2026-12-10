// Cuts the demo from what capture.mts recorded, then compresses each cut with Sub20 itself.
//
//   node scripts/demo/cut.mts CAP OUT [--only 1,2,3] [--layouts wide,narrow] [--gif N]
//
// For each candidate and layout: the frames are composed here (sharp, from the site's dependencies) at
// the cut's size, written losslessly through FFmpeg, then compressed by `cargo run --example compress`
// to OUT/demo-<n>-<layout>.mp4. The candidates differ in how the story is shown:
//   1  the whole window, then a cut to the chat;
//   2  the window with a camera that follows the hand (the handles, then the result), then the chat;
//   3  the whole window, then the chat drawn over it.
// Each loops: it ends by fading into its first frame, which is the poster (window.webp).
// --gif N also turns candidate N's wide cut into OUT/demo.gif for the README (GitHub plays no video
// from the repository; a GIF it does, with its own pause).
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, renameSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import type { Box, Layout, Recording } from "./capture.mts";
import { FPS, LAYOUTS, SCALE } from "./capture.mts";

const root = resolve(import.meta.dirname, "../..");
const sharp = createRequire(join(root, "site/package.json"))("sharp") as typeof import("sharp");
type Sharp = import("sharp").Sharp;

/** The cut's size, and what Sub20 is asked for: the short side kept, and the size it must fit. */
const OUTPUT: Record<Layout, { width: number; height: number; mb: number }> = {
  wide: { width: 1920, height: 720, mb: 1.2 },
  narrow: { width: 700, height: 750, mb: 0.7 },
};

/** A stretch of the window's recording, played at `speed`. */
interface Segment { from: number; to: number; speed: number }
/** Where the camera looks, in CSS pixels of the window, as a centre and a zoom (1 is the whole window). */
interface Shot { at: number; x: number; y: number; zoom: number }

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The frame shown at `t` seconds of a recording: the last one taken at or before it. */
function frameAt(rec: Recording, t: number): string {
  let lo = 0, hi = rec.frames.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (rec.frames[mid].t <= t) lo = mid; else hi = mid - 1;
  }
  return rec.frames[lo].file;
}

/** The story's stretches: the drags at their own pace, the wait for the encode quicker. */
function segments(b: Record<string, number>): Segment[] {
  return [
    { from: b.hold - 1.0, to: b.compress + 0.3, speed: 1 },
    { from: b.compress + 0.3, to: b.done, speed: 2.6 },
    { from: b.done, to: b.filled, speed: 1.6 },
    { from: b.filled, to: b.end, speed: 1 },
  ];
}

/** Output seconds to recording seconds through the segments; also where each beat lands in output time. */
function timeline(segs: Segment[]) {
  const starts: number[] = [];
  let total = 0;
  for (const s of segs) {
    starts.push(total);
    total += (s.to - s.from) / s.speed;
  }
  const source = (t: number) => {
    let i = segs.length - 1;
    while (i > 0 && t < starts[i]) i--;
    const s = segs[i];
    return Math.min(s.to, s.from + (t - starts[i]) * s.speed);
  };
  const output = (src: number) => {
    for (let i = segs.length - 1; i >= 0; i--) if (src >= segs[i].from) return starts[i] + (Math.min(src, segs[i].to) - segs[i].from) / segs[i].speed;
    return 0;
  };
  return { total, source, output };
}

/** Candidate 2's camera: close on the handles while they move, back out for Compress, close on the result. */
function camera(layout: Layout, rec: Recording, out: (src: number) => number): Shot[] {
  const { width, height } = LAYOUTS[layout];
  const whole = { x: width / 2, y: height / 2, zoom: 1 };
  const on = (b: Box, zoom: number) => ({ x: b.x + b.width / 2, y: b.y + b.height / 2, zoom });
  const z = layout === "wide" ? 1.55 : 1.3;
  const beats = rec.beats;
  return [
    { at: 0, ...whole },
    { at: out(beats.hold) - 0.1, ...whole },
    { at: out(beats.drag1), ...on(rec.boxes.timeline, z) },
    { at: out(beats.drag2End) + 0.4, ...on(rec.boxes.timeline, z) },
    { at: out(beats.compress) - 0.1, ...whole },
    { at: out(beats.done), ...whole },
    { at: out(beats.filled) + 0.2, ...on(rec.boxes.result, z) },
    { at: 1e9, ...on(rec.boxes.result, z) },
  ];
}

function shotAt(shots: Shot[], t: number): Shot {
  const i = shots.findIndex((s) => s.at > t);
  if (i <= 0) return shots[0];
  const a = shots[i - 1], b = shots[i];
  const k = ease(clamp((t - a.at) / (b.at - a.at), 0, 1));
  return { at: t, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, zoom: a.zoom + (b.zoom - a.zoom) * k };
}

/** A window frame as the camera sees it, at the output size. */
async function view(file: string, layout: Layout, shot: Shot | null): Promise<Buffer> {
  const { width, height } = LAYOUTS[layout];
  const { width: ow, height: oh } = OUTPUT[layout];
  let img: Sharp = sharp(file);
  if (shot && shot.zoom > 1.001) {
    const w = Math.round((width / shot.zoom) * SCALE), h = Math.round((height / shot.zoom) * SCALE);
    const left = Math.round(clamp(shot.x * SCALE - w / 2, 0, width * SCALE - w)), top = Math.round(clamp(shot.y * SCALE - h / 2, 0, height * SCALE - h));
    img = img.extract({ left, top, width: w, height: h });
  }
  return img.resize(ow, oh, { fit: "fill", kernel: "lanczos3" }).removeAlpha().raw().toBuffer();
}

/** `a` and `b` (raw RGB of one size) mixed, `k` of the way to `b`. */
function mix(a: Buffer, b: Buffer, k: number): Buffer {
  if (k <= 0) return a;
  if (k >= 1) return b;
  const out = Buffer.allocUnsafe(a.length);
  for (let i = 0; i < a.length; i++) out[i] = a[i] + (b[i] - a[i]) * k;
  return out;
}

async function cut(cap: string, outDir: string, n: number, layout: Layout): Promise<string> {
  const dir = join(cap, layout);
  const rec: Recording = JSON.parse(readFileSync(join(dir, "window.json"), "utf8"));
  const chatRec: Recording = JSON.parse(readFileSync(join(dir, n === 3 ? "chat-over.json" : "chat.json"), "utf8"));
  const segs = segments(rec.beats);
  const line = timeline(segs);
  const shots = n === 2 ? camera(layout, rec, line.output) : null;
  // After the window: into the chat (a short cross-fade), its message arriving, then a fade into frame one.
  const into = n === 3 ? 0.25 : 0.45;
  const chatFrom = chatRec.beats.arrive - (n === 3 ? 0.05 : 0.35);
  const chatHold = 2.3;
  const back = 0.6;
  const windowEnd = line.total;
  const total = windowEnd + chatHold + back;
  const frames = Math.round(total * FPS);
  const { width: ow, height: oh } = OUTPUT[layout];
  const first = await view(rec.frames[0].file, layout, null);

  mkdirSync(outDir, { recursive: true });
  const lossless = join(outDir, `demo-${n}-${layout}.mkv`);
  const ffmpeg = spawn("ffmpeg", ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${ow}x${oh}`, "-r", String(FPS), "-i", "-",
    "-c:v", "ffv1", "-pix_fmt", "yuv444p", lossless], { stdio: ["pipe", "inherit", "inherit"] });
  const done = new Promise<void>((ok, fail) => ffmpeg.on("close", (code) => (code === 0 ? ok() : fail(new Error(`ffmpeg exited ${code}`)))));
  const write = (b: Buffer) => new Promise<void>((ok) => (ffmpeg.stdin.write(b) ? ok() : ffmpeg.stdin.once("drain", ok)));

  const lastWindow = await view(frameAt(rec, segs.at(-1)!.to), layout, shots && shotAt(shots, windowEnd));
  try {
  for (let i = 0; i < frames; i++) {
    const t = i / FPS;
    let frame: Buffer;
    if (t < windowEnd) {
      frame = await view(frameAt(rec, line.source(t)), layout, shots && shotAt(shots, t));
    } else {
      const c = t - windowEnd;
      const chat = await view(frameAt(chatRec, chatFrom + Math.min(c, chatHold)), layout, null);
      frame = c < into ? mix(lastWindow, chat, ease(c / into)) : chat;
      if (c > chatHold) frame = mix(frame, first, ease((c - chatHold) / back));
    }
    await write(frame);
  }
  } catch (error) {
    ffmpeg.kill();
    throw error;
  }
  ffmpeg.stdin.end();
  await done;

  // Compressed by Sub20 itself: the engine's example, at the cut's own size, aimed at the size it must fit.
  const short = Math.min(ow, oh);
  const run = spawnSync("node", ["scripts/cargo.mjs", "run", "-q", "--release", "-p", "sub20-core", "--example", "compress", "--",
    "--mb", String(OUTPUT[layout].mb), "--short-side", String(short), "--out", outDir, "--json", lossless], { cwd: root, encoding: "utf8" });
  const line1 = run.stdout.trim().split("\n").filter((l) => l.startsWith("{")).at(-1);
  if (run.status !== 0 || !line1) throw new Error(`compress failed: ${run.stderr}${run.stdout}`);
  const report = JSON.parse(line1);
  if (report.error) throw new Error(`compress failed: ${report.error}`);
  const final = join(outDir, `demo-${n}-${layout}.mp4`);
  renameSync(report.result.output, final);
  console.log(`candidate ${n} ${layout}: ${total.toFixed(1)} s, ${(statSync(final).size / 1024).toFixed(0)} KiB, ${report.result.width}x${report.result.height}, ${report.result.encoder}`);
  return final;
}

/** The README's GIF from a wide cut: 880px wide (the README's width), 15 frames a second, its own palette. */
function gif(mp4: string, out: string) {
  const filter = "fps=15,scale=880:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle";
  const run = spawnSync("ffmpeg", ["-v", "error", "-y", "-i", mp4, "-filter_complex", filter, "-loop", "0", out], { encoding: "utf8" });
  if (run.status !== 0) throw new Error(run.stderr);
  console.log(`README GIF: ${(statSync(out).size / 1024).toFixed(0)} KiB`);
}

if (import.meta.main) {
  const [cap, out, ...rest] = process.argv.slice(2);
  if (!cap || !out) throw new Error("usage: node scripts/demo/cut.mts CAP OUT [--only 1,2,3] [--layouts wide,narrow] [--gif N]");
  const opt = (name: string) => { const i = rest.indexOf(name); return i >= 0 ? rest[i + 1] : undefined; };
  const only = (opt("--only") ?? "1,2,3").split(",").map(Number);
  const layouts = (opt("--layouts") ?? "wide,narrow").split(",") as Layout[];
  for (const n of only) for (const layout of layouts) await cut(cap, out, n, layout);
  const g = opt("--gif");
  if (g) gif(join(out, `demo-${g}-wide.mp4`), join(out, "demo.gif"));
}
