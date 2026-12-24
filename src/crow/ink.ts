import {
  attribute, distance, dot, Fn, fract, If, int, max, mix, normalize, normalGeometry, normalWorld, positionLocal,
  cameraPosition, positionWorld, screenCoordinate, select, sin, smoothstep, uniform, uniformArray, vec2, vec3, vec4,
} from 'three/tsl';
import {
  BackSide, type BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshBasicNodeMaterial, type Node, Vector4,
} from 'three/webgpu';
import { range } from '../math';
import { pixelRatio, toSRGB } from '../screenOutput';
import { KIND } from './surfaces';

// The look of Mis-Wired: a black and white world with ink outlines, which gets covered in flat paint.

/** Red, blue, yellow and green, as the game's players leave them. */
export const PAINTS = ['#f0243f', '#2f6bff', '#ffc21f', '#6cc424'].map(c => new Color(c));

/** 0 to 1: how much of the picture is drawn in ink. */
export const inked = uniform(0);

/** A multiple of the number of paints, so each keeps its colour when it is replaced. */
export const SPLATTERS = 24;
/** Where paint has landed, in the assembled crow's space. w is the radius. */
const splatters = range(SPLATTERS).map(() => new Vector4());
const splatterNodes = uniformArray(splatters, 'vec4');
const paintNodes = uniformArray(PAINTS, 'color');

/** -1 to 1, smooth and uneven. Much cheaper than real noise, and enough for the edge of a splash. */
const uneven = (p: Node<'vec3'>) => sin(p.x.add(sin(p.y.mul(1.3).add(p.z)).mul(1.7)))
  .mul(sin(p.y.mul(1.1).add(sin(p.z.mul(.9).sub(p.x)).mul(1.5)))).add(sin(p.z.mul(1.2).add(p.x.mul(.7))).mul(.4)).mul(.75);

/** Comic dots: 0 in the middle of each dot, 1 in the corners between them. */
const dots = (() => {
  const p = screenCoordinate.xy.div(pixelRatio.mul(5));
  const turned = vec2(p.x.add(p.y), p.y.sub(p.x)).mul(.7071);
  return fract(turned).sub(.5).length().mul(1.4142);
})();

/** 1 where `amount` covers the dot pattern. */
const dotted = (amount: Node<'float'>) => smoothstep(-.12, .12, amount.sub(dots.mul(.86).add(.07)));

/** Every material switches to ink through the same growing dots. */
export const withInk = (base: Node<'vec4'>, ink: Node<'vec4'>) => mix(base, ink, dotted(inked.mul(1.3).sub(.15)));

const LIGHT = normalize(vec3(.35, .8, .55));

/** Three flat tones with dots in between: [shade, middle, light]. */
function tones({ x: shade, y: middle, z: light }: Node<'vec4'>) {
  const view = normalize(cameraPosition.sub(positionWorld));
  const diffuse = dot(normalWorld, LIGHT).mul(.5).add(.5);
  const shine = max(dot(normalWorld, normalize(LIGHT.add(view))), 0).pow(14);
  const lit = dotted(smoothstep(.42, .72, diffuse));
  const bright = dotted(smoothstep(.35, .8, shine));
  return { grey: mix(mix(vec3(shade), vec3(middle), lit), vec3(light), bright), lit, bright };
}

