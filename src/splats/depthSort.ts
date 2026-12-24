/** Which side of a splat can be seen. */
export const SIDES = {
  /** Both. */
  open: 0,
  /** Only the front, because it lies on a solid. */
  solid: 1,
  /** Only the front while the crow is whole: feathers and armour are thin, but cover each other. */
  plate: 2,
} as const;

/** Everything the sort needs to know once. `parts` is the row in partTable.ts, or -1 for the landscape. */
export interface SortData {
  positions: Float32Array<ArrayBuffer>;
  normals: Float32Array<ArrayBuffer>;
  parts: Int16Array<ArrayBuffer>;
  sides: Uint8Array<ArrayBuffer>;
}

/** And for every sort. */
export interface SortJob {
  /** 16 numbers a part. */
  matrices: Float32Array<ArrayBuffer>;
  /** The camera's inverse world matrix. */
  view: Float32Array<ArrayBuffer>;
  /** Where the camera is. */
  eye: [number, number, number];
  withLandscape: boolean;
  landscapeTurn: number;
  /** The uniforms `land` and `sweep`: what is past them has no size yet. */
  land: number;
  sweep: number;
  /** Whether every plate is in its place. */
  isWhole: boolean;
  /** Filled with the numbers of the splats to draw, back to front. */
  order: Float32Array<ArrayBuffer>;
  /** Filled with how many those are. */
  count: number;
}

const DEPTH_BINS = 8192;
/** How far past edge-on a splat must face before it is left out, as a cosine. */
const TURNED_AWAY = .12;

/** Leaves out what can't be seen, then does a counting sort on view depth. Runs in depthSort.worker.ts, and on the page for ?still. */
export function createDepthSorter({ positions, normals, parts, sides }: SortData) {
  const total = parts.length;
  const depths = new Float32Array(total);
  const kept = new Uint32Array(total);
  const bins = new Uint32Array(DEPTH_BINS + 1);
  /** From the waymarker, as material.ts measures it. */
  const radii = Float32Array.from(parts, (_, i) => Math.hypot(positions[i * 3], positions[i * 3 + 2]) / 3.7 * .75);

  return (job: SortJob) => {
    const { matrices, view, eye, landscapeTurn, order, sweep } = job;
    const a = view[2], b = view[6], c = view[10], d = view[14];
    // worked out once a part and not once a splat: what its matrix does to depth and to x, and the eye in its space
    const partCount = matrices.length / 16;
    const rows = new Float32Array(partCount * 12);
    for (let i = 0; i < partCount; i++) {
      const m = i * 16, r = i * 12;
      const dx = eye[0] - matrices[m + 12], dy = eye[1] - matrices[m + 13], dz = eye[2] - matrices[m + 14];
      const size = matrices[m] ** 2 + matrices[m + 1] ** 2 + matrices[m + 2] ** 2 || 1; // the scale is even
      for (let k = 0; k < 4; k++) {
        const column = m + k * 4;
        rows[r + k] = a * matrices[column] + b * matrices[column + 1] + c * matrices[column + 2] + (k === 3 ? d : 0);
        rows[r + 4 + k] = matrices[column];
        if (k < 3) rows[r + 8 + k] = (dx * matrices[column] + dy * matrices[column + 1] + dz * matrices[column + 2]) / size;
      }
      if (size < 1e-5) rows[r + 7] = Infinity; // shrunk away, so past any sweep
      rows[r + 11] = -TURNED_AWAY * Math.hypot(rows[r + 8], rows[r + 9], rows[r + 10]);
    }
    // the view direction as the turned landscape sees it, which saves turning every splat
    const cos = Math.cos(landscapeTurn), sin = Math.sin(landscapeTurn);
    const landA = a * cos - c * sin, landC = a * sin + c * cos;
    const landReach = job.land * 2.1;
    const lastOneSided = job.isWhole ? SIDES.plate : SIDES.solid;

    let nearest = -1e9, farthest = 1e9, count = 0;
    for (let i = 0; i < total; i++) {
      const x = positions[i * 3], y = positions[i * 3 + 1], z = positions[i * 3 + 2];
      let depth: number; // negative in front of the camera
      if (parts[i] >= 0) {
        const r = parts[i] * 12;
        if (rows[r + 4] * x + rows[r + 5] * y + rows[r + 6] * z + rows[r + 7] > sweep + .2) continue;
        const side = sides[i];
        if (side > 0 && side <= lastOneSided) {
          const facing = normals[i * 3] * (rows[r + 8] - x) + normals[i * 3 + 1] * (rows[r + 9] - y) + normals[i * 3 + 2] * (rows[r + 10] - z);
          if (facing < rows[r + 11]) continue;
        }
        depth = rows[r] * x + rows[r + 1] * y + rows[r + 2] * z + rows[r + 3];
      } else {
        if (!job.withLandscape || radii[i] > landReach) continue;
        depth = landA * x + b * y + landC * z + d;
      }
      depths[count] = depth;
      kept[count++] = i;
      if (depth < farthest) farthest = depth;
      if (depth > nearest) nearest = depth;
    }

    const toBin = (DEPTH_BINS - 1) / (nearest - farthest || 1);
    bins.fill(0);
    for (let i = 0; i < count; i++) bins[((depths[i] - farthest) * toBin | 0) + 1]++;
    for (let i = 1; i <= DEPTH_BINS; i++) bins[i] += bins[i - 1];
    for (let i = 0; i < count; i++) order[bins[(depths[i] - farthest) * toBin | 0]++] = kept[i];
    job.count = count;
  };
}
