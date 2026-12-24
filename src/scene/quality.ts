import type { WebGPURenderer } from 'three/webgpu';
import { isSmallScreen } from '../dom';
import { pixelRatio } from '../screenOutput';

/** Sharpness steps, in canvas pixels per CSS pixel. */
const STEPS = [2, 1.5, 1.25, 1].filter(ratio => ratio <= Math.max(1, devicePixelRatio));
const SLOW_MS = 21; // below about 48 frames a second
const VERY_SLOW_MS = 40;
const SAMPLE_MS = 700;
const PATIENCE_MS = 15000;

/** Lowers the resolution until the page runs smoothly. Goes back up when that turns out not to help. */
export function createQuality(renderer: WebGPURenderer, onChange: () => void) {
  let step = isSmallScreen ? Math.min(1, STEPS.length - 1) : 0;
  let last = 0, total = 0, count = 0;
  let before: { average: number; step: number } | null = null; // the last change
  let quietUntil = 0;

  function apply(next: number) {
    step = next;
    pixelRatio.value = STEPS[step];
    renderer.setPixelRatio(STEPS[step]);
    onChange();
  }
  apply(step);

  return {
    /** Call every frame. */
    watch(now: number) {
      const took = now - last;
      last = now;
      if (now < quietUntil || took > 1000) return; // a hidden tab
      total += took;
      count++;
      if (total < SAMPLE_MS || count < 5) return;
      const average = total / count;
      total = count = 0;
      if (before && average > before.average * .93) { // it's something else, such as a battery saver's 30 frames a second
        apply(before.step);
        before = null;
        quietUntil = now + PATIENCE_MS;
      } else if (average > SLOW_MS && step < STEPS.length - 1) {
        before = { average, step };
        apply(average > VERY_SLOW_MS ? STEPS.length - 1 : step + 1);
        quietUntil = now + 300;
      } else before = null;
    },
  };
}
