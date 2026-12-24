import { attribute, Fn, int, mat4, normalize, normalLocal, positionLocal, varying, vec4 } from 'three/tsl';
import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, type Group, type Material, Mesh, MeshBasicMaterial, type NodeMaterial,
} from 'three/webgpu';
import { mix, range } from '../math';
import { addSwell, outlineMaterial, swollen } from './ink';
import { createMaterial, type MaterialName } from './materials';
import { type Piece, pieceTexel, rowOf } from './partTable';

// Drawing 272 parts one by one, and again for their shadows, is too much for a phone. So all pieces of one
// material are a single mesh, and the vertex shader moves each vertex with its piece's matrix.

const row = int(attribute<'float'>('piece', 'float').add(.5));

/** `positionNode` that puts each piece in its place, in world space. */
const place = (swells: boolean) => Fn(() => {
  const matrix = mat4(pieceTexel(0, row), pieceTexel(1, row), pieceTexel(2, row), pieceTexel(3, row)).toVar();
  const position = swells ? swollen : positionLocal;
  normalLocal.assign(normalize(matrix.mul(vec4(normalLocal, 0)).xyz));
  return matrix.mul(vec4(position, 1)).xyz;
})();

/** Makes a material draw merged pieces. */
export function forPieces<T extends NodeMaterial>(material: T, swells = false): T {
  material.positionNode = place(swells);
  return material;
}

/** Clicks still need to know that both sides of a piece count. */
const UNDRAWN = new MeshBasicMaterial({ side: DoubleSide });

/** A mesh that only holds a piece's shape and place. */
export function createHolder(geometry: BufferGeometry): Mesh {
  const mesh = new Mesh(geometry, UNDRAWN);
  mesh.visible = false;
  return mesh;
}
export const isHolder = (mesh: Mesh) => mesh.material === UNDRAWN;

/** One material of each kind, shared by every crow. */
const shared = new Map<MaterialName, { material: ReturnType<typeof createMaterial>; metalness: number; iridescence: number }>();
export function sharedMaterial(name: MaterialName) {
  let entry = shared.get(name);
  if (!entry) {
    const material = forPieces(createMaterial(name));
    material.colorNode = varying(pieceTexel(4, row).rgb);
    entry = { material, metalness: material.metalness, iridescence: material.iridescence };
    shared.set(name, entry);
  }
  return entry.material;
}

/** Paint is matt. `amount` is 0 to 1. */
export function paintMaterials(amount: number) {
  for (const { material, metalness, iridescence } of shared.values()) {
    material.metalness = mix(metalness, .05, amount);
    material.iridescence = iridescence * (1 - amount);
  }
}

export interface BatchPiece extends Piece {
  drawnWith: Material;
  /** Leaves an ink outline. */
  outlined?: boolean;
}

/** Adds one mesh per material to `parent`. They share their vertices, also with the outline. */
export function createBatch(pieces: BatchPiece[], parent: Group) {
  const withOutline = pieces.some(piece => piece.outlined);
  const names = ['position', 'normal', 'rest', ...withOutline ? ['swell'] : []];
  const arrays = names.map((): number[] => []);
  const rows: number[] = [];
  const indices = new Map<Material, number[]>();
  const outlineIndex: number[] = [];
  for (const piece of pieces) {
    const { geometry } = piece.mesh;
    if (withOutline) addSwell(geometry);
    const { count } = geometry.attributes.position;
    const offset = rows.length;
    names.forEach((name, k) => {
      const values = (geometry.attributes[name] ?? geometry.attributes.position).array; // `rest` is only for painted ones
      for (let i = 0; i < values.length; i++) arrays[k].push(values[i]);
    });
    const at = rowOf(piece);
    for (let i = 0; i < count; i++) rows.push(at);
    if (!indices.has(piece.drawnWith)) indices.set(piece.drawnWith, []);
    const index = indices.get(piece.drawnWith)!;
    for (const vertex of geometry.index?.array ?? range(count)) {
      index.push(vertex + offset);
      if (piece.outlined) outlineIndex.push(vertex + offset);
    }
  }
  const attributes = names.map((_, k) => new Float32BufferAttribute(arrays[k], 3));
  const rowAttribute = new Float32BufferAttribute(rows, 1);

  const add = (index: number[], material: Material) => {
    const geometry = new BufferGeometry();
    names.forEach((name, k) => geometry.setAttribute(name, attributes[k]));
    geometry.setAttribute('piece', rowAttribute);
    geometry.setIndex(index);
    const mesh = new Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.matrixWorldAutoUpdate = false; // the pieces' matrices are in world space already
    mesh.userData.isBatch = true;
    parent.add(mesh);
    return mesh;
  };

  const meshes = new Map([...indices].map(([material, index]) => [material, add(index, material)]));
  const outline = withOutline ? add(outlineIndex, forPieces(outlineMaterial, true)) : null;
  if (outline) outline.visible = false;
  return { meshes, outline };
}
