/** Everything the sort needs to know once. `parts` is the row in partTable.ts, or -1 for the landscape. */
export interface SortData {
  x: Float32Array<ArrayBuffer>;
  y: Float32Array<ArrayBuffer>;
  z: Float32Array<ArrayBuffer>;
  parts: Int16Array<ArrayBuffer>;
}

/** And for every sort. */
export interface SortJob {
  /** 16 numbers a part. */
  matrices: Float32Array<ArrayBuffer>;
  /** The camera's inverse world matrix. */
  view: Float32Array<ArrayBuffer>;
  count: number;
  landscapeTurn: number;
  /** Filled with splat numbers, back to front. */
  order: Float32Array<ArrayBuffer>;
}

const DEPTH_BINS = 8192;

/** A counting sort on view depth. Runs in depthSort.worker.ts, and on the page for ?still. */
export function createDepthSorter({ x: px, y: py, z: pz, parts }: SortData) {
  const depths = new Float32Array(px.length);
  const bins = new Uint32Array(DEPTH_BINS + 1);

  return ({ matrices, view, count, landscapeTurn, order }: SortJob) => {
    const a = view[2], b = view[6], c = view[10], d = view[14];
    // what each part's matrix does to depth, worked out once a part and not once a splat
    const partCount = matrices.length / 16;
    const rows = new Float32Array(partCount * 4);
    for (let i = 0; i < partCount; i++) for (let k = 0; k < 4; k++) {
      const m = i * 16 + k * 4;
      rows[i * 4 + k] = a * matrices[m] + b * matrices[m + 1] + c * matrices[m + 2] + (k === 3 ? d : 0);
    }
    // the view direction as the turned landscape sees it, which saves turning every splat
    const cos = Math.cos(landscapeTurn), sin = Math.sin(landscapeTurn);
    const landA = a * cos - c * sin, landC = a * sin + c * cos;

    let nearest = -1e9, farthest = 1e9;
    for (let i = 0; i < count; i++) {
      const row = parts[i] * 4;
      const depth = row >= 0 // negative in front of the camera
        ? rows[row] * px[i] + rows[row + 1] * py[i] + rows[row + 2] * pz[i] + rows[row + 3]
        : landA * px[i] + b * py[i] + landC * pz[i] + d;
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
