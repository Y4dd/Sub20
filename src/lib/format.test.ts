// Small display helpers (`format.ts`).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { readFileSync } from "node:fs";
import { DISCORD_TIERS, NAME_TAIL, clock, discordTier, nameParts, parseClock, remaining, span } from "./format.ts";

describe("clock", () => {
  it("formats minutes and hours with rounded tenths", () => {
    assert.equal(clock(83.46), "1:23.5");
    assert.equal(clock(3725), "1:02:05.0");
    assert.equal(clock(83.96, false), "1:23");
  });

  it("carries rounded tenths into the next minute or hour", () => {
    assert.equal(clock(59.96), "1:00.0");
    assert.equal(clock(3599.96), "1:00:00.0");
  });

  it("displays zero for zero, negative and non-finite seconds", () => {
    assert.equal(clock(0), "0:00.0");
    assert.equal(clock(-1), "0:00.0");
    assert.equal(clock(NaN), "0:00.0");
    assert.equal(clock(Infinity, false), "0:00");
  });
});

describe("parseClock", () => {
  it("reads seconds and colon-separated times", () => {
    assert.equal(parseClock("90"), 90);
    assert.equal(parseClock(" 1:30 "), 90);
    assert.equal(parseClock("0:01:30.5"), 90.5);
    assert.equal(parseClock("0"), 0);
    assert.equal(parseClock("1:00"), 60);
    assert.equal(parseClock("1:00:00"), 3600);
  });

  it("rejects empty, malformed, negative and non-finite times", () => {
    for (const time of ["", "1::30", "1:2:3:4", "words", "-1", "1:-30", "NaN", "Infinity"]) {
      assert.equal(parseClock(time), null, `invalid time ${JSON.stringify(time)}`);
    }
  });
});

describe("span", () => {
  it("describes lengths in seconds, minutes and hours", () => {
    assert.equal(span(26.8), "26.8 s");
    assert.equal(span(72), "1 min 12 s");
    assert.equal(span(3840), "1 h 4 min");
  });

  it("formats zero and whole minutes or hours", () => {
    assert.equal(span(0), "0 s");
    assert.equal(span(60), "1 min");
    assert.equal(span(3600), "1 h");
  });
});

describe("remaining", () => {
  it("describes the final seconds and rounds estimates to five seconds", () => {
    assert.equal(remaining(0), "a few seconds left");
    assert.equal(remaining(4.9), "a few seconds left");
    assert.equal(remaining(5), "about 5 s left");
    assert.equal(remaining(62), "about 60 s left");
  });

  it("switches to minutes at 90 seconds and hours at one hour", () => {
    assert.equal(remaining(89), "about 90 s left");
    assert.equal(remaining(90), "about 2 min left");
    assert.equal(remaining(3600), "about 1 h left");
    assert.equal(remaining(4800), "about 1.3 h left");
  });
});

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
