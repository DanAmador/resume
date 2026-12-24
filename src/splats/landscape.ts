import type { Color, Vector3 } from 'three/webgpu';
import { clamp, mix, type Random, range, vec } from '../math';
import { color, NO_PART, type Splat } from './cloud';
import { SIDES } from './depthSort';

// A stand-in for a real Camino capture: a waymarker on a dirt track.
// To use a capture, replace createLandscape() with a loader that returns the same splats.
// Units match the crow, whose feet are at y = -1.23.

const RADIUS_X = 3.7;
const RADIUS_Z = 3.3;
const GROUND_Y = -2.95;

const GRASS = ['#6f7d3a', '#8a9145', '#a39a4f', '#5d6f34', '#b5a45a'];
const DRY_GRASS = ['#cdbb6b', '#d8c778'];
const FLOWERS = ['#d6362b', '#f0c22e', '#f4efe2'];
const DIRT = ['#b99a72', '#a98a63', '#c9ad86', '#957a58'];
const ROCK = ['#8d8a83', '#a5a198', '#74726c', '#b7b2a6'];
const GRANITE = ['#a9a69c', '#bdb9ae', '#98958c', '#c9c5b9'];
const LEAVES = ['#3f5228', '#536730', '#6b7a37', '#334420'];
const BARK = '#5b4a38';
const TILE_BLUE = '#1d4f9c';

const groundY = (x: number, z: number) =>
  GROUND_Y
  + .16 * Math.sin(x * 1.1 + .6) * Math.cos(z * .9)
  + .1 * Math.sin(x * 2.3 - z * 1.7)
  + .055 * clamp(-z, 0, 4) ** 2;

/** x of the path's middle. */
const pathX = (z: number) => .95 + .75 * Math.sin(z * .75 + .5) - .18 * z;

/** The waymarker's worn top, in the landscape's own space. The crow's feet follow it. */
export const waymarkerTop = (x: number, z: number) =>
  -1.25 + .16 * z - .05 * x + .012 * Math.sin(x * 7 + 1) * Math.cos(z * 8);

/** The waymarker's yellow arrow, in tile coordinates from -1 to 1. */
const isArrow = (x: number, y: number) => {
  const shaft = Math.abs(y) < .15 && x > -.5 && x < .2;
  const tip = x > .08 && x < .58 && Math.abs(y) < (.58 - x) * 1.15;
  return shaft || tip;
};

/**
 * `count` is a budget that each feature takes a share of, not an exact total.
 * Random numbers are drawn in a fixed order, so reordering calls changes the scene.
 */
