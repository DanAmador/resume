import {
  bool, floor, Fn, If, fract, hash, mix, mx_fractal_noise_float, mx_noise_float, normalView, positionView,
  positionViewDirection, positionWorld, sin, smoothstep, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { DoubleSide, type MeshPhysicalMaterialParameters, MeshPhysicalNodeMaterial } from 'three/webgpu';
import { screenOutput, toSRGB } from '../screenOutput';
import { inkOutput, outlineMaterial } from './ink';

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
  gloss: physical('#ffffff', 0, .42, { clearcoat: 1, clearcoatRoughness: .16 }),
};

export type MaterialName = keyof typeof MATERIALS;
export const MATERIAL_NAMES = Object.keys(MATERIALS) as MaterialName[];

/** The outside of the bird. Everything else is mechanism. */
export const isSkin = (name: MaterialName) => name === 'shell' || name === 'feather' || name === 'beak';

/**
 * A world x position, shared by every crow material and the splats.
 * Mesh to the left of it is cut away, and splats show there instead.
 */
export const sweep = uniform(-9);

/** Distance to the right of the sweep, with a ragged edge. */
const pastSweep = positionWorld.x.sub(sweep)
  .sub(sin(positionWorld.y.mul(9).add(positionWorld.z.mul(7))).mul(.12))
  .sub(sin(positionWorld.y.mul(23)).mul(.07));

/** `maskNode` for everything the sweep cuts away. */
export const cutAway = pastSweep.greaterThanEqual(0);
outlineMaterial.maskNode = cutAway;

/** The cut edge glows. */
const sweepGlow = vec3(1, .62, .2).mul(1.6).mul(smoothstep(0, .09, pastSweep).oneMinus());

/** 0 to 1: how much of the skin is a window onto somewhere else. */
export const otherworld = uniform(0);
/** Seconds, for the slow drift behind that window. */
export const otherworldTime = uniform(0);

/** One star at most in each cell of a grid. */
function stars(cells: number, drift: number, size: number) {
  // the same for every part, so the sky stays put while the crow moves in front of it
  const sky = positionView.xy.div(positionView.z).mul(cells).add(vec2(otherworldTime.mul(drift), 0));
  const cell = floor(sky);
  const seed = cell.x.add(cell.y.mul(157)).add(20000);
  const place = vec2(hash(seed), hash(seed.add(.37))).mul(.6).add(.2);
  const twinkle = sin(otherworldTime.mul(1.7).add(hash(seed.add(.71)).mul(40))).mul(.3).add(.7);
  return smoothstep(0, size, fract(sky).distance(place)).oneMinus()
    .mul(smoothstep(.45, 1, hash(seed.add(.53)))).mul(twinkle);
}

/** Stars and a nebula, with green light around every edge. */
function createOtherworld() {
  const sky = vec3(positionView.xy.div(positionView.z).mul(9), otherworldTime.mul(.03));
  const cloud = smoothstep(-.25, .75, mx_fractal_noise_float(sky, 3));
  const nebula = mix(vec3(.004, .006, .018), vec3(.11, .015, .2), cloud)
    .add(vec3(0, .11, .09).mul(smoothstep(.1, .8, mx_noise_float(sky.mul(1.7).add(7)))));
  const light = stars(70, .25, .16).mul(1.4).add(stars(130, .6, .2).mul(.7));
  const rim = normalView.dot(positionViewDirection).abs().oneMinus();
  const edge = vec3(.12, 1, .42).mul(rim.pow(3.2)).mul(.85);
  return nebula.add(vec3(.85, 1, .92).mul(light)).add(edge);
}

/** `outputNode` for the skin: it burns away to the other side in patches. */
const skinOutput = Fn(() => {
  const color = vec4(screenOutput).toVar();
  If(otherworld.greaterThan(.001), () => { // costly, so only where it shows
    const patch = mx_noise_float(positionWorld.mul(2.6)).mul(.5).add(.5);
    const past = otherworld.mul(1.3).sub(.15).sub(patch);
    const burn = smoothstep(.07, 0, past.abs()).mul(smoothstep(0, .05, otherworld)).mul(smoothstep(.95, 1, otherworld).oneMinus());
    const window = vec4(toSRGB(createOtherworld().add(vec3(.3, 1, .3).mul(burn))), 1);
    // some of the real light stays, so the feathers keep their shape
    color.assign(mix(color, window.add(vec4(color.rgb.mul(.28), 0)), smoothstep(-.02, .02, past)));
  });
  return color;
})();

const OUTPUTS = Object.fromEntries(MATERIAL_NAMES.map(name =>
  [name, inkOutput(name, isSkin(name) ? skinOutput : screenOutput, isSkin(name))])) as Record<MaterialName, ReturnType<typeof inkOutput>>;

/** Before any paint. */
export const baseColorOf = (name: MaterialName) => MATERIALS[name].color.clone();

/** A new material that takes part in every look: splats, ink and otherworld. */
export function createMaterial(name: MaterialName): MeshPhysicalNodeMaterial {
  const material = MATERIALS[name].clone();
  material.maskNode = cutAway;
  material.maskShadowNode = bool(true); // the splats cast no shadow, so the cut-away mesh still does
  material.emissiveNode = sweepGlow;
  material.outputNode = OUTPUTS[name];
  return material;
}
