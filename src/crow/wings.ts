import type { Vector3 } from 'three/webgpu';
import { clamp, mix, range, vec } from '../math';
import type { AddPart, Assembly } from './assembly';
import { torso } from './body';
import { ball, plate, rod, type Surface } from './geometry';
import type { MaterialName } from './materials';

/** The torso's u at a given x, by bisection. */
function torsoAt(x: number): number {
  let low = 0, high = 1;
  for (let k = 0; k < 16; k++) {
    const middle = (low + high) / 2;
    if (torso.center(middle).x < x) low = middle; else high = middle;
  }
  return low;
}

// Torso profile sampled along x, continued past the tail so long feathers have something to lie on.
const PROFILE_START = -2.6;
const PROFILE_STEP = .02;
const TAIL_END = -1.62;
const profile = range(181).map(i => {
  const x = PROFILE_START + i * PROFILE_STEP;
  const u = torsoAt(x);
  const radii = torso.radii(u);
  return {
    y: x < TAIL_END ? -.2 + (x - TAIL_END) * .36 : torso.center(u).y,
    vertical: Math.max(radii.x, .2),
    side: Math.max(radii.y, .17),
  };
});

/** How far out the torso's side is at (x, y). */
function sideDepth(x: number, y: number): number {
  const position = clamp((x - PROFILE_START) / PROFILE_STEP, 0, 179.99);
  const i = Math.floor(position);
  const t = position - i;
  const a = profile[i], b = profile[i + 1];
  const height = (y - mix(a.y, b.y, t)) / (mix(a.vertical, b.vertical, t) * 1.32);
  return mix(a.side, b.side, t) * Math.sqrt(Math.max(.12, 1 - height * height)) + .075;
}

interface Feather {
  /** 1 for the crow's left side, -1 for its right. */
  side: number;
  x: number;
  y: number;
  length: number;
  width: number;
  angle: number;
  /** Distance above the torso, so rows overlap. */
  layer: number;
  material: MaterialName;
  explode: Vector3;
  delay: number;
}

function addFeather(add: AddPart, f: Feather) {
  const cos = Math.cos(f.angle), sin = Math.sin(f.angle);
  const surface: Surface = (u, v) => {
    const halfWidth = f.width * Math.pow(clamp(u * 5 + .25), .5) * Math.sqrt(Math.max(.0004, 1 - Math.pow(u, 5)));
    const across = 2 * v - 1;
    const x = f.x - cos * f.length * u - sin * halfWidth * across;
    const y = f.y - sin * f.length * u + cos * halfWidth * across;
    return vec(x, y, f.side * (sideDepth(x, y) + f.layer + .03 * (1 - across * across) - .012 * u));
  };
  add(plate(surface, 16, 6, .012 * f.side), f.material, f.explode, { delay: f.delay });
}

/** Calls back with t from 0 to 1 along the row, and the index. */
function row(count: number, each: (t: number, i: number) => void) {
  for (const i of range(count)) each(i / (count - 1), i);
}

function addWing(add: AddPart, side: number) {
  row(9, (t, i) => addFeather(add, { // primaries
    side, x: mix(.1, -.42, t), y: mix(.22, .5, t),
    length: mix(2.35, 1.35, t), width: .095, angle: mix(.36, .44, t), layer: .012 + .012 * i,
    material: 'feather', explode: vec(-1.0 + t * .5, -.95 + t * 1.15, side * (1.0 + .16 * i)), delay: .1 + .1 * t,
  }));
  row(8, (t, i) => addFeather(add, { // secondaries
    side, x: mix(.32, -.02, t), y: mix(.32, .92, t),
    length: mix(1.35, 1.15, t), width: .115, angle: mix(.42, .6, t), layer: .11 + .008 * i,
    material: 'feather', explode: vec(-.35, -.55 + t * 1.5, side * (1.75 + .1 * i)), delay: .06 + .1 * t,
  }));
  row(7, (t, i) => addFeather(add, { // coverts
    side, x: mix(.5, .22, t), y: mix(.5, 1.08, t),
    length: .78, width: .1, angle: mix(.5, .7, t), layer: .17 + .006 * i,
    material: 'shell', explode: vec(.35, -.35 + t * 1.4, side * (2.3 + .08 * i)), delay: .03 + .08 * t,
  }));
  row(6, (t, i) => addFeather(add, { // shoulder
    side, x: mix(.66, .44, t), y: mix(.72, 1.2, t),
    length: .5, width: .092, angle: mix(.58, .8, t), layer: .21 + .006 * i,
    material: 'shell', explode: vec(.95, -.1 + t * 1.25, side * (2.7 + .08 * i)), delay: .08 * t,
  }));

  // the arm underneath
  const shoulder = vec(.52, .95, side * .5);
  const elbow = vec(-.25, .62, side * .62);
  const wrist = vec(-.95, .3, side * .42);
  add(rod(shoulder, elbow, .035), 'steel', vec(.3, .1, side * .95), { delay: .3 });
  add(rod(elbow, wrist, .028), 'steel', vec(-.2, -.05, side * .95), { delay: .3 });
  for (const [joint, radius] of [[shoulder, .075], [elbow, .06], [wrist, .045]] as const) {
    add(ball(joint, radius), 'brass', vec(joint.x * .4, (joint.y - .6) * .3, side * .95), { delay: .32 });
  }
}

export function addWings({ add, startCommunity }: Assembly) {
  startCommunity('rightWing');
  addWing(add, 1);
  startCommunity('leftWing');
  addWing(add, -1);
}
