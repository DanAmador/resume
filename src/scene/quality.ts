import type { WebGPURenderer } from 'three/webgpu';
import { isSmallScreen } from '../dom';
import { pixelRatio } from '../screenOutput';

/** Sharpness steps, in canvas pixels per CSS pixel. */
const STEPS = [2, 1.7, 1.4, 1.2, 1].filter(ratio => ratio <= Math.max(1, devicePixelRatio));
const SLOW_MS = 21; // below about 48 frames a second
const SAMPLE = 45; // frames
const PATIENCE_MS = 15000;

/** Lowers the resolution until the page runs smoothly. Goes back up when that turns out not to help. */
export function createQuality(renderer: WebGPURenderer, onChange: () => void) {
  let step = isSmallScreen ? Math.min(1, STEPS.length - 1) : 0;
  let last = 0, total = 0, count = 0;
  let before = 0; // frame time before the last step down, or 0
  let quietUntil = 0;

  function apply() {
    pixelRatio.value = STEPS[step];
    renderer.setPixelRatio(STEPS[step]);
    onChange();
  }
  apply();

  return {
    /** Call every frame. */
    watch(now: number) {
      const took = now - last;
      last = now;
      if (now < quietUntil || took > 250) return; // a hidden tab, or a shader being built
      total += took;
      if (++count < SAMPLE) return;
      const average = total / count;
      total = count = 0;
      if (before && average > before * .93) { // it's something else, such as a battery saver's 30 frames a second
        step--;
        before = 0;
        quietUntil = now + PATIENCE_MS;
        apply();
      } else if (average > SLOW_MS && step < STEPS.length - 1) {
        before = average;
        step++;
        quietUntil = now + 300;
        apply();
      } else before = 0;
    },
  };
}
