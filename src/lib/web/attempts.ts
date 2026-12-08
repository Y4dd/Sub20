// The part of Sub20 Lite's encode that decides rather than encodes: the size
// the GPU takes, and how many times to encode before a result fits. It has no
// Mediabunny or browser in it, so `node --test` runs it (`attempts.test.ts`);
// `fit.ts` hands it the real encoder, planner and GPU question.

import type { Codec, MediaInfo, Plan } from "../types";
import type { Planner } from "./planner";
import { LADDER, scaled } from "./gpu.ts";

export interface Attempt {
  videoKbps: number;
  bytes: number;
  seconds: number;
}

/** One attempt's file, and how to delete it. */
export interface Made {
  blob: { size: number };
  drop: () => Promise<void>;
}

/** Whether the GPU encodes `codec` at this size, bitrate and frame rate (`gpuTakes` in `gpu.ts`). */
export type GpuTakes = (codec: Codec, width: number, height: number, kbps: number, fps: number) => Promise<boolean>;

/** A retry that shrinks the file by less than this means the encoder is at its floor (as in `crates/core/src/engine.rs`). */
const FLOOR_SHRINK = 0.95;

/**
 * The plan at the largest size the GPU can take, at the same frame rate.
 * The backend plans within what the GPU takes (`gpu.ts`), so this changes
 * nothing then; it is the safety net for a GPU that refuses the exact
 * bitrate, or a plan made without asking.
 */
export async function onTheGpu(
  source: MediaInfo,
  plan: Plan,
  fps: number,
  codec: Codec,
  gpuTakes: GpuTakes,
): Promise<{ plan: Plan; note: string | null } | null> {
  if (await gpuTakes(codec, plan.width, plan.height, plan.videoKbps, fps)) return { plan, note: null };
  const asked = Math.min(plan.width, plan.height);
  for (const side of LADDER.filter((s) => s < asked)) {
    const { width, height } = scaled(source, side);
    if (await gpuTakes(codec, width, height, plan.videoKbps, fps)) {
      return {
        plan: { ...plan, width, height, scaled: true },
        note: `Scaled to ${side}p: this GPU can't encode ${asked}p at ${Math.round(fps)} fps.`,
      };
    }
  }
  return null;
}

export interface Tries<M extends Made> {
  /** The plan's video bitrate, where the first attempt starts. */
  videoKbps: number;
  /** The limit in bytes; `Infinity` when there is none. */
  target: number;
  duration: number;
  planner: Pick<Planner, "lowerBitrate" | "sizeRetries">;
  /** Encodes once at `videoKbps`; attempts count from 0. */
  encode: (attempt: number, videoKbps: number) => Promise<M>;
  /** An attempt came out over and the next one starts at `videoKbps`. */
  onRetry?: (attempt: number, overPercent: number, videoKbps: number) => void;
  signal?: AbortSignal;
}

export interface Tried<M extends Made> {
  /** The last attempt's file, whether or not it fits; the caller drops it when it isn't kept. */
  made: M;
  attempts: Attempt[];
  under: boolean;
  notes: string[];
}

/**
 * Encodes until the result fits, the same rule as the desktop engine: each
 * over-limit attempt is encoded again at `lowerBitrate`, up to `sizeRetries`
 * times, and stops early when a retry barely shrinks the file.
 */
export async function tryToFit<M extends Made>(tries: Tries<M>): Promise<Tried<M>> {
  const { target, duration, planner, encode, onRetry, signal } = tries;
  const attempts: Attempt[] = [];
  const notes: string[] = [];
  let videoKbps = tries.videoKbps;
  let made: M | null = null;
  try {
    for (let n = 0; n <= planner.sizeRetries; n++) {
      signal?.throwIfAborted();
      const began = performance.now();
      const over: M | null = made;
      made = await encode(n, videoKbps);
      // An attempt that came out over is never kept.
      await over?.drop();
      const size = made.blob.size;
      attempts.push({ videoKbps, bytes: size, seconds: (performance.now() - began) / 1000 });
      if (size <= target) break;
      const previous = attempts[attempts.length - 2];
      if (previous && size > previous.bytes * FLOOR_SHRINK) {
        notes.push(`The encoder won't go below ${Math.round((size * 8) / 1000 / duration)} kbps here.`);
        break;
      }
      if (n === planner.sizeRetries) break;
      videoKbps = planner.lowerBitrate(videoKbps, size, target, duration);
      onRetry?.(n + 1, (size / target - 1) * 100, videoKbps);
    }
  } catch (error) {
    // Canceled or failed: the last finished attempt was over, so it goes too.
    await made?.drop();
    throw error;
  }
  return { made: made!, attempts, under: made!.blob.size <= target, notes };
}
