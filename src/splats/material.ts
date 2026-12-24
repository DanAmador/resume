import {
  attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, cross, dot, exp, float, Fn, If, int, ivec2,
  mat4, max, mix, normalize, positionGeometry, pow, select, sin, smoothstep, step, textureLoad, uniform, varyingProperty,
  vec2, vec3, vec4,
} from 'three/tsl';
import { type DataTexture, DoubleSide, type Node, NodeMaterial } from 'three/webgpu';
import { sweep } from '../crow/materials';
import { toSRGB } from '../screenOutput';

type Float = Node<'float'>;
type Vec3 = Node<'vec3'>;

/** How far each quad reaches, in standard deviations of its Gaussian. */
const QUAD_REACH = 2.6;

export const splatUniforms = {
  /** 0 to 1: how much of the landscape has gathered. */
  land: uniform(0),
  /** The landscape's rotation about the waymarker, in radians. */
  landTurn: uniform(0),
  /** 1 draws solid discs in linear colour for the lens, instead of soft Gaussians for the screen. */
  raw: uniform(0),
  time: uniform(0),
};
const { land, landTurn, raw, time } = splatUniforms;

const turnY = (v: Vec3, angle: Float) => vec3(
  v.x.mul(cos(angle)).add(v.z.mul(sin(angle))),
  v.y,
  v.z.mul(cos(angle)).sub(v.x.mul(sin(angle))),
);

/** Simple lighting, with a blue-to-violet film standing in for iridescence. */
function shadeCrow(position: Vec3, normal: Vec3, tint: Vec3, partColor: Node<'vec4'>) {
  const unpaintedSkin = partColor.a;
  const view = normalize(cameraPosition.sub(position));
  const facing = select(dot(normal, view).lessThan(0), normal.negate(), normal);
  const fresnel = max(dot(facing, view), 0).oneMinus();
  const diffuse = max(dot(facing, normalize(vec3(.4, .8, .5))), 0);
  const halfway = normalize(normalize(vec3(-.3, .75, .6)).add(view));
  const specular = pow(max(dot(facing, halfway), 0), 18);
  const film = mix(vec3(.004, .045, .075), vec3(.06, .018, .12), smoothstep(.15, .8, fresnel));
  const color = partColor.rgb.mul(diffuse.mul(1.1).add(.35)).mul(tint)
    .add(film.mul(unpaintedSkin).mul(diffuse.add(.35)).mul(tint))
    .add(vec3(.75, .85, 1).mul(specular).mul(mix(.75, tint.r.mul(.3), unpaintedSkin)));
  return { color, facing };
}

const shadeLandscape = (normal: Vec3, tint: Vec3) =>
  tint.mul(max(dot(normalize(normal), normalize(vec3(.35, .8, .5))), 0).mul(.62).add(.72));

/**
 * `splatData` has four texels a splat: see packSplats(). `partData` has five a part:
 * the matrix columns, then the colour with 1 in alpha for unpainted skin.
 */
export function createSplatMaterial(splatData: DataTexture, partData: DataTexture): NodeMaterial {
  const width = splatData.image.width;
  const vCorner = varyingProperty('vec2', 'vCorner');
  const vColor = varyingProperty('vec3', 'vColor');

  const vertex = Fn(() => {
    const splat = int(attribute<'float'>('splatIndex', 'float').add(.5));
    const texel = (offset: number) => {
      const i = splat.mul(4).add(offset);
      return textureLoad(splatData, ivec2(i.mod(width), i.div(width))).toVar();
    };
    const positionPart = texel(0);
    const tangentSize = texel(1);
    const normalSize = texel(2);
    const colorRandom = texel(3);

    const position = positionPart.xyz.toVar();
    const tangent = tangentSize.xyz.toVar();
    const normal = normalSize.xyz.toVar();
    const color = colorRandom.rgb.toVar();
    const random = colorRandom.a;
    const scale = float(1).toVar();
    const stretch = float(1).toVar(); // the part's own scale

    If(positionPart.w.greaterThanEqual(0), () => {
      const part = int(positionPart.w.add(.5));
      const partTexel = (i: number) => textureLoad(partData, ivec2(int(i), part));
      const matrix = mat4(partTexel(0), partTexel(1), partTexel(2), partTexel(3)).toVar();
      position.assign(matrix.mul(vec4(position, 1)).xyz);
      tangent.assign(matrix.mul(vec4(tangent, 0)).xyz);
      normal.assign(normalize(matrix.mul(vec4(normal, 0)).xyz));
      stretch.assign(tangent.length());

      const { color: lit, facing } = shadeCrow(position, normal, colorRandom.rgb, partTexel(4).toVar());
      color.assign(lit);
      normal.assign(facing);

      // new splats drop in from just off the surface as the sweep passes
      scale.assign(smoothstep(0, .35, sweep.sub(position.x).add(random.sub(.5).mul(.3))));
      const missing = scale.oneMinus();
      position.addAssign(normal.mul(missing).mul(.5).add(vec3(0, missing.mul(.25), 0)));
      position.addAssign(normal.mul(sin(time.mul(1.4).add(random.mul(40))).mul(.012)));
    }).Else(() => {
      // the landscape gathers from the middle outward
      const radius = position.xz.length().div(3.7);
      scale.assign(smoothstep(0, 1, land.mul(2.1).sub(radius.mul(.75)).sub(random.mul(.35))));
      const scatter = vec3(sin(random.mul(90)).mul(2), random.mul(3).add(1.5), cos(random.mul(70)).mul(2));
      position.addAssign(scatter.mul(scale.oneMinus()));

      // wind: only upright splats, and not the waymarker
      position.x.addAssign(
        sin(time.mul(1.1).add(position.x.mul(2)).add(position.z)).mul(.018)
          .mul(smoothstep(-2.95, -2, position.y))
          .mul(step(.001, tangent.y.abs()))
          .mul(step(1, position.x.abs().add(position.z.abs().mul(.5)))),
      );

      // turn the whole scene about the waymarker, before lighting so the sun stays put
      position.assign(turnY(position, landTurn));
      tangent.assign(turnY(tangent, landTurn));
      normal.assign(turnY(normal, landTurn));
      color.assign(shadeLandscape(normal, colorRandom.rgb));
    });

    const corner = positionGeometry.xy.mul(QUAD_REACH);
    vCorner.assign(corner);
    vColor.assign(color);

    const size = scale.mul(mix(1, .62, raw));
    position.addAssign(tangent.mul(corner.x).mul(tangentSize.w).mul(size));
    position.addAssign(normalize(cross(normal, tangent)).mul(corner.y).mul(normalSize.w).mul(size).mul(stretch));

    const clip = cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(position, 1));
    return select(scale.greaterThan(.001), clip, vec4(2, 2, 2, 1)); // off screen until it has a size
  });

  const fragment = Fn(() => {
    const r = dot(vec2(vCorner), vCorner);
    const isRaw = raw.greaterThan(.5);
    const gaussian = exp(r.mul(-.5)).mul(.96);
    select(isRaw, r.greaterThan(2.6), gaussian.lessThan(.035)).discard();
    const disc = select(r.greaterThan(1.7), vColor.mul(.35), vColor.mul(1.5).add(.03)); // with a dark outline
    return select(isRaw, vec4(disc, 1), vec4(toSRGB(vColor), gaussian));
  });

  const material = new NodeMaterial();
  material.vertexNode = vertex();
  material.fragmentNode = fragment();
  material.transparent = true;
  material.depthWrite = false;
  material.side = DoubleSide;
  material.forceSinglePass = true;
  return material;
}
