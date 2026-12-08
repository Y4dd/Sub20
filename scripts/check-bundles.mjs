// Checks that each build carries only its own backend (vite.config.ts's alias): the desktop
// build (dist/) has no Lite code, and Lite (dist-web/) has neither the mock nor Tauri's.
// Build both first: `npm run build` (or `npx tauri build`) and `npm run build:web`.
// Usage: node scripts/check-bundles.mjs
//
// Minifying renames `webBackend` and `mockBackend`, so it looks for a string each backend's
// source holds instead, and checks that string does reach the build that should have it.

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

/** A string literal only that backend's code contains, and the file it comes from. */
export const MARKERS = {
  lite: { file: "src/lib/web/backend.ts", text: "_browsercpu" },
  mock: { file: "src/lib/mock.ts", text: "harbour-drone-take3.mov" },
  tauri: { file: "src/lib/tauri.ts", text: "download_ffmpeg" },
};

export const BUILDS = {
  dist: { has: ["tauri", "mock"], lacks: ["lite"] },
  "dist-web": { has: ["lite"], lacks: ["mock", "tauri"] },
};

/** What is wrong with the builds under `root`; empty when nothing is. */
export function check(root) {
  const problems = [];
  for (const [name, { file, text }] of Object.entries(MARKERS)) {
    if (!readFileSync(join(root, file), "utf8").includes(text)) problems.push(`${file} no longer holds "${text}": pick another marker for ${name}.`);
  }
  for (const [dir, { has, lacks }] of Object.entries(BUILDS)) {
    const assets = join(root, dir, "assets");
    if (!existsSync(assets)) {
      problems.push(`${dir}/ isn't built.`);
      continue;
    }
    const code = readdirSync(assets)
      .filter((f) => f.endsWith(".js"))
      .map((f) => readFileSync(join(assets, f), "utf8"))
      .join("\n");
    for (const name of has) if (!code.includes(MARKERS[name].text)) problems.push(`${dir}/ has no ${name} code; is the marker still in it?`);
    for (const name of lacks) if (code.includes(MARKERS[name].text)) problems.push(`${dir}/ carries ${name} code it should leave out.`);
  }
  return problems;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const problems = check(process.cwd());
  for (const problem of problems) console.error(problem);
  if (problems.length) process.exit(1);
  console.log("Each build carries only its own backend.");
}
