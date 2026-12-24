import { int, ivec2, textureLoad } from 'three/tsl';
import { type Color, DataTexture, FloatType, type Mesh, type Node, RGBAFormat } from 'three/webgpu';

// One texture with a row for every piece of every crow: where it is, and its colour. The solid crow, its ink
// outline, the alien's extras and the splats all read it, so a piece is posed and uploaded once a frame.

const TEXELS = 5; // four matrix columns, then the colour with 1 in alpha for unpainted skin
const FLOATS = TEXELS * 4;
/** The crow and the alien's extras need about 300. The texture has to exist before the pieces do. */
const MAX_ROWS = 340;

/** Anything with a surface and a matrix to follow. */
export interface Piece {
  /** Its shape and place. Never drawn itself: batch.ts and the splats do that. */
  mesh: Mesh;
  isSkin: boolean;
  /** Its colour now. */
  color: Color;
}

const pieces: Piece[] = [];
const rows = new Map<Piece, number>();
const data = new Float32Array(MAX_ROWS * FLOATS);
const table = new DataTexture(data, TEXELS, MAX_ROWS, RGBAFormat, FloatType);

export const allPieces: readonly Piece[] = pieces;

/** The piece's row, which it gets on the first call. */
export function rowOf(piece: Piece): number {
  let row = rows.get(piece);
  if (row === undefined) {
    row = pieces.length;
    if (row === MAX_ROWS) throw new Error('MAX_ROWS in partTable.ts is too small');
    pieces.push(piece);
    rows.set(piece, row);
  }
  return row;
}

/** Column 0 to 3 is the matrix, 4 the colour. */
export const pieceTexel = (column: number, row: Node<'int'>) => textureLoad(table, ivec2(int(column), row));

/** Call once a frame, when all world matrices are up to date. `paint` is 0 to 1. */
export function uploadPieces(paint: number) {
  for (let i = 0; i < pieces.length; i++) {
    const { mesh, color, isSkin } = pieces[i];
    const at = i * FLOATS;
    data.set(mesh.matrixWorld.elements, at);
    data[at + 16] = color.r;
    data[at + 17] = color.g;
    data[at + 18] = color.b;
    data[at + 19] = isSkin ? 1 - paint : 0;
  }
  table.needsUpdate = true;
}
