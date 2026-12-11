import assert from "node:assert/strict";
import { test } from "node:test";
import { snapStart } from "./keyframes.ts";

const keyframes = [0, 2, 4, 6];

test("cuts start at the previous keyframe or exactly on the requested one", () => {
  assert.equal(snapStart(keyframes, 3.9), 2);
  assert.equal(snapStart(keyframes, 4), 4);
  assert.equal(snapStart(keyframes, 0.7), 0);
});

test("a keyframe reported a fraction of a millisecond late still counts", () => {
  assert.equal(snapStart(keyframes, 3.9995), 4);
});

test("a cut keeps the requested start when no keyframes are available", () => {
  assert.equal(snapStart([], 3.3), 3.3);
});
