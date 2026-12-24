import { range } from '../math';

/** How a crop circle treats one stalk. */
export interface Lay {
  /** Flattened or left standing. */
  down: boolean;
  /** The direction it falls, in radians from +x toward +z. */
  angle: number;
}

/** A formation, in coordinates where the field is a disc of radius 1. */
export type Formation = (x: number, z: number) => Lay;

const STANDING: Lay = { down: false, angle: 0 };
const TURN = Math.PI * 2;

/** Stalks swirl around the middle of whatever circle they are in, as they do in real ones. */
const swirl = (x: number, z: number, cx = 0, cz = 0, inward = .35): Lay =>
  ({ down: true, angle: Math.atan2(z - cz, x - cx) + Math.PI / 2 + inward });

/** Six arms of circles curling out from the middle, after the one on Milk Hill. */
const galaxy: Formation = (() => {
  const circles = [{ x: 0, z: 0, r: .1 }];
  for (const arm of range(6)) for (const i of range(11)) {
    const t = (i + 1) / 11;
    const angle = arm / 6 * TURN + t * 2.1;
    const reach = .1 + .76 * t;
    const r = .019 + .053 * Math.sin(Math.PI * Math.min(1, t * 1.02)) ** .8;
    circles.push({ x: Math.cos(angle) * reach, z: Math.sin(angle) * reach, r });
    if (i < 3 || i > 8) continue;
    for (const side of [-1, 1]) { // small ones beside the arm
      const out = reach + side * (r + .034);
      circles.push({ x: Math.cos(angle + side * .06) * out, z: Math.sin(angle + side * .06) * out, r: .022 });
    }
  }
  return (x, z) => {
    const circle = circles.find(c => Math.hypot(x - c.x, z - c.z) < c.r);
    return circle ? swirl(x, z, circle.x, circle.z) : STANDING;
  };
})();

/** Seven overlapping rings inside a double border. */
const flower: Formation = (() => {
  const centers = [[0, 0], ...range(6).map(i => [Math.cos(i / 6 * TURN) * .36, Math.sin(i / 6 * TURN) * .36])];
  return (x, z) => {
    const r = Math.hypot(x, z);
    if (Math.abs(r - .84) < .035 || Math.abs(r - .755) < .014) return swirl(x, z, 0, 0, 0);
    for (const [cx, cz] of centers) {
      if (Math.abs(Math.hypot(x - cx, z - cz) - .36) < .026) return swirl(x, z, cx, cz, 0);
    }
    return STANDING;
  };
})();

/** You know who. Its eyes are left standing. */
const visitor: Formation = (x, z) => {
  const r = Math.hypot(x, z);
  if (Math.abs(r - .84) < .035) return swirl(x, z, 0, 0, 0);
  const y = -z + .02; // up, as seen by the viewer
  const halfWidth = y > .12
    ? .46 * Math.sqrt(Math.max(0, 1 - ((y - .12) / .5) ** 2))
    : .46 * Math.max(0, 1 - ((.12 - y) / .78) ** 1.7);
  if (Math.abs(x) > halfWidth || y < -.62) return STANDING;
  const along = Math.abs(x) - .215, up = y - .04;
  const u = along * .82 + up * .57, v = -along * .57 + up * .82;
  if ((u / .19) ** 2 + (v / .1) ** 2 < 1) return STANDING;
  if (Math.abs(y + .42) < .014 && Math.abs(x) < .08) return STANDING;
  return swirl(x, z, 0, 0, 0);
};

/** Crescents and satellites around a ring. */
const orbits: Formation = (x, z) => {
  const r = Math.hypot(x, z);
  if (r < .17 || Math.abs(r - .26) < .025) return swirl(x, z);
  const spoke = Math.round(Math.atan2(z, x) / TURN * 5);
  const angle = spoke / 5 * TURN;
  const cx = Math.cos(angle), cz = Math.sin(angle);
  const crescent = Math.hypot(x - cx * .52, z - cz * .52) < .2 && Math.hypot(x - cx * .6, z - cz * .6) > .155;
  if (crescent) return swirl(x, z, cx * .52, cz * .52, 0);
  if (Math.hypot(x - cx * .6, z - cz * .6) < .075) return swirl(x, z, cx * .6, cz * .6);
  const between = (Math.floor(Math.atan2(z, x) / TURN * 5) + .5) / 5 * TURN;
  for (const [reach, size] of [[.44, .05], [.6, .036], [.72, .026], [.81, .018]]) {
    const px = Math.cos(between) * reach, pz = Math.sin(between) * reach;
    if (Math.hypot(x - px, z - pz) < size) return swirl(x, z, px, pz);
  }
  return Math.abs(r - .9) < .016 ? swirl(x, z, 0, 0, 0) : STANDING;
};

/** Four at most: field.ts packs one per vector component. */
export const FORMATIONS: Formation[] = [galaxy, visitor, flower, orbits];
