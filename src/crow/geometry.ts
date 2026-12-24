import {
  BufferGeometry, CatmullRomCurve3, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute,
  Path, Quaternion, Shape, SphereGeometry, type Vector3,
} from 'three/webgpu';
import { clamp, range, vec } from '../math';

/** A surface: u and v run from 0 to 1. Must return a new vector on each call. */
export type Surface = (u: number, v: number) => Vector3;

/** Stored in a plate's userData so the splat sampler can find its broad sides. */
export interface PlateInfo {
  /** The first this-many triangles are the two broad sides; the rest are the rim. */
  broadTriangles: number;
  nu: number;
  nv: number;
}

/** A curved plate with real thickness, from any surface function. */
export function plate(surface: Surface, nu: number, nv: number, thickness: number): BufferGeometry {
  const step = .002;
  const normal = (u: number, v: number) => {
    const alongU = surface(clamp(u + step), v).sub(surface(clamp(u - step), v));
    const alongV = surface(u, clamp(v + step)).sub(surface(u, clamp(v - step)));
    return alongU.cross(alongV).normalize();
  };

  const top: Vector3[] = [];
  const bottom: Vector3[] = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
    const u = i / nu, v = j / nv;
    const point = surface(u, v);
    const inset = normal(clamp(u, .01, .99), clamp(v, .01, .99)).multiplyScalar(thickness);
    top.push(point);
    bottom.push(point.clone().sub(inset));
  }

  const positions: number[] = [];
  const indices: number[] = [];
  const pushPoints = (points: Vector3[]) => {
    for (const p of points) positions.push(p.x, p.y, p.z);
  };
  pushPoints(top);
  pushPoints(bottom);

  const under = (nu + 1) * (nv + 1); // offset from a top vertex to the one below it
  const id = (i: number, j: number) => i * (nv + 1) + j;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = id(i, j), b = id(i + 1, j), c = id(i + 1, j + 1), d = id(i, j + 1);
    indices.push(a, b, c, a, c, d);
    indices.push(a + under, c + under, b + under, a + under, d + under, c + under);
  }

  // The rim gets its own vertices, so its edges stay sharp.
  const rim: [number, number][] = [];
  for (let j = 0; j < nv; j++) rim.push([id(0, j), id(0, j + 1)], [id(nu, j + 1), id(nu, j)]);
  for (let i = 0; i < nu; i++) rim.push([id(i + 1, 0), id(i, 0)], [id(i, nv), id(i + 1, nv)]);
  for (const [a, b] of rim) {
    const k = positions.length / 3;
    pushPoints([top[a], top[b], bottom[a], bottom[b]]);
    indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.userData.plate = { broadTriangles: nu * nv * 4, nu, nv } satisfies PlateInfo;
  return geometry;
}

export interface Loft {
  /** A point on the centre line. */
  center(u: number): Vector3;
  /** x is the vertical radius, y the side radius. */
  radii(u: number): Vector3;
  /** A point on the skin. Angle 0 is the top; scale grows or shrinks the radius. */
  surface(u: number, angle: number, scale?: number): Vector3;
}

/** A tube of changing width. Rows are [x, y, vertical radius, side radius]. */
export function loft(rows: [number, number, number, number][]): Loft {
  const centerCurve = new CatmullRomCurve3(rows.map(([x, y]) => vec(x, y)));
  const radiusCurve = new CatmullRomCurve3(rows.map(([, , vertical, side], i) => vec(vertical, side, i)));
  // Plates ask for the same few slices over and over, and working one out is the slowest part of building the crow.
  const slices = new Map<number, { center: Vector3; up: Vector3; vertical: number; side: number }>();
  const sliceAt = (u: number) => {
    let slice = slices.get(u);
    if (!slice) {
      const tangent = centerCurve.getTangent(clamp(u, .001, .999));
      const radius = radiusCurve.getPoint(clamp(u));
      slice = {
        center: centerCurve.getPoint(clamp(u)),
        up: vec(-tangent.y, tangent.x),
        vertical: Math.max(.004, radius.x),
        side: Math.max(.004, radius.y),
      };
      slices.set(u, slice);
    }
    return slice;
  };

  return {
    center: u => centerCurve.getPoint(clamp(u)),
    radii: u => radiusCurve.getPoint(clamp(u)),
    surface(u, angle, scale = 1) {
      const { center, up, vertical, side } = sliceAt(u);
      const height = vertical * scale * Math.cos(angle);
      return vec(center.x + up.x * height, center.y + up.y * height, side * scale * Math.sin(angle));
    },
  };
}

export function rod(from: Vector3, to: Vector3, fromRadius: number, toRadius = fromRadius, segments = 16) {
  const along = to.clone().sub(from);
  const middle = from.clone().lerp(to, .5);
  return new CylinderGeometry(toRadius, fromRadius, along.length(), segments)
    .applyQuaternion(new Quaternion().setFromUnitVectors(vec(0, 1), along.clone().normalize()))
    .translate(middle.x, middle.y, middle.z);
}

export const ball = (center: Vector3, radius: number) =>
  new SphereGeometry(radius, 28, 18).translate(center.x, center.y, center.z);

const gears = new Map<string, BufferGeometry>();

/** Most gears come in pairs, and cutting one is slow, so each size is cut once and copied. */
export function gear(center: Vector3, radius: number, teeth: number, width: number) {
  const size = `${radius} ${teeth} ${width}`;
  const cut = gears.get(size) ?? cutGear(radius, teeth, width);
  gears.set(size, cut);
  return new BufferGeometry().copy(cut).translate(center.x, center.y, center.z);
}

function cutGear(radius: number, teeth: number, width: number): BufferGeometry {
  const shape = new Shape();
  const corners = teeth * 4;
  for (let i = 0; i < corners; i++) {
    const angle = i / corners * Math.PI * 2;
    const r = i % 4 < 2 ? radius : radius * .84;
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(angle) * r, Math.sin(angle) * r);
  }

  const hole = (x: number, y: number, r: number) => {
    const path = new Path();
    path.absarc(x, y, r, 0, Math.PI * 2, true);
    shape.holes.push(path);
  };
  hole(0, 0, radius * .16);
  for (const i of range(5)) {
    const angle = i / 5 * Math.PI * 2;
    hole(Math.cos(angle) * radius * .5, Math.sin(angle) * radius * .5, radius * .17);
  }

  return new ExtrudeGeometry(shape, {
    depth: width, bevelEnabled: true, bevelSize: .006, bevelThickness: .006, bevelSegments: 1, curveSegments: 14,
  }).translate(0, 0, -width / 2);
}
