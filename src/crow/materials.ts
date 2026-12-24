import {
  bool, floor, Fn, If, fract, hash, mix, mx_fractal_noise_float, mx_noise_float, normalView, normalWorld, positionView,
  positionViewDirection, positionWorld, sin, smoothstep, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import {
  BackSide, DoubleSide, MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, type NodeMaterial,
} from 'three/webgpu';
import { isSmallScreen } from '../dom';
import { screenOutput, toSRGB } from '../screenOutput';
import { forPieces } from './batch';
import { inked, inkOutput } from './ink';
import { pieceRow, pieceTexel } from './partTable';
import { KIND } from './surfaces';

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

/** What one piece is made of, the same for all its vertices. See partTable.ts. */
const color = varying(pieceTexel(4, pieceRow).rgb);
const shine = varying(pieceTexel(5, pieceRow));
const ink = varying(pieceTexel(6, pieceRow));
const marks = varying(pieceTexel(7, pieceRow));
const onSkin = ink.w.sub(KIND.skin).abs().lessThan(.5);

/** The skin burns away to the other side in patches. */
const alienOutput = Fn(() => {
  const result = vec4(screenOutput).toVar();
  If(otherworld.greaterThan(.001).and(onSkin), () => {
    const patch = mx_noise_float(positionWorld.mul(2.6)).mul(.5).add(.5);
    const past = otherworld.mul(1.3).sub(.15).sub(patch);
    const burn = smoothstep(.07, 0, past.abs()).mul(smoothstep(0, .05, otherworld)).mul(smoothstep(.95, 1, otherworld).oneMinus());
    const window = vec4(toSRGB(createOtherworld().add(vec3(.3, 1, .3).mul(burn))), 1);
    // some of the real light stays, so the feathers keep their shape
    result.assign(mix(result, window.add(vec4(result.rgb.mul(.28), 0)), smoothstep(-.02, .02, past)));
  });
  return result;
})();

/** What the skin reflects, teal to violet at the edges: a cheap stand-in for varnish and iridescence. */
const film = (() => {
  const fresnel = normalView.dot(positionViewDirection).abs().oneMinus();
  return mix(vec3(.012, .1, .125), vec3(.13, .045, .24), smoothstep(.1, .75, fresnel)).mul(shine.w).mul(inked.oneMinus());
})();

/** The crow without real lighting, for the moments between ink and splats or graph. Matches the splats' shading. */
const sketch = (() => {
  const diffuse = normalWorld.dot(vec3(.39, .78, .49)).max(0);
  const fresnel = normalView.dot(positionViewDirection).abs().oneMinus();
  const sheen = mix(vec3(.004, .045, .075), vec3(.06, .018, .12), smoothstep(.15, .8, fresnel)).mul(shine.w);
  return color.mul(diffuse.mul(1.1).add(.35)).add(sheen.mul(diffuse.add(.35)));
})();

/** Only 'plain' is needed at first. The others cost more, and can also be cut away by the sweep. */
export type Look = 'plain' | 'ink' | 'alien';
const looks = new Map<Look, NodeMaterial>();

/** The one material of every crow, in the look a chapter needs. */
export function crowMaterial(look: Look): NodeMaterial {
  const known = looks.get(look);
  if (known) return known;
  if (look === 'ink') {
    const flat = new MeshBasicNodeMaterial({ side: DoubleSide });
    flat.outputNode = inkOutput(vec4(toSRGB(sketch.add(sweepGlow)), 1), ink, marks);
    flat.maskNode = cutAway;
    looks.set(look, forPieces(flat));
    return flat;
  }
  let material: MeshStandardNodeMaterial;
  if (isSmallScreen) {
    material = new MeshStandardNodeMaterial();
    material.colorNode = color.add(film);
  } else {
    const full = material = new MeshPhysicalNodeMaterial({ clearcoatRoughness: .2, iridescenceIOR: 1.85, iridescenceThicknessMaximum: 338 });
    full.colorNode = color;
    full.clearcoatNode = shine.z;
    full.iridescenceNode = shine.w.mul(inked.oneMinus());
  }
  material.side = DoubleSide;
  material.metalnessNode = mix(shine.x, .05, inked);
  material.roughnessNode = isSmallScreen ? shine.y.sub(shine.z.mul(.08)) : shine.y;
  if (look === 'plain') material.outputNode = screenOutput;
  else {
    material.outputNode = alienOutput;
    material.maskNode = cutAway;
    material.maskShadowNode = bool(true); // the splats cast no shadow, so the cut-away mesh still does
    material.emissiveNode = sweepGlow;
  }
  looks.set(look, forPieces(material));
  return material;
}

/** The black shell around every part. */
export function outlineMaterial(): NodeMaterial {
  const material = forPieces(new MeshBasicNodeMaterial({ color: '#050506', side: BackSide }), true);
  material.maskNode = cutAway;
  return material;
}
