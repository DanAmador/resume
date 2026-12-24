import {
  attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, cos, dot, float, Fn, mix, normalize,
  positionGeometry, positionWorld, select, sin, smoothstep, uniform, varyingProperty, vec2, vec3, vec4,
} from 'three/tsl';
import {
  DoubleSide, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry, LatheGeometry, Mesh, type Node,
  NodeMaterial, Plane, type Ray, Vector2, Vector4,
} from 'three/webgpu';
import { isSmallScreen, prefersReducedMotion } from '../dom';
import { clamp, createRandom, ease, mix as mixNumber, range, vec } from '../math';
import { standard, toSRGB } from '../screenOutput';
import { FORMATIONS } from './cropCircles';
import { breathe } from '../slices';
import type { LensMode } from './lens';
import { share } from './pace';

const RADIUS = 4.1;
const GROUND_Y = -2.95;
const STALK_HEIGHT = .22;
const FLAT = 1.47; // radians from upright
const SEGMENTS = isSmallScreen ? 3 : 5;

/** How long a new formation takes to spread, and how long it stays before the next one. */
const SPREAD_SECONDS = 2.6;
const HOLD_SECONDS = 14;

const VIEW_NUMBER: Record<LensMode, number> = { xray: 1, wire: 2, normal: 3, splat: 4 };

const uniforms = {
  /** 0 to 1: how far the wheat has grown in. */
  grown: uniform(0),
  /** The field's rotation, in radians. */
  turn: uniform(0),
  /** The field's sinking below its place, as a distance. */
  sunk: uniform(0),
  time: uniform(0),
  /** Which formation the wheat leaves and which it takes, one component each. */
  from: uniform(new Vector4()),
  to: uniform(new Vector4()),
  /** Where the change starts, and how far it has spread. */
  origin: uniform(new Vector2()),
  front: uniform(0),
  /** The cursor on the field, and how hard it presses. */
  cursor: uniform(new Vector2()),
  press: uniform(0),
  /** 0 on the page, otherwise a VIEW_NUMBER. */
  view: uniform(0),
};

/** One stalk: a strip with a narrow stem and a wide ear. x is -1 to 1, y is 0 at the root and 1 at the tip. */
async function createStalks(count: number) {
  const random = createRandom(11);
  const stalks = new Float32Array(count * 4);
  const down = new Float32Array(count * 4);
  const angles = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    if (i % 200 === 0) await breathe();
    // a sunflower spiral is even at any count; the jitter hides it
    const r = Math.sqrt((i + .5) / count);
    const a = i * 2.39996323 + (random() - .5) * .02;
    const x = Math.cos(a) * r + (random() - .5) * .012;
    const z = Math.sin(a) * r + (random() - .5) * .012;
    stalks.set([x * RADIUS, z * RADIUS, random(), random()], i * 4);
    FORMATIONS.forEach((formation, k) => {
      const lay = formation(x, z);
      down[i * 4 + k] = lay.down ? 1 : 0;
      angles[i * 4 + k] = lay.angle + (random() - .5) * .35;
    });
  }

  const geometry = new InstancedBufferGeometry();
  const positions = range(SEGMENTS + 1).flatMap(i => [-1, i / SEGMENTS, 0, 1, i / SEGMENTS, 0]);
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setIndex(range(SEGMENTS).flatMap(i => [0, 1, 2, 1, 3, 2].map(k => k + i * 2)));
  geometry.setAttribute('stalk', new InstancedBufferAttribute(stalks, 4));
  geometry.setAttribute('down', new InstancedBufferAttribute(down, 4));
  geometry.setAttribute('angles', new InstancedBufferAttribute(angles, 4));
  geometry.instanceCount = count;
  return geometry;
}

const rotate = (v: Node<'vec2'>, angle: Node<'float'>) => vec2(
  v.x.mul(cos(angle)).add(v.y.mul(sin(angle))),
  v.y.mul(cos(angle)).sub(v.x.mul(sin(angle))),
);

