import { SphereGeometry, TorusGeometry } from 'three/webgpu';
import { mix, range, vec } from '../math';
import { type AddPart, type Assembly, type Bone, NECK } from './assembly';
import { ball, gear, type Loft, loft, plate, type Surface } from './geometry';

const skull = loft([
  [.86, 1.6, .27, .27],
  [.98, 1.86, .38, .35],
  [1.24, 2.0, .39, .35],
  [1.48, 1.99, .27, .25],
  [1.62, 1.95, .17, .155],
]);

const upperBeak = loft([
  [1.5, 1.985, .17, .15],
  [1.78, 2.0, .155, .115],
  [2.1, 1.95, .1, .07],
  [2.4, 1.8, .012, .012],
]);

const lowerBeak = loft([
  [1.5, 1.93, .13, .135],
  [1.78, 1.915, .085, .1],
  [2.05, 1.875, .05, .06],
  [2.28, 1.8, .01, .01],
]);

function addSkull(add: AddPart) {
  for (const ring of range(5)) for (const j of range(6)) {
    const u0 = ring / 5;
    const u1 = (ring + 1.12) / 5;
    const angle0 = (j + (ring % 2) * .5) / 6 * Math.PI * 2 + .03;
    const angle1 = angle0 + Math.PI / 3 - .06;
    const surface: Surface = (u, v) => {
      const scallop = .1 * (1 - (2 * v - 1) ** 2);
      return skull.surface(mix(u0 - scallop, u1, u), mix(angle0, angle1, v), 1 + .06 * (1 - u));
    };
    const outward = surface(.5, .5).sub(skull.center((u0 + u1) / 2)).normalize();
    const explode = outward.multiplyScalar(.8).add(vec(.55 + ring * .17, .55));
    add(plate(surface, 7, 7, .018), 'shell', explode, { delay: .2 });
  }
}

function addBeak(add: AddPart) {
  /** Half a tube, centred on the given angle. */
  const half = (beak: Loft, angle: number) =>
    plate((u, v) => beak.surface(u, angle + (v - .5) * Math.PI), 18, 14, .02);
  add(half(upperBeak, 0), 'beak', vec(1.75, .75), { delay: .05 });
  add(half(lowerBeak, Math.PI), 'beak', vec(1.75, .2), { delay: .15, isJaw: true });
}

function addEye(add: AddPart, side: number) {
  const eye = vec(1.36, 2.05, side * .325);
  const raised = (k: number) => vec(eye.x + k * .02, eye.y, eye.z + side * k);
  const explode = (k: number) => vec(.95, .6, side * (.5 + k));
  const ring = (radius: number, tube: number, k: number) => {
    const { x, y, z } = raised(k);
    return new TorusGeometry(radius, tube, 14, 48).rotateY(side * .22).translate(x, y, z);
  };
  add(ring(.108, .024, 0), 'steel', explode(.35), { delay: .12 });
  add(ring(.078, .012, .022), 'brass', explode(.55), { delay: .09 });
  add(ball(raised(-.03), .088), 'glass', explode(.75), { delay: .06 });
  const glint = vec(eye.x + .03, eye.y + .02, eye.z + side * .05);
  add(ball(glint, .016), 'hot', explode(.95), { delay: .03 });
}

/** A half shell just larger than the eyeball. */
function addEyelid({ add, addBone }: Assembly, head: Bone, side: number): Bone {
  const eyeball = vec(1.36, 2.05, side * (.325 - .03));
  const bone = addBone(eyeball, head);
  const shell = new SphereGeometry(.096, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2)
    .rotateX(side * Math.PI / 2)
    .translate(eyeball.x, eyeball.y, eyeball.z);
  add(shell, 'shell', vec(.95, .6, side * 1.15), { bone, delay: .07, fixed: true });
  return bone;
}

export function addHead(assembly: Assembly): { bone: Bone; eyelids: Bone[] } {
  const { add: addPart, addBone } = assembly;
  const bone = addBone(NECK);
  const add: AddPart = (geometry, material, explode, options) => addPart(geometry, material, explode, { ...options, bone });
  addSkull(add);
  addBeak(add);
  addEye(add, 1);
  addEye(add, -1);
  const brain = vec(1.18, 1.93);
  add(ball(brain, .17), 'copper', vec(.85, .55), { delay: .4 });
  add(gear(brain, .25, 18, .035), 'brass', vec(.65, .45), { delay: .4 });
  return { bone, eyelids: [1, -1].map(side => addEyelid(assembly, bone, side)) };
}
