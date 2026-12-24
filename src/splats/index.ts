import {
  DataTexture, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, FloatType, InstancedBufferAttribute,
  InstancedBufferGeometry, Mesh, type PerspectiveCamera, RGBAFormat, ShaderMaterial,
} from 'three';
import type { Crow, Part } from '../crow/assembly';
import { sweep } from '../crow/materials';
import type { Random } from '../math';
import type { Splat } from './cloud';
import { createLandscape } from './landscape';
import { sampleCrow } from './sampleCrow';
import fragmentShader from './splat.frag.glsl?raw';
import vertexShader from './splat.vert.glsl?raw';

const DATA_WIDTH = 1024;
const FLOATS_PER_SPLAT = 16;
const FLOATS_PER_PART = 20;
const DEPTH_BINS = 8192;

function floatTexture(data: Float32Array<ArrayBuffer>, width: number, height: number): DataTexture {
  const texture = new DataTexture(data, width, height, RGBAFormat, FloatType);
  texture.needsUpdate = true;
  return texture;
}

/** The part of each splat that never changes. splat.vert.glsl reads this layout. */
function packSplats(splats: Splat[]): DataTexture {
  const height = Math.ceil(splats.length * 4 / DATA_WIDTH);
  const data = new Float32Array(DATA_WIDTH * height * 4);
  splats.forEach(({ position: p, tangent: t, normal: n, color: c, ...s }, i) => {
    data.set([
      p.x, p.y, p.z, s.part,
      t.x, t.y, t.z, s.sizeU,
      n.x, n.y, n.z, s.sizeV,
      c.r, c.g, c.b, s.random,
    ], i * FLOATS_PER_SPLAT);
  });
  return floatTexture(data, DATA_WIDTH, height);
}

/** Orders splats back to front with a counting sort on view depth. */
function createDepthSorter(splats: Splat[], parts: Part[], order: Float32Array) {
  // flat arrays, because this runs over every splat on every frame
  const px = Float32Array.from(splats, s => s.position.x);
  const py = Float32Array.from(splats, s => s.position.y);
  const pz = Float32Array.from(splats, s => s.position.z);
  const partOf = Int16Array.from(splats, s => s.part);
  const depths = new Float32Array(splats.length);
  const bins = new Uint32Array(DEPTH_BINS + 1);

  return (camera: PerspectiveCamera, count: number, landscapeTurn: number) => {
    const matrices = parts.map(p => p.mesh.matrixWorld.elements);
    const view = camera.matrixWorldInverse.elements;
    const a = view[2], b = view[6], c = view[10], d = view[14];
    // the view direction as the turned landscape sees it, which saves turning every splat
    const cos = Math.cos(landscapeTurn), sin = Math.sin(landscapeTurn);
    const landA = a * cos - c * sin, landC = a * sin + c * cos;
    let nearest = -1e9, farthest = 1e9;
    for (let i = 0; i < count; i++) {
      const x = px[i], y = py[i], z = pz[i];
      let depth: number; // negative in front of the camera
      if (partOf[i] >= 0) {
        const m = matrices[partOf[i]];
        const wx = m[0] * x + m[4] * y + m[8] * z + m[12];
        const wy = m[1] * x + m[5] * y + m[9] * z + m[13];
        const wz = m[2] * x + m[6] * y + m[10] * z + m[14];
        depth = a * wx + b * wy + c * wz + d;
      } else {
        depth = landA * x + b * y + landC * z + d;
      }
      depths[i] = depth;
      if (depth < farthest) farthest = depth;
      if (depth > nearest) nearest = depth;
    }

    const toBin = (DEPTH_BINS - 1) / (nearest - farthest || 1);
    bins.fill(0);
    for (let i = 0; i < count; i++) bins[((depths[i] - farthest) * toBin | 0) + 1]++;
    for (let i = 1; i <= DEPTH_BINS; i++) bins[i] += bins[i - 1];
    for (let i = 0; i < count; i++) order[bins[(depths[i] - farthest) * toBin | 0]++] = i;
  };
}

export type Splats = ReturnType<typeof createSplats>;

/** A small Gaussian splat renderer, and the crow and landscape clouds it draws. */
export function createSplats(crow: Crow, random: Random, budget: { crow: number; landscape: number }) {
  const { parts } = crow;
  const crowSplats = sampleCrow(parts, budget.crow, random);
  const splats = [...crowSplats, ...createLandscape(budget.landscape, random)];

  const partData = new Float32Array(parts.length * FLOATS_PER_PART);
  const partTexture = floatTexture(partData, FLOATS_PER_PART / 4, parts.length);

  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const order = new Float32Array(splats.length);
  const orderAttribute = new InstancedBufferAttribute(order, 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute('splatIndex', orderAttribute);

  const uniforms = {
    splatData: { value: packSplats(splats) },
    partData: { value: partTexture },
    sweep,
    /** 0 to 1: how much of the landscape has gathered. */
    land: { value: 0 },
    /** The landscape's rotation about the waymarker, in radians. */
    landTurn: { value: 0 },
    /** 1 draws solid discs instead of soft Gaussians. */
    raw: { value: 0 },
    time: { value: 0 },
  };
  const mesh = new Mesh(geometry, new ShaderMaterial({
    uniforms, vertexShader, fragmentShader, defines: { DATA_WIDTH },
    transparent: true, depthWrite: false, side: DoubleSide,
  }));
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;

  const sortByDepth = createDepthSorter(splats, parts, order);

  return {
    mesh,
    uniforms,
    /** Call after the crow and camera have moved. `paint` is 0 to 1. */
    update(camera: PerspectiveCamera, paint: number, withLandscape: boolean) {
      parts.forEach(({ mesh: { matrixWorld, material }, isSkin }, i) => {
        const { r, g, b } = material.color;
        partData.set(matrixWorld.elements, i * FLOATS_PER_PART);
        partData.set([r, g, b, isSkin ? 1 - paint : 0], i * FLOATS_PER_PART + 16);
      });
      partTexture.needsUpdate = true;

      const count = withLandscape ? splats.length : crowSplats.length;
      sortByDepth(camera, count, uniforms.landTurn.value);
      orderAttribute.needsUpdate = true;
      geometry.instanceCount = count;
    },
  };
}
