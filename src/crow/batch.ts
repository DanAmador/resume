import { Fn, mat4, normalize, normalLocal, positionLocal, vec4 } from 'three/tsl';
import {
  BufferGeometry, DoubleSide, Float32BufferAttribute, type Group, type Material, Mesh, MeshBasicMaterial, type NodeMaterial,
} from 'three/webgpu';
import { range } from '../math';
import { breathe } from '../slices';
import { getSwell, swollen } from './ink';
import { type Piece, pieceRow, pieceTexel, rowOf } from './partTable';

// Drawing 272 parts one by one, and again for their shadows, is too much for a phone. So pieces are merged
// into a few meshes, and the vertex shader moves each vertex with its piece's matrix.

/** `positionNode` that puts each piece in its place, in world space. */
const place = (swells: boolean) => Fn(() => {
  const matrix = mat4(pieceTexel(0, pieceRow), pieceTexel(1, pieceRow), pieceTexel(2, pieceRow), pieceTexel(3, pieceRow)).toVar();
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

/** Merges the pieces' vertices once. Each draw() then adds a mesh of some of them to `parent`. */
export function createBatch<T extends Piece>(pieces: T[], parent: Group) {
  const names = ['position', 'normal', 'rest'];
  const total = pieces.reduce((sum, { mesh }) => sum + mesh.geometry.attributes.position.count, 0);
  const arrays = names.map(() => new Float32Array(total * 3));
  const rows = new Float32Array(total);
  const starts: number[] = [];
  let start = 0;
  for (const piece of pieces) {
    const { attributes } = piece.mesh.geometry;
    names.forEach((name, k) => arrays[k].set((attributes[name] ?? attributes.position).array, start * 3)); // only the crow has `rest`
    starts.push(start);
    const end = start + attributes.position.count;
    rows.fill(rowOf(piece), start, end);
    start = end;
  }
  const shared = arrays.map(array => new Float32BufferAttribute(array, 3));
  const rowAttribute = new Float32BufferAttribute(rows, 1);

  return {
    /** What the ink outline needs, which takes a while to work out. */
    async addSwell(includes: (piece: T) => boolean) {
      const swell = new Float32Array(total * 3);
      for (const [i, piece] of pieces.entries()) {
        await breathe();
        if (includes(piece)) swell.set(getSwell(piece.mesh.geometry), starts[i] * 3);
      }
      return new Float32BufferAttribute(swell, 3);
    },

    draw(material: Material, includes: (piece: T) => boolean = () => true, swell?: Float32BufferAttribute) {
      const geometry = new BufferGeometry();
      names.forEach((name, k) => geometry.setAttribute(name, shared[k]));
      geometry.setAttribute('piece', rowAttribute);
      if (swell) geometry.setAttribute('swell', swell);
      const index: number[] = [];
      pieces.forEach((piece, i) => {
        if (!includes(piece)) return;
        const { index: own, attributes } = piece.mesh.geometry;
        for (const vertex of own?.array ?? range(attributes.position.count)) index.push(vertex + starts[i]);
      });
      geometry.setIndex(index);

      const mesh = new Mesh(geometry, material);
      mesh.frustumCulled = false;
      mesh.matrixWorldAutoUpdate = false; // the pieces' matrices are in world space already
      mesh.userData.isBatch = true;
      parent.add(mesh);
      return mesh;
    },
  };
}