/** `outputNode` for the crow once it is inked. `ink` and `marks` are columns 6 and 7 of partTable.ts. */
export const inkOutput = (base: Node<'vec4'>, ink: Node<'vec4'>, marks: Node<'vec4'>) => Fn(() => {
  const result = vec4(base).toVar();
  If(inked.greaterThan(.001), () => {
    const { grey, lit, bright } = tones(ink);
    const color = vec3(grey).toVar();
    const is = (kind: number) => ink.w.sub(kind).abs().lessThan(.5);
    const shaded = (paint: Node<'vec3'>) => mix(paint.mul(mix(.62, 1.08, lit)), vec3(1), bright.mul(.85));
    If(is(KIND.yellow), () => { color.assign(shaded(vec3(PAINTS[2].r, PAINTS[2].g, PAINTS[2].b))); });
    If(is(KIND.red), () => { color.assign(shaded(vec3(PAINTS[0].r, PAINTS[0].g, PAINTS[0].b))); });
    If(is(KIND.eye), () => { color.assign(select(normalGeometry.z.abs().greaterThan(.8), vec3(.005), color)); }); // a pupil
    // only a skin piece has marks, and they are packed, so most pixels stop at the first one
    If(marks.x.greaterThan(.5), () => {
      const rest = attribute<'vec3'>('rest', 'vec3');
      const ragged = uneven(rest.mul(11)).mul(.075).add(uneven(rest.mul(27)).mul(.035)).toVar();
      for (const mark of [marks.x, marks.y, marks.z, marks.w]) If(mark.greaterThan(.5), () => {
        const i = int(mark.sub(.5)).toVar();
        const splatter = vec4(splatterNodes.element(i) as unknown as Node<'vec4'>).toVar();
        const inside = splatter.w.sub(distance(rest, splatter.xyz)).add(ragged.mul(smoothstep(0, .2, splatter.w))).toVar();
        If(inside.greaterThan(-.02).and(splatter.w.greaterThan(0)), () => {
          const cover = dotted(smoothstep(-.02, .13, inside)).mul(smoothstep(0, .02, splatter.w));
          color.assign(mix(color, shaded(paintNodes.element(i.mod(PAINTS.length)) as unknown as Node<'vec3'>), cover));
        });
      });
    });
    result.assign(withInk(base, vec4(toSRGB(color), 1)));
  });
  return result;
})();

/** For things around the crow: flat tones by which way they face. No lighting, which ink would only throw away. */
const facing = dotted(smoothstep(.7, .88, dot(normalWorld, LIGHT).mul(.5).add(.5)));
export const flatInk = (shade: number, light: number) => vec4(vec3(mix(shade, light, facing)), 1);

/** The same, with paint spilled on it around the middle. */
export const spilledInk = (shade: number, light: number) => {
  const place = positionLocal.xz;
  const ragged = uneven(vec3(place.mul(8), 3)).mul(.07);
  let color: Node<'vec3'> = flatInk(shade, light).rgb;
  const spills: [number, number, number, number][] = [
    [.55, .5, .42, 1], [-.5, .55, .36, 0], [.7, -.45, .34, 3], [-.65, -.4, .4, 2], [.05, .95, .24, 2], [-.95, .1, .22, 1], [1, .1, .2, 0],
  ];
  for (const [x, z, radius, paint] of spills) {
    const { r, g, b } = PAINTS[paint];
    const inside = inked.mul(radius).sub(distance(place, vec2(x, z))).add(ragged);
    const cover = dotted(smoothstep(-.03, .12, inside)).mul(smoothstep(.5, .7, inked));
    color = mix(color, toSRGB(vec3(r, g, b)).mul(facing.mul(.2).add(.85)), cover);
  }
  return vec4(color, 1);
};

/** `positionNode` that thickens a shape as the ink comes in. Needs addSwell(). */
export const swollen = positionLocal.add(attribute<'vec3'>('swell', 'vec3').mul(inked.mul(.021)));

const standOutline = (() => {
  const material = new MeshBasicNodeMaterial({ color: '#050506', side: BackSide });
  material.positionNode = swollen;
  return material;
})();

/** The direction each corner moves to thicken the shape, the same for all vertices that share it. */
export function getSwell(geometry: BufferGeometry): Float32Array {
  const { position, normal } = geometry.attributes;
  const sums = new Map<string, number[]>();
  const keys = range(position.count).map(i =>
    `${Math.round(position.getX(i) * 5000)},${Math.round(position.getY(i) * 5000)},${Math.round(position.getZ(i) * 5000)}`);
  keys.forEach((key, i) => {
    const sum = sums.get(key) ?? [0, 0, 0];
    sum[0] += normal.getX(i);
    sum[1] += normal.getY(i);
    sum[2] += normal.getZ(i);
    sums.set(key, sum);
  });
  return Float32Array.from(keys.flatMap(key => {
    const sum = sums.get(key)!;
    const length = Math.hypot(...sum) || 1;
    return sum.map(v => v / length);
  }));
}

/** A black shell around a mesh that shows only past its edges. */
export function createOutline(mesh: Mesh): Mesh {
  mesh.geometry.setAttribute('swell', new Float32BufferAttribute(getSwell(mesh.geometry), 3));
  const outline = new Mesh(mesh.geometry, standOutline);
  outline.visible = false;
  mesh.add(outline);
  return outline;
}

/** Sets where paint number `i` is. Its colour follows from `i`. */
export function setSplatter(i: number, x: number, y: number, z: number, radius: number) {
  splatters[i % SPLATTERS].set(x, y, z, radius);
}
