import { clamp, range, vec } from '../math';
import type { AddPart } from './assembly';
import { plate, type Surface } from './geometry';

/** A fan of nine feathers. */
export function addTail(add: AddPart) {
  for (const i of range(9)) {
    const k = i - 4; // 0 is the middle feather
    const distance = Math.abs(k);
    const yaw = k * .052;
    const length = 1.28 - distance * .045;
    const surface: Surface = (u, v) => {
      const across = 2 * v - 1;
      const halfWidth = .1 * Math.pow(clamp(u * 4 + .35), .5) * Math.sqrt(Math.max(.0004, 1 - Math.pow(u, 7)));
      return vec(
        -1.32 - Math.cos(yaw) * length * u,
        -.06 - .42 * length * u - .014 * distance + .018 * (1 - across * across),
        Math.sin(yaw) * length * u + k * .018 + halfWidth * across,
      );
    };
    const explode = vec(-1.35 - .1 * distance, -.35 - .06 * distance, k * .4);
    add(plate(surface, 14, 6, .012), 'feather', explode, { delay: .1 + .02 * distance });
  }
}
