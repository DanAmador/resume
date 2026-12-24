import { CatmullRomCurve3, TorusGeometry, TubeGeometry } from 'three/webgpu';
import { mix, range, vec } from '../math';
import type { AddPart, Assembly } from './assembly';
import { ball, gear, loft, plate, rod, type Surface } from './geometry';

/** The torso, tail to neck. The wings are laid over it. */
export const torso = loft([
  [-1.62, -.2, .13, .15],
  [-1.15, .02, .33, .34],
  [-.55, .3, .53, .52],
  [.05, .62, .62, .6],
  [.52, 1.0, .54, .53],
  [.82, 1.38, .4, .4],
  [1.0, 1.72, .31, .31],
]);

const RINGS = 10;
const PLATES_PER_RING = 8;

/** Overlapping scalloped plates. */
function addArmour(add: AddPart) {
  for (const ring of range(RINGS)) for (const j of range(PLATES_PER_RING)) {
    const u0 = ring / RINGS;
    const u1 = (ring + 1.12) / RINGS;
    const angle0 = (j + (ring % 2) * .5) / PLATES_PER_RING * Math.PI * 2 + .02;
    const angle1 = angle0 + Math.PI * 2 / PLATES_PER_RING - .04;
    const surface: Surface = (u, v) => {
      const scallop = .075 * (1 - (2 * v - 1) ** 2); // rounded trailing edge
      return torso.surface(mix(u0 - scallop, u1, u), mix(angle0, angle1, v), 1 + .075 * (1 - u));
    };
    const outward = surface(.5, .5).sub(torso.center((u0 + u1) / 2)).normalize();
    const explode = outward
      .multiplyScalar(1.15 + .25 * (ring % 2))
      .add(vec((ring / RINGS - .5) * 1.7, (ring / RINGS - .5) * .9));
    add(plate(surface, 7, 7, .022), 'shell', explode, { delay: .12 + .25 * (1 - ring / RINGS) });
  }
}

function addSkeleton(add: AddPart) {
  for (const i of range(13)) { // spine
    const u = .06 + i * .072;
    const vertebra = rod(torso.surface(u, 0, .55), torso.surface(u + .045, 0, .55), .055, .045, 10);
    add(vertebra, i % 2 ? 'steel' : 'brass', vec((u - .5) * 1.7, (u - .5) * .9 + .1), { delay: .4 });
  }
  for (const i of range(7)) { // ribs
    const u = .18 + i * .1;
    const hoop = new CatmullRomCurve3(range(28).map(k => torso.surface(u, k / 28 * Math.PI * 2, .84)), true);
    add(new TubeGeometry(hoop, 72, .017, 8, true), 'steel', vec((u - .5) * 2.3, (u - .5) * 1.25), { delay: .35 });
  }
}

function addHeart(add: AddPart) {
  const heart = vec(.12, .6);
  add(ball(heart, .2), 'hot', vec(0, .05), { delay: .5 });
  for (const i of range(5)) { // copper coil
    const loop = new TorusGeometry(.225, .02, 10, 48)
      .rotateY(Math.PI / 2)
      .rotateZ(.7)
      .translate(heart.x - .14 + i * .07, heart.y - .12 + i * .06, 0);
    add(loop, 'copper', vec(-.3 + i * .15, -.25 + i * .125), { delay: .5 });
  }
}

/** [x, y, radius, teeth, z] */
const GEARS: [number, number, number, number, number][] = [
  [-.38, .36, .2, 14, .17],
  [-.38, .36, .2, 14, -.17],
  [-.72, .2, .14, 10, .1],
  [.5, .98, .19, 13, .18],
  [.5, .98, .19, 13, -.18],
  [.3, .52, .12, 9, .27],
  [.3, .52, .12, 9, -.27],
];

function addGears(add: AddPart) {
  GEARS.forEach(([x, y, radius, teeth, z], i) => {
    const explode = vec(x * .55, (y - .6) * .6, Math.sign(z) * .55);
    add(gear(vec(x, y, z), radius, teeth, .05), i % 3 ? 'brass' : 'steel', explode, { delay: .42 });
  });
}

export function addBody({ add, startCommunity }: Assembly) {
  startCommunity('body');
  addArmour(add);
  startCommunity('skeleton');
  addSkeleton(add);
  startCommunity('drive');
  addHeart(add);
  addGears(add);
}
