import { Vector3 } from 'three/webgpu';

export const vec = (x: number, y: number, z = 0) => new Vector3(x, y, z);
export const clamp = (x: number, min = 0, max = 1) => Math.min(max, Math.max(min, x));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => t * t * (3 - 2 * t);
export const range = (count: number) => Array.from({ length: count }, (_, i) => i);

/** Returns the next number in [0, 1). */
export type Random = () => number;

/** Seeded, so every visitor gets the same crow and landscape. */
export function createRandom(seed: number): Random {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
