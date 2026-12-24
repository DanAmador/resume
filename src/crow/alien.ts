import { float, mix, normalView, positionGeometry, smoothstep, vec3, vec4 } from 'three/tsl';
import {
  type BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry, Group, InstancedMesh, Matrix4,
  MeshBasicNodeMaterial, Quaternion, SphereGeometry, TubeGeometry, type Vector3,
} from 'three/webgpu';
import { prefersReducedMotion } from '../dom';
import { clamp, ease, range, vec } from '../math';
import { toSRGB } from '../screenOutput';
import { type Crow, NECK } from './assembly';
import { ball, plate } from './geometry';
import { createBatch, createHolder, forPieces } from './batch';
import { crowMaterial, cutAway } from './materials';
import type { Piece } from './partTable';
import { SURFACES } from './surfaces';

const UP = vec(0, 1);

const GLOW = new Color('#7dff6a'); // for the splats

/** Unlit green, with a dark slit down the front when `slit` is set. */
function glow(slit: boolean) {
  const material = new MeshBasicNodeMaterial();
  material.maskNode = cutAway;
  const facing = smoothstep(.1, .95, normalView.z);
  const green = mix(vec3(.01, .3, .14), vec3(.5, 1, .2), facing);
  const pupil = slit ? smoothstep(.1, .2, positionGeometry.x.abs().add(positionGeometry.y.abs().mul(.12))) : float(1);
  material.outputNode = vec4(toSRGB(green.mul(pupil)), 1);
  return material;
}

/** [head position, direction it faces, half width, half height, tilt] on one side of the head. */
const SIDE_EYES: [Vector3, Vector3, number, number, number][] = [
  [vec(1.36, 2.06, .335), vec(.3, .05, 1), .13, .2, .5],
  [vec(1.09, 2.14, .335), vec(-.05, .25, 1), .07, .115, .5],
  [vec(.93, 1.99, .345), vec(-.15, .1, 1), .05, .08, .5],
];

const CUBE_SIZE = .3;
/** Corners of a four-dimensional cube, and the 32 pairs that differ along one axis. */
const CORNERS = range(16).map(i => range(4).map(axis => i >> axis & 1 ? 1 : -1));
const EDGES = range(16).flatMap(i => range(4).filter(axis => !(i >> axis & 1)).map(axis => [i, i | 1 << axis]));

/** A cube turning through the fourth dimension, so it keeps folding through itself. */
function createTesseract() {
  const group = new Group();
  const ink = new MeshBasicNodeMaterial({ color: '#0d1512' });
  ink.maskNode = cutAway;
  const edges = new InstancedMesh(new CylinderGeometry(1, 1, 1, 8), ink, EDGES.length);
  const corners = new InstancedMesh(new SphereGeometry(1, 16, 12), glow(false), CORNERS.length);
  edges.frustumCulled = corners.frustumCulled = false;
  edges.castShadow = true;
  group.add(edges, corners);

  const points = CORNERS.map(() => vec(0, 0));
  const matrix = new Matrix4();
  const turn = new Quaternion();
  const middle = vec(0, 0), along = vec(0, 0), size = vec(0, 0);

  return {
    group,
    update(angle: number) {
      const c1 = Math.cos(angle), s1 = Math.sin(angle);
      const c2 = Math.cos(angle * .61), s2 = Math.sin(angle * .61);
      CORNERS.forEach(([x, y, z, w], i) => {
        const x1 = x * c1 - w * s1, w1 = x * s1 + w * c1; // turn in the xw plane, then in zw
        const z1 = z * c2 - w1 * s2, w2 = z * s2 + w1 * c2;
        const scale = CUBE_SIZE * 2.4 / (3.1 - w2); // perspective from four dimensions to three
        points[i].set(x1, y, z1).multiplyScalar(scale);
        matrix.makeScale(.05 * scale / CUBE_SIZE, .05 * scale / CUBE_SIZE, .05 * scale / CUBE_SIZE).setPosition(points[i]);
        corners.setMatrixAt(i, matrix);
      });
      EDGES.forEach(([a, b], i) => {
        along.copy(points[b]).sub(points[a]);
        size.set(.012, along.length(), .012);
        middle.copy(points[a]).add(points[b]).multiplyScalar(.5);
        edges.setMatrixAt(i, matrix.compose(middle, turn.setFromUnitVectors(UP, along.normalize()), size));
      });
      edges.instanceMatrix.needsUpdate = corners.instanceMatrix.needsUpdate = true;
    },
  };
}

