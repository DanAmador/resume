import {
  DataTexture, DynamicDrawUsage, Float32BufferAttribute, FloatType, InstancedBufferAttribute,
  InstancedBufferGeometry, Mesh, type PerspectiveCamera, RGBAFormat,
} from 'three/webgpu';
import { sweep } from '../crow/materials';
import { allPieces, MAX_ROWS, type Piece } from '../crow/partTable';
import type { Random } from '../math';
import { breathe } from '../slices';
import type { Splat } from './cloud';
import { createDepthSorter, type SortData, type SortJob } from './depthSort';
import { createLandscape } from './landscape';
import { createSplatMaterial, splatUniforms } from './material';
import { sampleCrow } from './sampleCrow';

const DATA_WIDTH = 1024;
const FLOATS_PER_SPLAT = 16;

function floatTexture(data: Float32Array<ArrayBuffer>, width: number, height: number): DataTexture {
  const texture = new DataTexture(data, width, height, RGBAFormat, FloatType);
  texture.needsUpdate = true;
  return texture;
}

/** The part of each splat that never changes. material.ts reads this layout. */
async function packSplats(splats: Splat[]): Promise<DataTexture> {
  const height = Math.ceil(splats.length * 4 / DATA_WIDTH);
  const data = new Float32Array(DATA_WIDTH * height * 4);
  for (let i = 0; i < splats.length; i++) {
    if (i % 500 === 0) await breathe();
    const s = splats[i];
    const { position: p, tangent: t, normal: n, color: c } = s;
    data.set([
      p.x, p.y, p.z, s.part,
      t.x, t.y, t.z, s.sizeU,
      n.x, n.y, n.z, s.sizeV,
      c.r, c.g, c.b, s.random,
    ], i * FLOATS_PER_SPLAT);
  }
  return floatTexture(data, DATA_WIDTH, height);
}

export type Splats = Awaited<ReturnType<typeof createSplats>>;

/** A small Gaussian splat renderer, and the clouds it draws. `extras` are what the crow turns into. */
export async function createSplats(
  crow: Piece[], extras: { sources: Piece[]; count: number }[], random: Random,
  budget: { crow: number; landscape: number },
) {
  const crowSplats = await sampleCrow(crow, budget.crow, random);
  await breathe();
  const landscape = createLandscape(budget.landscape, random);
  for (const { sources, count } of extras) {
    crowSplats.push(...await sampleCrow(sources, count, random));
  }
  const splats = [...crowSplats, ...landscape];

  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  const order = new Float32Array(splats.length);
  const orderAttribute = new InstancedBufferAttribute(order, 1).setUsage(DynamicDrawUsage);
  geometry.setAttribute('splatIndex', orderAttribute);

  const mesh = new Mesh(geometry, createSplatMaterial(await packSplats(splats)));
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  mesh.visible = false;

  const data: SortData = {
    positions: new Float32Array(splats.length * 3),
    normals: new Float32Array(splats.length * 3),
    parts: Int16Array.from(splats, s => s.part),
    sides: Uint8Array.from(splats, s => s.sides),
  };
  splats.forEach(({ position, normal }, i) => {
    position.toArray(data.positions, i * 3);
    normal.toArray(data.normals, i * 3);
  });
  const sortNow = createDepthSorter(data);
  const worker = new Worker(new URL('./depthSort.worker.ts', import.meta.url), { type: 'module' });
  worker.postMessage(data);
  let spare: SortJob | null = {
    matrices: new Float32Array(MAX_ROWS * 16), // later chapters can still add pieces
    view: new Float32Array(16), eye: [0, 0, 0],
    withLandscape: false, landscapeTurn: 0, land: 0, sweep: 0, isWhole: false,
    order: new Float32Array(splats.length), count: 0,
  };
  geometry.instanceCount = 0;

  function show({ order: sorted, count }: SortJob) {
    order.set(sorted);
    orderAttribute.needsUpdate = true;
    geometry.instanceCount = count;
  }
  worker.onmessage = ({ data: job }: MessageEvent<SortJob>) => {
    spare = job;
    show(job);
  };

  return {
    mesh,
    uniforms: splatUniforms,
    /** `isWhole` says that no part of the crow is out of its place. Call after the crow and camera have moved. The new order arrives a frame or so later, unless it is needed `now`. */
    update(camera: PerspectiveCamera, withLandscape: boolean, isWhole: boolean, now: boolean) {
      if (!spare) return; // still sorting
      const job = spare;
      allPieces.forEach(({ mesh: { matrixWorld } }, i) => job.matrices.set(matrixWorld.elements, i * 16));
      job.view.set(camera.matrixWorldInverse.elements);
      job.eye = camera.position.toArray();
      job.withLandscape = withLandscape;
      job.isWhole = isWhole;
      job.land = splatUniforms.land.value;
      job.sweep = sweep.value;
      job.landscapeTurn = splatUniforms.landTurn.value;
      if (now) {
        sortNow(job);
        show(job);
        return;
      }
      spare = null;
      worker.postMessage(job, [job.order.buffer, job.matrices.buffer, job.view.buffer]);
    },
  };
}
