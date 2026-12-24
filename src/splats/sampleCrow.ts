import type { Vector3 } from 'three/webgpu';
import type { PlateInfo } from '../crow/geometry';
import { type Piece, rowOf } from '../crow/partTable';
import { mix, type Random, vec } from '../math';
import { breathe } from '../slices';
import { color, type Splat } from './cloud';
import { SIDES } from './depthSort';

interface Triangle {
  part: number;
  a: Vector3;
  b: Vector3;
  c: Vector3;
  normal: Vector3;
  /** Total weight of all triangles up to and including this one. */
  cumulative: number;
  isPlate: boolean;
  sides: number;
  shade: number;
}

/** Plates darken toward their rim, so feathers and armour stay readable as splats. */
function rimShade({ nu, nv }: PlateInfo, triangle: number): number {
  const cell = triangle >> 2;
  const j = cell % nv;
  const i = Math.floor(cell / nv);
  return j === 0 || j === nv - 1 || i >= nu - 1 ? .32 : 1.12;
}

async function collectTriangles(parts: Piece[]): Promise<Triangle[]> {
  const triangles: Triangle[] = [];
  let cumulative = 0;
  for (const [part, piece] of parts.entries()) {
    const { mesh, isSkin } = piece;
    const outward = 'outward' in piece ? piece.outward as Vector3 : null;
    await breathe();
    const { attributes: { position }, index, userData } = mesh.geometry;
    const plate = userData.plate as PlateInfo | undefined;
    const vertex = (i: number) => vec(0, 0).fromBufferAttribute(position, index ? index.getX(i) : i);
    const count = (index ?? position).count / 3;
    // the far wing is seen from the inside, past the body
    const stickOut = 'community' in piece && /Wing|tail/.test(piece.community as string);
    const sides = !plate ? SIDES.solid : stickOut ? SIDES.open : SIDES.plate;
    for (let i = 0; i < count; i++) {
      if (plate && (i >= plate.broadTriangles || i % 4 > 1)) continue; // one broad side is enough
      const a = vertex(i * 3), b = vertex(i * 3 + 1), c = vertex(i * 3 + 2);
      const normal = b.clone().sub(a).cross(c.clone().sub(a));
      const area = normal.length() / 2;
      if (plate && outward && normal.dot(outward) < 0) normal.negate(); // mirrored ones face inward
      if (area < 1e-8) continue;
      cumulative += area * (isSkin ? 1 : .8);
      triangles.push({
        part, a, b, c, normal: normal.normalize(), cumulative,
        isPlate: !!plate, sides, shade: plate ? rimShade(plate, i) : 1,
      });
    }
  }
  return triangles;
}

/** Spreads splats evenly over the crow's surface. Each belongs to a part and moves with it. */
export async function sampleCrow(parts: Piece[], count: number, random: Random): Promise<Splat[]> {
  const triangles = await collectTriangles(parts);
  const total = triangles[triangles.length - 1].cumulative;
  const baseSize = Math.sqrt(total / count) * .86;
  const splats: Splat[] = [];
  let k = 0;
  for (let i = 0; i < count; i++) {
    if (i % 200 === 0) await breathe();
    const target = (i + random()) / count * total;
    while (k < triangles.length - 1 && triangles[k].cumulative < target) k++;
    const { part, a, b, c, normal, isPlate, sides, shade } = triangles[k];

    let u = random(), v = random();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const position = a.clone().addScaledVector(b.clone().sub(a), u).addScaledVector(c.clone().sub(a), v);

    const size = baseSize * (random() < .12 ? 1.9 : mix(.75, 1.15, random()));
    const partShade = .8 + .4 * ((part * 37 % 11) / 10);
    splats.push({
      position,
      normal,
      tangent: b.clone().sub(a).normalize(),
      sizeU: size * (isPlate ? 1.35 : .8),
      sizeV: size * (isPlate ? .6 : .8),
      color: color('#fff').multiplyScalar(mix(.7, 1.3, random()) * shade * partShade),
      part: rowOf(parts[part]),
      sides,
      random: random(),
    });
  }
  return splats;
}
