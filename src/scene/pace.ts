import { clamp } from '../math';

// Easing that moves a share of the way each frame would crawl on a slow phone. This makes it depend on time.

let last = 0;
/** Sixtieths of a second since the last frame. */
let ticks = 1;

/** Call at the start of a frame. */
export function setTime(time: number) {
  ticks = clamp((time - last) * 60, 0, 12);
  last = time;
}

/** How far to ease this frame, given how far it would go in a sixtieth of a second. */
export const share = (perTick: number) => 1 - (1 - perTick) ** ticks;
/** What is left after this frame of something that keeps this much in a sixtieth of a second. */
export const decay = (perTick: number) => perTick ** ticks;
export const ticksPassed = () => ticks;