function createWheatMaterial() {
  const { grown, turn, sunk, time, from, to, origin, front, cursor, press, view } = uniforms;
  const vColor = varyingProperty('vec3', 'vWheat');

  const vertex = Fn(() => {
    const stalk = attribute<'vec4'>('stalk', 'vec4');
    const down = attribute<'vec4'>('down', 'vec4');
    const angles = attribute<'vec4'>('angles', 'vec4');
    const root = stalk.xy.toVar();
    const isPoint = view.equal(4); // the splat lens shows only the ears, as a point cloud
    const t = select(isPoint, mix(.8, 1, positionGeometry.y), positionGeometry.y).toVar();

    // bend is a horizontal vector: which way the stalk leans, and how far in radians
    const lay = (which: Node<'vec4'>) => {
      const angle = dot(angles, which);
      return vec2(cos(angle), sin(angle)).mul(dot(down, which)).mul(FLAT);
    };
    const reached = front.mul(RADIUS * 2.3).sub(root.distance(origin)).toVar();
    const taken = smoothstep(0, .55, reached).toVar();
    const laid = mix(lay(from), lay(to), taken).toVar();
    const flat = laid.length().div(FLAT).toVar();

    const gust = sin(root.x.mul(1.3).add(root.y.mul(.8)).sub(time.mul(1.5)))
      .add(sin(root.x.mul(3.1).sub(root.y.mul(2.3)).sub(time.mul(2.7)).add(stalk.z.mul(1.5))).mul(.5));
    const wind = vec2(.8, .35).mul(gust.mul(.1).add(.1));
    const fromCursor = root.sub(cursor);
    const push = fromCursor.div(fromCursor.length().add(.05))
      .mul(smoothstep(.75, .1, fromCursor.length())).mul(press).mul(1.05);
    const loose = vec2(stalk.z.sub(.5), stalk.w.sub(.5)).mul(.28);
    const bend = laid.add(wind.add(push).add(loose).mul(flat.mul(.94).oneMinus())).toVar();
    const angle = bend.length().add(.0001).toVar();
    const direction = rotate(bend.div(angle), turn).toVar();
    const lean = angle.min(1.5).mul(mix(.72, 1, t)).toVar();

    const middle = root.length().div(RADIUS);
    const size = smoothstep(0, .35, grown.mul(1.4).sub(middle.mul(.6)).sub(stalk.w.mul(.3))).toVar();
    const height = stalk.z.mul(.3).add(.85).mul(STALK_HEIGHT).mul(size);
    const place = rotate(root, turn).toVar();
    const position = vec3(
      place.x.add(direction.x.mul(sin(lean)).mul(t).mul(height)),
      cos(lean).mul(t).mul(height).add(flat.mul(stalk.w).mul(.035)).add(GROUND_Y).sub(sunk),
      place.y.add(direction.y.mul(sin(lean)).mul(t).mul(height)),
    ).toVar();

    // always broadside to the camera, so no stalk vanishes edge-on
    const toCamera = normalize(cameraPosition.sub(position)).toVar();
    const along = vec3(direction.x.mul(sin(lean)), cos(lean), direction.y.mul(sin(lean)));
    const across = normalize(along.cross(toCamera));
    const ear = smoothstep(.6, .72, t).mul(smoothstep(1.02, .86, t));
    const width = mix(.0055, .0155, ear).mul(size).mul(select(isPoint, float(1.7), float(1)));
    position.addAssign(across.mul(positionGeometry.x).mul(width));

    // colour: dark at the root when standing, pale and shiny when laid flat
    const tint = stalk.w.mul(.3).add(.85);
    const standing = mix(vec3(.13, .075, .015), vec3(.62, .37, .075), smoothstep(.05, .75, t)).add(vec3(.16, .13, .06).mul(ear));
    const sheen = direction.dot(normalize(toCamera.xz)).abs();
    const laidColor = mix(vec3(.62, .43, .15), vec3(.98, .8, .42), sheen).mul(mix(.75, 1, t));
    const wave = gust.mul(.07).mul(flat.oneMinus()).add(1);
    const color = mix(standing, laidColor, flat).mul(tint).mul(wave).toVar();
    // the crow's shadow, away from the sun, and the light of the cube above
    const shadow = smoothstep(1.7, .3, place.sub(vec2(-1.15, -1.35)).mul(vec2(.85, 1)).length());
    color.mulAssign(shadow.mul(.45).oneMinus());
    const beneath = smoothstep(1.5, 0, place.length());
    const edge = smoothstep(0, .2, reached).mul(smoothstep(.75, .2, reached)).mul(smoothstep(1, .9, front));
    color.addAssign(vec3(.12, .75, .2).mul(beneath.mul(.16).add(edge.mul(.55))).mul(t));

    const seen = select(view.equal(1), mix(vec3(.006, .02, .04), vec3(.12, .5, .8), flat.mul(t)),
      select(view.equal(2), mix(vec3(.55), vec3(.02), flat.mul(.8)),
        select(view.equal(3), vec4(cameraViewMatrix.mul(vec4(across.cross(along), 0))).xyz.mul(.5).add(.5), color)));
    vColor.assign(seen);
    return cameraProjectionMatrix.mul(cameraViewMatrix).mul(vec4(position, 1));
  });

  const material = new NodeMaterial();
  material.vertexNode = vertex();
  // the lens converts its own picture
  material.fragmentNode = vec4(select(view.equal(0), toSRGB(vColor), vColor), 1);
  material.side = DoubleSide;
  return material;
}

