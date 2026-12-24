import { CatmullRomCurve3, TubeGeometry } from 'three';
import { range, vec } from '../math';
import type { AddPart } from './assembly';
import { ball, loft, plate, rod } from './geometry';

/** [angle around the foot, length]: three toes forward, one back. */
const TOES: [number, number][] = [[-.42, .4], [0, .47], [.42, .4], [Math.PI, .33]];

function addLeg(add: AddPart, side: number) {
  const z = side * .27;
  const hip = vec(-.12, .28, z);
  const knee = vec(.02, -.2, z);
  const ankle = vec(-.2, -.47, z);
  const foot = vec(-.02, -1.16, z);

  const thigh = loft([
    [-.2, .4, .31, .23],
    [-.12, .02, .27, .21],
    [.02, -.26, .09, .085],
  ]);
  for (const j of range(4)) {
    const explode = vec(Math.cos(j * 1.57 + .8) * .45 - .1, -.65, side * (.8 + .25 * (j % 2)));
    add(plate((u, v) => thigh.surface(u, (j + v * .94) * Math.PI / 2), 9, 7, .018), 'shell', explode, { delay: .25 });
  }

  const down = (y: number, spread = 1) => vec(-.05, y, side * .75 * spread);
  add(rod(hip, knee, .04), 'steel', down(-.75), { delay: .38 });
  add(ball(knee, .066), 'brass', down(-.85), { delay: .36 });
  add(rod(knee, ankle, .036), 'steel', down(-.95), { delay: .33 });
  add(ball(ankle, .056), 'brass', down(-1.02), { delay: .3 });
  add(rod(ankle, foot, .03, .034), 'beak', down(-1.12), { delay: .27 });
  add(rod(vec(-.12, -.52, z), vec(0, -.98, z), .012), 'copper', down(-1.12, 1.4), { delay: .24 }); // tendon
  add(ball(foot, .056), 'steel', down(-1.2), { delay: .2 });

  for (const [angle, length] of TOES) {
    const along = (k: number, y: number) =>
      vec(foot.x + Math.cos(angle) * length * k, y, z + Math.sin(angle) * length * k);
    const explode = (distance: number) =>
      vec(Math.cos(angle) * distance, -1.3, side * .75 + Math.sin(angle) * distance);
    const toe = new CatmullRomCurve3([foot, along(.4, -1.13), along(.75, -1.2), along(1, -1.195)]);
    add(new TubeGeometry(toe, 14, .03, 10), 'beak', explode(.35), { delay: .14 });
    add(rod(along(.97, -1.185), along(1.27, -1.232), .026, .003, 10), 'steel', explode(.6), { delay: .1 }); // claw
  }
}

export function addLegs(add: AddPart) {
  addLeg(add, 1);
  addLeg(add, -1);
}