export function createLandscape(count: number, random: Random): Splat[] {
  const splats: Splat[] = [];

  const put = (position: Vector3, facing: Vector3, sizeU: number, sizeV: number, tint: Color, along?: Vector3) => {
    const normal = facing.clone().normalize();
    const direction = along ?? (Math.abs(normal.y) > .9 ? vec(1, 0) : vec(0, 1));
    const tangent = direction.clone().addScaledVector(normal, -direction.dot(normal)).normalize();
    splats.push({ position, normal, tangent, sizeU, sizeV, color: tint, part: NO_PART, sides: SIDES.open, random: random() });
  };
  const jitter = (value: string, amount = .12) => color(value).multiplyScalar(1 + (random() - .5) * 2 * amount);
  const pick = <T>(items: T[]) => items[Math.floor(random() * items.length)];
  const repeat = (share: number, each: () => void) => {
    for (let i = 0; i < count * share; i++) each();
  };

  function addGround() {
    repeat(.5, () => {
      const angle = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * 1.12;
      if (r > .86 && random() < (r - .86) * 3.6) return; // thins out at the rim, like the edge of a capture
      const x = Math.cos(angle) * r * RADIUS_X;
      const z = Math.sin(angle) * r * RADIUS_Z;
      const fromPath = Math.abs(x - pathX(z)) / (.36 - .03 * z);
      const onPath = fromPath + random() * .25 < 1;
      const e = .05;
      const normal = vec(groundY(x - e, z) - groundY(x + e, z), 2 * e, groundY(x, z - e) - groundY(x, z + e));
      put(
        vec(x, groundY(x, z) - (onPath ? .05 : 0), z), normal,
        mix(.03, .075, random()), mix(.025, .05, random()),
        jitter(pick(onPath ? DIRT : GRASS)),
      );
    });
  }

  function addGrass() {
    repeat(.17, () => {
      const angle = random() * Math.PI * 2;
      const r = Math.sqrt(random());
      const x = Math.cos(angle) * r * RADIUS_X;
      const z = Math.sin(angle) * r * RADIUS_Z;
      const fromPath = Math.abs(x - pathX(z)) / (.4 - .03 * z);
      if (fromPath < 1.05) return;
      const height = mix(.05, .15, random()) * (fromPath < 2 ? 1.35 : 1); // taller beside the path
      const lean = (random() - .5) * .5;
      put(
        vec(x, groundY(x, z) + height * .8, z), vec(random() - .5, .15, 1),
        height, .009,
        jitter(pick([...GRASS, ...DRY_GRASS]), .18), vec(lean, 1, lean),
      );
      if (random() < .035) {
        put(vec(x + lean * height, groundY(x, z) + height * 1.7, z), vec(0, .5, 1), .022, .022, jitter(pick(FLOWERS)));
      }
    });
  }

  /** The granite post the crow stands on, with a blue tile on its front. */
  function addWaymarker() {
    const halfWidth = .62, halfDepth = .58;
    const top = -1.235, bottom = GROUND_Y - .1;
    const height = top - bottom;
    const tileY = top - .52, tileHalfHeight = .3;
    const flare = (y: number) => 1 + .1 * (top - y) / height; // wider toward the ground
    const sides = [vec(0, 0, 1), vec(0, 0, -1), vec(1, 0), vec(-1, 0)];
    const topShare = 1.44, sideShare = 4 * height * 1.2;

    repeat(.13, () => {
      const face = random() * (sideShare + topShare);
      let position: Vector3, normal: Vector3;
      if (face < topShare) {
        const x = (random() * 2 - 1) * halfWidth, z = (random() * 2 - 1) * halfDepth;
        position = vec(x, waymarkerTop(x, z), z);
        normal = vec(.05, 1, -.16);
      } else {
        const side = Math.floor(random() * 4);
        const across = random() * 2 - 1;
        normal = sides[side];
        const edge = side < 2
          ? waymarkerTop(across * halfWidth, normal.z * halfDepth)
          : waymarkerTop(normal.x * halfWidth, across * halfDepth);
        const y = mix(bottom, edge, random());
        position = side < 2
          ? vec(across * halfWidth * flare(y), y, normal.z * halfDepth * flare(y))
          : vec(normal.x * halfWidth * flare(y), y, across * halfDepth * flare(y));
      }

      let tint = jitter(pick(GRANITE), .1);
      let sizeU = mix(.022, .045, random());
      let sizeV = sizeU * .8;
      if (normal.z > .5) {
        const x = position.x / halfWidth;
        const y = (position.y - tileY) / tileHalfHeight;
        if (Math.abs(x) < .72 && Math.abs(y) < 1.05) {
          tint = jitter(TILE_BLUE, .08);
          sizeU = .02;
          sizeV = .018;
          if (isArrow(x, y)) tint = jitter('#f5c21b', .05);
        }
      }
      put(position, normal, sizeU, sizeV, tint);
    });

    // a denser coat over the tile, so the arrow stays crisp
    repeat(.2, () => {
      const x = (random() * 2 - 1) * .72;
      const y = (random() * 2 - 1) * 1.05;
      const worldY = tileY + y * tileHalfHeight;
      put(
        vec(x * halfWidth, worldY, halfDepth * flare(worldY) + .012), vec(0, 0, 1),
        .012, .012, jitter(isArrow(x, y) ? '#f7c61d' : TILE_BLUE, .06),
      );
    });
  }

  /** Drystone, along the back. */
  function addWall() {
    for (const k of range(26)) {
      const x = -3.1 + k * .215 + (random() - .5) * .08;
      if (Math.abs(x - pathX(-1.9)) < .55) continue; // gap for the path
      const z = -1.9 + .25 * Math.sin(x);
      for (const course of range(2)) {
        const stone = vec(x + course * .1, groundY(x, z) + .1 + course * .17, z);
        const radiusX = mix(.1, .15, random());
        const rock = pick(ROCK);
        repeat(.0016, () => {
          const d = vec(random() - .5, random() - .5, random() - .5).normalize();
          put(vec(stone.x + d.x * radiusX, stone.y + d.y * .095, stone.z + d.z * .12), d, .032, .026, jitter(rock, .14));
        });
      }
    }
  }

  function addOak(x: number, z: number, height: number, radius: number) {
    const y = groundY(x, z);
    repeat(.004, () => { // trunk
      const angle = random() * 6.28;
      const t = random();
      put(
        vec(x + Math.cos(angle) * .05, y + t * height * .55, z + Math.sin(angle) * .05),
        vec(Math.cos(angle), 0, Math.sin(angle)), .05, .02, jitter(BARK), vec(0, 1),
      );
    });
    repeat(.034 * radius / .5, () => { // crown
      const d = vec(random() - .5, random() - .4, random() - .5).normalize();
      const bulge = .72 + .28 * Math.sin(d.x * 5 + x) * Math.cos(d.z * 6 + d.y * 4);
      const reach = radius * bulge;
      put(
        vec(x + d.x * reach, y + height * .72 + d.y * reach * .85, z + d.z * reach),
        d.clone().add(vec(random() - .5, random() - .5, random() - .5).multiplyScalar(.9)),
        mix(.03, .06, random()), mix(.02, .035, random()), jitter(pick(LEAVES), .2),
      );
    });
  }

  /** Stray splats in the air, as real captures have. */
  function addFloaters() {
    repeat(.004, () => {
      const angle = random() * 6.28;
      const r = mix(.7, 1.25, random());
      put(
        vec(Math.cos(angle) * r * RADIUS_X, GROUND_Y + random() * 2.4, Math.sin(angle) * r * RADIUS_Z),
        vec(random() - .5, random() - .5, 1),
        mix(.02, .09, random()), .018,
        jitter(pick([...GRASS, ...DIRT])), vec(random() - .5, random() - .5),
      );
    });
  }

  addGround();
  addGrass();
  addWaymarker();
  addWall();
  addOak(-2.75, -.95, 1.15, .5);
  addOak(-2.05, -2.55, 1.35, .55);
  addOak(2.75, -1.5, 1.3, .55);
  addOak(3.05, .2, .8, .36);
  addFloaters();
  return splats;
}
