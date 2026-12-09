// Small display helpers (`format.ts`).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { DISCORD_TIERS, NAME_TAIL, discordTier, nameParts } from "./format.ts";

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

describe("Discord's tiers", () => {
  it("name the limits Discord sets: a server boost gives 100 MB, nothing gives 500", () => {
    assert.equal(discordTier(20), "Free");
    assert.equal(discordTier(50), "Nitro Basic");
    assert.equal(discordTier(100), "Server boost");
    assert.equal(discordTier(1024), "Nitro");
    assert.equal(discordTier(500), null);
  });

  it("are the sizes the engine offers, so the picker names every preset", () => {
    const rust = readFileSync(new URL("../../crates/core/src/settings.rs", import.meta.url), "utf8");
    const sizes = /pub const DISCORD_SIZES: \[f64; 4\] = \[([^\]]+)\]/.exec(rust)?.[1].split(",").map(Number);
    assert.deepEqual(sizes, Object.keys(DISCORD_TIERS).map(Number));
  });
});
