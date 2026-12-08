import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, describe, it } from "node:test";
// @ts-expect-error: a plain script.
import { check, MARKERS } from "./check-bundles.mjs";

const text = (name: "lite" | "mock" | "tauri") => `"${MARKERS[name].text}"`;

/** A fake project: the three backend sources and two builds holding the given markers. */
function project(dist: string[], web: string[]) {
  const root = mkdtempSync(join(tmpdir(), "sub20-bundles-"));
  const write = (path: string, body: string) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), body);
  };
  for (const { file, text } of Object.values(MARKERS) as { file: string; text: string }[]) write(file, `const x = "${text}"`);
  write("dist/assets/index-a.js", dist.join(";"));
  write("dist-web/assets/index-b.js", web.join(";"));
  return root;
}

describe("check-bundles", () => {
  const roots: string[] = [];
  const run = (dist: string[], web: string[]) => {
    const root = project(dist, web);
    roots.push(root);
    return check(root) as string[];
  };
  after(() => roots.forEach((root) => rmSync(root, { recursive: true, force: true })));

  it("passes builds that each carry only their own backend", () => {
    assert.deepEqual(run([text("tauri"), text("mock")], [text("lite")]), []);
  });

  it("fails a desktop build with Lite in it, or Lite with the mock or Tauri", () => {
    assert.deepEqual(run([text("tauri"), text("mock"), text("lite")], [text("lite"), text("mock"), text("tauri")]), [
      "dist/ carries lite code it should leave out.",
      "dist-web/ carries mock code it should leave out.",
      "dist-web/ carries tauri code it should leave out.",
    ]);
  });

  it("fails when a marker no longer reaches its own build", () => {
    assert.deepEqual(run([text("tauri")], []), ["dist/ has no mock code; is the marker still in it?", "dist-web/ has no lite code; is the marker still in it?"]);
  });
});
