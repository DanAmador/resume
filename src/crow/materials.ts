import { bool, positionWorld, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import { Color, DoubleSide, type MeshPhysicalMaterialParameters, MeshPhysicalNodeMaterial } from 'three/webgpu';
import { screenOutput } from '../screenOutput';

const physical = (color: string, metalness: number, roughness: number, extra: MeshPhysicalMaterialParameters = {}) =>
  new MeshPhysicalNodeMaterial({ color, metalness, roughness, side: DoubleSide, ...extra });

const MATERIALS = {
  shell: physical('#101216', .55, .34, {
    clearcoat: 1, clearcoatRoughness: .18, iridescence: .6, iridescenceIOR: 1.8, iridescenceThicknessMaximum: 345,
  }),
  feather: physical('#14161c', .7, .36, {
    clearcoat: .6, clearcoatRoughness: .25, iridescence: .9, iridescenceIOR: 1.9, iridescenceThicknessMaximum: 330,
  }),
  beak: physical('#1b1c1e', .8, .28),
  steel: physical('#a9adb0', 1, .26),
  brass: physical('#c1924a', 1, .27),
  copper: physical('#c8683d', 1, .3),
  glass: physical('#050506', .1, .04, { clearcoat: 1 }),
  hot: physical('#e4481f', .1, .4),
};

export type MaterialName = keyof typeof MATERIALS;

/** The outside of the bird. Everything else is mechanism. */
export const isSkin = (name: MaterialName) => name === 'shell' || name === 'feather' || name === 'beak';

export const PAINTS = ['#e0263f', '#2f6fe0', '#f0b323', '#6fae2f'].map(c => new Color(c));

/**
 * A world x position, shared by every crow material and the splats.
 * Mesh to the left of it is cut away, and splats show there instead.
 */
export const sweep = uniform(-9);

/** Distance to the right of the sweep, with a ragged edge. */
const pastSweep = positionWorld.x.sub(sweep)
  .sub(sin(positionWorld.y.mul(9).add(positionWorld.z.mul(7))).mul(.12))
  .sub(sin(positionWorld.y.mul(23)).mul(.07));

/** The cut edge glows. */
const sweepGlow = vec3(1, .62, .2).mul(1.6).mul(smoothstep(0, .09, pastSweep).oneMinus());

/** A separate copy per part, because each part fades to its own paint colour. */
export function createMaterial(name: MaterialName): MeshPhysicalNodeMaterial {
  const material = MATERIALS[name].clone();
  material.maskNode = pastSweep.greaterThanEqual(0);
  material.maskShadowNode = bool(true); // the splats cast no shadow, so the cut-away mesh still does
  material.emissiveNode = sweepGlow;
  material.outputNode = screenOutput;
  return material;
}
