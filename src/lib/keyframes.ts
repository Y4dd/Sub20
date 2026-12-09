/** Snap the start of a cut back to a keyframe. Without keyframes, keep the
 *  requested time at or above zero. The tests cover the same cases as
 *  `sub20_core::cut::snap_start`. */
export function snapStart(keyframes: number[], time: number): number {
  if (!keyframes.length) return Math.max(0, time);
  return keyframes.reduce((best, k) => (k <= time + 0.001 && k > best ? k : best), 0);
}