/** The slab of earth under the wheat, cut like a sample. */
function createSoil() {
  const profile: [number, number][] = [[0, -.5], [RADIUS - .16, -.5], [RADIUS - .02, -.4], [RADIUS + .03, -.06], [RADIUS, 0], [0, 0]];
  const material = standard({ roughness: .95 });
  const depth = positionWorld.y.add(uniforms.sunk).sub(GROUND_Y)
    .add(sin(positionWorld.x.mul(5).add(positionWorld.z.mul(3))).mul(.02));
  material.colorNode = mix(
    mix(vec3(.13, .07, .035), vec3(.24, .14, .07), smoothstep(-.28, -.32, depth)),
    vec3(.2, .12, .035), smoothstep(-.05, -.02, depth),
  );
  const soil = new Mesh(new LatheGeometry(profile.map(([r, y]) => new Vector2(r, y)), 160), material);
  soil.receiveShadow = true;
  return soil;
}

/** A disc of wheat that crop circles press themselves into. */
export async function createField(count: number) {
  const group = new Group();
  const soil = createSoil();
  const wheat = new Mesh(await createStalks(count), createWheatMaterial());
  wheat.frustumCulled = false;
  group.add(soil, wheat);

  let current = -1; // no formation yet
  let changedAt = 0;
  const plane = new Plane(vec(0, 1), -(GROUND_Y + STALK_HEIGHT * .6));
  const hit = vec(0, 0);

  /** Where a ray meets the wheat, in the field's own turned space, or null. */
  function locate(ray: Ray): Vector2 | null {
    if (!ray.intersectPlane(plane, hit) || Math.hypot(hit.x, hit.z) > RADIUS) return null;
    const cosine = Math.cos(uniforms.turn.value), sine = Math.sin(uniforms.turn.value);
    return new Vector2(hit.x * cosine - hit.z * sine, hit.z * cosine + hit.x * sine);
  }

  function change(time: number, origin = new Vector2()) {
    if (current >= 0 && time - changedAt < SPREAD_SECONDS) return;
    uniforms.from.value.set(0, 0, 0, 0);
    if (current >= 0) uniforms.from.value.setComponent(current, 1);
    current = (current + 1) % FORMATIONS.length;
    uniforms.to.value.set(0, 0, 0, 0).setComponent(current, 1);
    uniforms.origin.value.copy(origin);
    changedAt = time;
  }

  return {
    group,
    soil,
    wheat,

    /** Presses the next formation, spreading from where the ray lands. */
    next(time: number, ray: Ray) {
      change(time, locate(ray) ?? undefined);
    },

    /** The wheat draws itself, so the lens tells it how. Null is the normal look. */
    setView(mode: LensMode | null) {
      uniforms.view.value = mode ? VIEW_NUMBER[mode] : 0;
    },

    /** `amount` is 0 to 1. `hoverRay` is null when nothing hovers. `snap` skips the spreading. */
    update(time: number, amount: number, turn: number, hoverRay: Ray | null, snap: boolean) {
      group.visible = amount > .01;
      if (!group.visible) {
        current = -1;
        return;
      }
      const still = snap || prefersReducedMotion;
      if (current < 0 && amount > .55 || current >= 0 && !still && time - changedAt > HOLD_SECONDS) change(time);
      uniforms.front.value = current < 0 ? 0 : still ? 1.2 : clamp((time - changedAt) / SPREAD_SECONDS) * 1.2;
      uniforms.grown.value = amount;
      uniforms.sunk.value = (1 - ease(amount)) * 5;
      uniforms.turn.value = turn;
      uniforms.time.value = prefersReducedMotion ? 0 : time;
      soil.position.y = GROUND_Y - uniforms.sunk.value;

      const place = hoverRay && !prefersReducedMotion ? locate(hoverRay) : null;
      if (place) uniforms.cursor.value.lerp(place, uniforms.press.value < .05 ? 1 : share(.25));
      uniforms.press.value = mixNumber(uniforms.press.value, place ? 1 : 0, share(.08));
    },
  };
}

export type Field = Awaited<ReturnType<typeof createField>>;
