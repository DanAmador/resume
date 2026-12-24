import { type Mesh, type Object3D, type Raycaster, type Vector3 } from 'three/webgpu';
import type { Crow } from '../crow/assembly';
import { createOutline, inked, setSplatter, SPLATTERS, splattersUsed } from '../crow/ink';
import { prefersReducedMotion } from '../dom';
import { clamp, vec } from '../math';

const LAND_SECONDS = .45;

/** What it has been through before the visitor arrives: [x, y, z, radius]. */
const FIRST: [number, number, number, number][] = [
  // red, blue, yellow, green, and round again
  [.6, .75, .1, .42], [-.45, .6, .62, .44], [1.35, 2.3, .1, .34], [-.05, .1, .2, .36],
  [-1.2, .1, .4, .36], [.95, 1.6, .3, .3], [.35, 1.05, .6, .34], [-1.9, -.3, .1, .4],
  [-.4, .65, -.62, .44], [-1.6, -.1, -.35, .34], [-1.1, .15, -.5, .34], [.4, 1.05, -.58, .36],
  [2.25, 1.9, 0, .32],
];

/** Shoots past 1 and settles, like something wet hitting a wall. */
const splat = (t: number) => t >= 1 ? 1 : 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

/** The Mis-Wired chapter: ink outlines, and paint that every click adds to. */
export async function createPaint({ parts, addOutline }: Crow, stand: Object3D) {
  const skins = parts.filter(part => part.isSkin);
  const partOf = new Map<Object3D, (typeof parts)[number]>(skins.map(part => [part.mesh, part]));
  const outlines: Mesh[] = [await addOutline()];
  const standMeshes: Mesh[] = [];
  stand.traverse(o => { if (o.userData.outlined) standMeshes.push(o as Mesh); });
  outlines.push(...standMeshes.map(createOutline));

  const landed: { at: Vector3; radius: number; time: number | null }[] =
    FIRST.map(([x, y, z, radius]) => ({ at: vec(x, y, z), radius, time: null }));
  let next = FIRST.length;

  return {
    /** The lens leaves these out. */
    outlines,

    /** Lands where the ray hits the crow, or somewhere on it after a miss. */
    throw(time: number, raycaster: Raycaster) {
      const hit = raycaster.intersectObjects(skins.map(part => part.mesh), false)[0];
      const part = hit ? partOf.get(hit.object)! : skins[Math.floor(Math.random() * skins.length)];
      const at = part.center.clone();
      if (hit) at.add(part.mesh.worldToLocal(hit.point.clone()));
      landed[next % SPLATTERS] = { at, radius: .28 + Math.random() * .2, time };
      next++;
    },

    /** `amount` is 0 to 1. */
    update(time: number, amount: number) {
      inked.value = amount;
      splattersUsed.value = Math.min(next, SPLATTERS);
      for (const outline of outlines) outline.visible = amount > .05;
      if (!amount) return;
      landed.forEach(({ at, radius, time: landedAt }, i) => {
        // the first ones land one after another as the chapter comes in
        const age = landedAt === null ? clamp(amount * 3 - 1.4 - i * .05) : (time - landedAt) / LAND_SECONDS;
        const size = landedAt !== null && prefersReducedMotion ? 1 : splat(clamp(age));
        setSplatter(i, at.x, at.y, at.z, radius * Math.max(0, size));
      });
    },
  };
}