/** What the crow grows in another dimension. Its own feathers change in materials.ts and plumage.ts. */
export function createAlien({ group, head }: Crow) {
  const solids: (Piece & { look: 'feather' | 'eye' | 'bulb' })[] = [];

  function add(parent: Group, geometry: BufferGeometry, look: 'feather' | 'eye' | 'bulb') {
    const mesh = createHolder(geometry);
    parent.add(mesh);
const isSkin = look === 'feather';
    const surface = isSkin ? 'feather' : 'gloss';
    solids.push({ mesh, isSkin, surface, color: isSkin ? SURFACES.feather.color : GLOW, look });
    return mesh;
  }

  // eyes: three a side and one in the forehead
  function addEye(at: Vector3, facing: Vector3, width: number, height: number, tilt: number) {
    const eye = new Group();
    eye.position.copy(at).sub(NECK);
    eye.quaternion.setFromUnitVectors(vec(0, 0, 1), facing.clone().normalize());
    head.add(eye);
    const ballMesh = add(eye, new SphereGeometry(1, 28, 20), 'eye');
    ballMesh.rotation.z = tilt;
    return { group: eye, mesh: ballMesh, size: vec(width, height, width * .55) };
  }
  const eyes = [1, -1].flatMap(side => SIDE_EYES.map(([at, facing, width, height, tilt]) =>
    addEye(vec(at.x, at.y, at.z * side), vec(facing.x, facing.y, facing.z * side), width, height, -tilt * side)));
  eyes.push(addEye(vec(1.4, 2.33), vec(.62, .78), .075, .13, 0));
  // the forehead eye stands along the beak
  eyes[eyes.length - 1].mesh.rotation.z = Math.PI / 2;

  const antennae = [1, -1].map(side => {
    const root = vec(1.08, 2.3, side * .13);
    const antenna = new Group();
    antenna.position.copy(root).sub(NECK);
    head.add(antenna);
    const curve = new CatmullRomCurve3([vec(0, -.06), vec(-.1, .3, side * .06), vec(-.02, .62, side * .2), vec(.2, .8, side * .34)]);
    add(antenna, new TubeGeometry(curve, 28, .017, 8), 'feather');
    add(antenna, ball(curve.getPoint(1), .055), 'bulb');
    return { antenna, side };
  });

  // a halo of loose feathers behind the shoulders
  const halo = new Group();
  halo.position.set(-.3, 1.2, 0);
  group.add(halo);
  const BLADES = 16;
  const blades = range(BLADES).map(i => {
    const long = i % 2 === 0;
    const length = long ? .62 : .34;
    const arm = new Group();
    arm.rotation.x = i / BLADES * Math.PI * 2;
    halo.add(arm);
    const blade = add(arm, plate((u, v) => {
      const across = 2 * v - 1;
      const halfWidth = (long ? .085 : .055) * Math.sin(Math.PI * (.08 + .92 * u) ** .8) + .003;
      return vec(-.12 * u * u + .02 * across * across, length * u, halfWidth * across);
    }, 14, 6, .012), 'feather');
    return { blade, arm };
  });

  const tesseract = createTesseract();
  tesseract.group.position.set(-.02, -1.24 - CUBE_SIZE * 1.9, 0);
  group.add(tesseract.group);

  let wasVisible = true;
  const batch = createBatch(solids, group);
  const feathers = batch.draw(crowMaterial('alien'), piece => piece.look === 'feather');
  feathers.castShadow = true;
  const meshes = [
    feathers,
    batch.draw(forPieces(glow(true)), piece => piece.look === 'eye'),
    batch.draw(forPieces(glow(false)), piece => piece.look === 'bulb'),
  ];

  return {
    /** What draws it. */
    meshes: [...meshes, tesseract.group],
    /** Everything the splats copy. */
    solids,

    /** `amount`, `eyesClosed` and `excited` are 0 to 1. */
    update(time: number, amount: number, { eyesClosed, excited }: { eyesClosed: number; excited: number }) {
      const t = prefersReducedMotion ? 0 : time;
      const visible = amount > .001;
      tesseract.group.visible = visible;
      for (const mesh of meshes) mesh.visible = visible;
      if (!visible && !wasVisible) return;
      wasVisible = visible; // one more round, so that everything shrinks away for the splats too

      eyes.forEach(({ mesh, size }, i) => {
        const opened = ease(clamp(amount * 2.2 - .7 - i * .06));
        // the extra eyes blink a moment after the first pair
        const lid = i % 3 ? clamp(eyesClosed * 1.3 - .15) : eyesClosed;
        mesh.scale.copy(size).multiplyScalar(Math.max(.001, opened));
        mesh.scale.y *= Math.max(.06, 1 - lid);
      });
      const grown = Math.max(.001, ease(clamp(amount * 1.6 - .5)));
      for (const { antenna, side } of antennae) {
        antenna.scale.setScalar(grown);
        antenna.rotation.set(side * .1 * Math.sin(t * 1.7 + side), 0, .1 * Math.sin(t * 2.3 + side * .6) - excited * .35);
      }
      halo.rotation.x = t * .16;
      blades.forEach(({ blade }, i) => {
        const age = ease(clamp(amount * 2 - .6 - i / BLADES * .4));
        blade.position.y = 1.02 + .05 * Math.sin(t * 1.5 + i * Math.PI / 4) + excited * .22 + (1 - age) * .8;
        blade.scale.setScalar(Math.max(.001, age));
      });
      tesseract.group.scale.setScalar(grown);
      if (visible) tesseract.update(.5 + t * .55);
    },
  };
}
