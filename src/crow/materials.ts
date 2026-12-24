import {
  bool, cameraPosition, cos, exp, floor, Fn, If, fract, hash, mix, mx_noise_float, normalView, normalWorld,
  positionViewDirection, positionWorld, sin, smoothstep, uniform, varying, vec3, vec4,
} from 'three/tsl';
import {
  BackSide, DoubleSide, Matrix4, MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, type Node,
  type NodeMaterial, type Object3D,
} from 'three/webgpu';
import { isSmallScreen } from '../dom';
import { vec } from '../math';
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
const otherworld = uniform(0);
/** Seconds, for the slow drift behind that window. */
const otherworldTime = uniform(0);
/** From the world to the crow's own space, where that place is. */
const intoCrow = uniform(new Matrix4());

/** Call once the crow is in place. */
export function setOtherworld(amount: number, time: number, crow: Object3D) {
  otherworld.value = amount;
  otherworldTime.value = time;
  intoCrow.value.copy(crow.matrixWorld).invert();
}

/** The middle of the crow, in its own space. */
const MIDDLE = uniform(vec(.12, .6));

/**
 * Stars on a sphere around the crow's middle, seen through its skin. The sphere is a real place, so the stars
 * shift against the skin and against other spheres as the crow or the camera moves, and grow as it comes closer.
 * `from` is on the skin and `ray` points inward.
 */
function stars(from: Node<'vec3'>, ray: Node<'vec3'>, radius: number, cells: number, drift: number) {
  const along = from.dot(ray);
  const far = along.mul(along).sub(from.dot(from)).add(radius * radius).max(0).sqrt().sub(along);
  const { x, y, z } = from.add(ray.mul(far)).div(radius);
  const angle = otherworldTime.mul(drift);
  const sky = vec3(x.mul(cos(angle)).add(z.mul(sin(angle))), y, z.mul(cos(angle)).sub(x.mul(sin(angle)))).mul(cells).toVar();
  // one star at most in each cell of a grid
  const cell = floor(sky);
  const seed = cell.x.add(cell.y.mul(101)).add(cell.z.mul(10201)).add(600000).mul(5).toVar();
  const random = (i: number) => hash(seed.add(i));
  const place = vec3(random(0), random(1), random(2)).mul(.56).add(.22);
  const size = random(3).mul(.14).add(.08);
  const twinkle = sin(otherworldTime.mul(1.7).add(random(4).mul(40))).mul(.3).add(.7);
  return smoothstep(0, size, fract(sky).distance(place)).oneMinus().mul(twinkle);
}

/** Space inside the crow: glowing gas around a bright core, stars at three depths, and green light around every edge. */
function createOtherworld() {
  const from = intoCrow.mul(vec4(positionWorld, 1)).xyz.sub(MIDDLE).toVar();
  const eye = intoCrow.mul(vec4(cameraPosition, 1)).xyz.sub(MIDDLE);
  const ray = from.sub(eye).normalize().toVar();

  // three slices through the same gas, each farther in
  const gas = (depth: number, scale: number) =>
    smoothstep(-.1, .6, mx_noise_float(from.add(ray.mul(depth)).mul(scale).add(otherworldTime.mul(.04))));
  const near = gas(.35, 1.9), middle = gas(1.1, 1.5), far = gas(2.2, 1.1);
  const missed = from.add(ray.mul(from.dot(ray).negate().max(0))); // where the ray passes closest to the middle
  const core = exp(missed.dot(missed).mul(-7));

  const light = stars(from, ray, 3, 15, .02).mul(1.3)
    .add(stars(from, ray, 6, 24, .012).mul(.9))
    .add(stars(from, ray, 13, 40, .006).mul(.6));
  const deep = vec3(.004, .006, .018)
    .add(vec3(.1, .012, .2).mul(far))
    .add(vec3(0, .07, .075).mul(middle))
    .add(vec3(.95, .5, .8).mul(light))
    .add(vec3(.12, .3, .42).mul(light));
  const rim = normalView.dot(positionViewDirection).abs().oneMinus();
  return deep.add(vec3(.26, .07, .42).mul(core))
    .mul(near.mul(.55).oneMinus()).add(vec3(.02, .006, .045).mul(near)) // the nearest gas dims what is behind it
    .add(vec3(.12, 1, .42).mul(rim.pow(3.2)).mul(.85));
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
