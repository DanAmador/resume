import { Color } from 'three/webgpu';

/** How the ink look treats a surface: paint sticks to skin, eyes get a pupil, some metal keeps a flat colour. */
export const KIND = { plain: 0, skin: 1, eye: 2, yellow: 3, red: 4 };

interface Surface {
  color: Color;
  metalness: number;
  roughness: number;
  clearcoat: number;
  iridescence: number;
  /** Shade, middle and light in ink, before any paint. */
  tones: [number, number, number];
  kind: number;
}

const surface = (
  color: string, metalness: number, roughness: number, clearcoat: number, iridescence: number,
  tones: Surface['tones'], kind = KIND.plain,
): Surface => ({ color: new Color(color), metalness, roughness, clearcoat, iridescence, tones, kind });

/** Everything the crow is made of. These are numbers in partTable.ts, not materials, so one shader draws them all. */
export const SURFACES = {
  shell: surface('#101216', .55, .34, 1, .6, [.012, .06, .82], KIND.skin),
  feather: surface('#14161c', .7, .36, .6, .9, [.012, .045, .75], KIND.skin),
  beak: surface('#1b1c1e', .8, .28, 0, 0, [.09, .42, .95], KIND.skin),
  steel: surface('#a9adb0', 1, .26, 0, 0, [.2, .7, 1]),
  brass: surface('#c1924a', 1, .27, 0, 0, [.2, .7, 1], KIND.yellow),
  copper: surface('#c8683d', 1, .3, 0, 0, [.2, .7, 1], KIND.red),
  glass: surface('#050506', .1, .04, 1, 0, [.9, 1, 1], KIND.eye),
  hot: surface('#e4481f', .1, .4, 0, 0, [.01, .01, .01]),
  gloss: surface('#ffffff', 0, .42, 1, 0, [.2, .7, 1]),
};

export type SurfaceName = keyof typeof SURFACES;

/** The outside of the bird. Everything else is mechanism. */
export const isSkin = (name: SurfaceName) => SURFACES[name].kind === KIND.skin;
