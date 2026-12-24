import { Box3, type BufferAttribute, type Mesh, type Object3D, type Raycaster, type Vector3 } from 'three/webgpu';
import type { Crow } from '../crow/assembly';
import { createOutline, inked, setSplatter, SPLATTERS } from '../crow/ink';
import { MARKS, setMarks } from '../crow/partTable';
import { prefersReducedMotion } from '../dom';
import { clamp, vec } from '../math';
import { breathe } from '../slices';

const LAND_SECONDS = .45;
/** How far paint can get past its radius: it overshoots, its edge is ragged, and vertices lie apart. */
const reach = (radius: number) => radius * 1.12 + .17;

/** What it has been through before the visitor arrives: [x, y, z, radius]. */
const FIRST: [number, number, number, number][] = [
  // red, blue, yellow, green, and round again
  [.6, .75, .1, .42], [-.45, .6, .62, .44], [1.35, 2.3, .1, .34], [-.05, .1, .2, .36],
  [-1.2, .1, .4, .36], [.95, 1.6, .3, .3], [.35, 1.05, .6, .34], [-1.9, -.3, .1, .4],
  [-.4, .65, -.62, .44], [-1.6, -.1, -.35, .34], [-1.1, .15, -.5, .34], [.4, 1.05, -.58, .36],
  [2.25, 1.9, 0, .32],
];

const corner = vec(0, 0);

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

  // Each piece knows the few splatters that touch it, so its pixels needn't try them all.
  const touched = skins.map(part => {
    const { rest } = part.mesh.geometry.attributes;
    const center = new Box3().setFromBufferAttribute(rest as BufferAttribute).getCenter(vec(0, 0));
    let radius = 0;
    for (let i = 0; i < rest.count; i++) radius = Math.max(radius, corner.fromBufferAttribute(rest, i).distanceTo(center));
    return { part, rest, center, radius, marks: [] as { splatter: number; depth: number }[] };
  });
  function mark(splatter: number) {
    const { at, radius } = landed[splatter];
    for (const piece of touched) {
      const { rest, marks } = piece;
      const before = marks.length;
      piece.marks = marks.filter(m => m.splatter !== splatter);
      let depth = -1;
      if (piece.center.distanceTo(at) < piece.radius + reach(radius)) {
        for (let i = 0; i < rest.count; i++) depth = Math.max(depth, reach(radius) - corner.fromBufferAttribute(rest, i).distanceTo(at));
      }
      if (depth > 0) {
        if (piece.marks.length === MARKS) { // the one that shows least makes room
          const least = piece.marks.reduce((a, b) => b.depth < a.depth ? b : a);
          piece.marks = piece.marks.filter(m => m !== least);
        }
        piece.marks.push({ splatter, depth });
      } else if (piece.marks.length === before) continue;
      setMarks(piece.part, piece.marks.map(m => m.splatter));
    }
  }
  for (const i of landed.keys()) {
    await breathe();
    mark(i);
  }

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
      mark(next % SPLATTERS);
      next++;
    },

    /** `amount` is 0 to 1. */
    update(time: number, amount: number) {
      inked.value = amount;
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
