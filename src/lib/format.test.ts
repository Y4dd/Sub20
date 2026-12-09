// Small display helpers (`format.ts`).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NAME_TAIL, nameParts } from "./format.ts";

describe("nameParts", () => {
  it("keeps the end of a long name, where recorders put the date", () => {
    const name = "Counter-strike 2 2026.11.20 - 18.04.31.02.DVR.mp4";
    const [head, tail] = nameParts(name);
    assert.equal(head + tail, name);
    assert.equal(tail.length, NAME_TAIL);
    assert.equal(tail, "DVR.mp4");
  });

  it("splits a short name no further than its middle", () => {
    assert.deepEqual(nameParts("clip.mp4"), ["clip", ".mp4"]);
    assert.deepEqual(nameParts("a"), ["a", ""]);
    assert.deepEqual(nameParts(""), ["", ""]);
    assert.deepEqual(nameParts("🎮🎮🎮🎮"), ["🎮🎮", "🎮🎮"], "by character, not UTF-16 unit");
  });
});
