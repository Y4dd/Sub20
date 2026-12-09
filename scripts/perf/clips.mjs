// Makes the clips the performance scripts measure with (P1-T2), with the FFmpeg on PATH:
// game.mp4, a 60 s 1080p60 clip with moving noise (harder to compress than a real recording) and a
// tone, and drop/clip-001.mp4 … clip-200.mp4, copies of one 10 s 720p30 clip, for the 30- and
// 200-video drops. Nothing is downloaded.
//
//   node scripts/perf/clips.mjs [DIR]        (default %LOCALAPPDATA%\sub20-perf\clips)
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export const CLIPS = process.argv[2] ?? join(process.env.LOCALAPPDATA ?? "/tmp", "sub20-perf", "clips");

function ffmpeg(args) {
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { stdio: "inherit" });
}

mkdirSync(join(CLIPS, "drop"), { recursive: true });
const game = join(CLIPS, "game.mp4");
if (!existsSync(game)) {
  ffmpeg([
    "-f", "lavfi", "-i", "testsrc2=size=1920x1080:rate=60:duration=60,noise=alls=12:allf=t+u",
    "-f", "lavfi", "-i", "sine=frequency=440:sample_rate=48000:duration=60",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-pix_fmt", "yuv420p", "-g", "120",
    "-c:a", "aac", "-b:a", "160k", "-shortest", game,
  ]);
}
const one = join(CLIPS, "one.mp4");
if (!existsSync(one)) {
  ffmpeg([
    "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=10",
    "-f", "lavfi", "-i", "sine=frequency=220:sample_rate=48000:duration=10",
    "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", one,
  ]);
}
for (let n = 1; n <= 200; n++) {
  const copy = join(CLIPS, "drop", `clip-${String(n).padStart(3, "0")}.mp4`);
  if (!existsSync(copy)) copyFileSync(one, copy);
}
console.log(CLIPS);
