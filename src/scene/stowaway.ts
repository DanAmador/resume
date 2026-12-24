import { mix, normalView, positionViewDirection, uniform } from 'three/tsl';
import {
  AdditiveBlending, BoxGeometry, type BufferGeometry, CapsuleGeometry, CatmullRomCurve3, Color, CylinderGeometry, DoubleSide,
  ExtrudeGeometry, Group, LatheGeometry, Mesh, MeshBasicNodeMaterial, type Object3D, Shape, SphereGeometry, TorusGeometry,
  TubeGeometry, Vector2, type Vector3,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { prefersReducedMotion } from '../dom';
import { range, vec } from '../math';

// The easter egg: a mouse lives in every platform, and only the lens's x-ray finds it.

/** Render layer that only the x-ray draws. */
export const STOWAWAY_LAYER = 3;

/** Glows at its edges, like something hollow on an x-ray plate. */
export function xrayGlow(color: string, face: number, edge: number) {
  const material = new MeshBasicNodeMaterial({
    transparent: true, blending: AdditiveBlending, depthWrite: false, depthTest: false, side: DoubleSide,
  });
  const rim = normalView.dot(positionViewDirection).abs().oneMinus().pow(2.5);
  material.colorNode = uniform(new Color(color));
  material.opacityNode = mix(uniform(face), uniform(edge), rim);
  return material;
}

const GLOW = {
  mouse: xrayGlow('#ffe2b8', .16, .95),
  bright: xrayGlow('#ffffff', .9, 1),
  yellow: xrayGlow('#ffc53a', .2, .9),
  red: xrayGlow('#ff5a4a', .3, .95),
  blue: xrayGlow('#5f9bff', .25, .95),
  green: xrayGlow('#8dff6a', .22, .95),
  brown: xrayGlow('#d98a52', .16, .8),
  shell: xrayGlow('#7fc4ff', .05, .3),
  hull: xrayGlow('#8dff6a', .07, .3),
};

function put(parent: Object3D, geometry: BufferGeometry, material: MeshBasicNodeMaterial, x = 0, y = 0, z = 0) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.layers.set(STOWAWAY_LAYER);
  parent.add(mesh);
  return mesh;
}

/** An ellipsoid: radii, then centre. */
const blob = (rx: number, ry: number, rz: number, x = 0, y = 0, z = 0) =>
  new SphereGeometry(1, 20, 14).scale(rx, ry, rz).translate(x, y, z);

const tube = (points: [number, number, number][], radius: number) =>
  new TubeGeometry(new CatmullRomCurve3(points.map(p => vec(...p))), 32, radius, 8);

const MOUSE = 'mouse';

/** Looks along +x, stands on y = 0 and is half a unit long. */
function createMouse() {
  const group = new Group();
  group.name = MOUSE;
  const body = put(group, mergeGeometries([
    blob(.17, .11, .1, 0, .13),
    blob(.1, .075, .07, .19, .16),
    blob(.055, .06, .012, .14, .26, .05),
    blob(.055, .06, .012, .14, .26, -.05),
    tube([[-.15, .11, 0], [-.28, .06, .02], [-.38, .12, 0], [-.44, .22, -.02]], .011),
  ]), GLOW.mouse);
  put(body, blob(.016, .016, .016, .295, .15), GLOW.bright);
  const eyes = put(body, mergeGeometries([blob(.014, .017, .012, .235, .185, .05), blob(.014, .017, .012, .235, .185, -.05)]), GLOW.bright);
  const legs = [[.1, .05], [.1, -.05], [-.1, .05], [-.1, -.05]].map(([x, z]) =>
    put(group, new CapsuleGeometry(.014, .06, 4, 8).translate(0, -.04, 0), GLOW.mouse, x, .085, z));

  return {
    group,
    run(phase: number) {
      eyes.visible = true;
      body.scale.setScalar(1);
      body.position.y = Math.abs(Math.sin(phase)) * .02;
      legs.forEach((leg, i) => { leg.rotation.z = Math.sin(phase + (i === 0 || i === 3 ? 0 : Math.PI)) * .7; });
    },
    sleep(time: number) {
      eyes.visible = false;
      body.position.y = -.03;
      body.scale.set(1, 1 + .05 * Math.sin(time * 1.8), 1);
      for (const leg of legs) leg.rotation.z = 1.45;
    },
  };
}

/** Everything below is in its platform's space. The turntable has its deck at y = 0 and its foot at -.4. */
const FLOOR = -.38;

/** It runs after the cheese, and that is what turns the table. */
function chase() {
  const group = new Group();
  const runner = createMouse();
  const wedge = new Shape([new Vector2(0, 0), new Vector2(.24, 0), new Vector2(.24, .17)]);
  const cheese = new Group();
  put(cheese, new ExtrudeGeometry(wedge, { depth: .13, bevelEnabled: false }).translate(-.12, 0, -.065), GLOW.yellow);
  put(cheese, mergeGeometries([blob(.025, .025, .07, .06, .06), blob(.018, .018, .07, 0, .035)]), GLOW.bright);
  group.add(runner.group, cheese);
  const place = (object: Object3D, angle: number) => {
    object.position.set(Math.cos(angle) * .85, FLOOR, Math.sin(angle) * .85);
    object.rotation.y = -angle - Math.PI / 2;
  };
  return {
    group,
    update(time: number, turn: number) {
      const angle = 1.9 + time * .9 - turn; // counted from the right, toward the viewer
      runner.run(time * 14);
      place(runner.group, angle);
      place(cheese, angle + .75);
    },
  };
}

/** Worn out, on the beans that the crow's coffee comes from. */
function nap() {
  const group = new Group();
  const sleeper = createMouse();
  sleeper.group.position.set(-.1, FLOOR + .13, .35);
  group.add(sleeper.group);
  const beans = range(46).map(i => {
    const angle = i * 2.4, r = .1 + .78 * Math.sqrt(i / 46);
    return blob(.062, .036, .042).rotateY(i * 1.7).rotateZ(i % 3 * .3)
      .translate(Math.cos(angle) * r, FLOOR + .035 + .1 * (1 - r) * (i % 2), .25 + Math.sin(angle) * r * .55);
  });
  put(group, mergeGeometries(beans), GLOW.brown);
  const dreams = range(3).map(() => put(group, mergeGeometries([ // a z
    new BoxGeometry(.07, .012, .012).translate(0, .035, 0), new BoxGeometry(.07, .012, .012).translate(0, -.035, 0),
    new BoxGeometry(.09, .012, .012).rotateZ(.8),
  ]), GLOW.bright));
  return {
    group,
    update(time: number) {
      sleeper.sleep(time);
      dreams.forEach((z, i) => {
        const t = (time * .3 + i / 3) % 1;
        z.position.set(.2 + t * .2, FLOOR + .36 + t * .4, .35);
        z.scale.setScalar(.5 + t * .8);
        z.visible = t < .9;
      });
    },
  };
}

/** So this is why it is mis-wired. */
function chew() {
  const group = new Group();
  const culprit = createMouse();
  culprit.group.position.set(-.38, FLOOR, .45);
  group.add(culprit.group);
  const wire = (points: [number, number, number][], material: MeshBasicNodeMaterial) => put(group, tube(points, .02), material);
  wire([[-1.1, -.2, 0], [-.6, -.08, .2], [-.1, -.3, 0], [.4, -.1, -.1], [1, -.25, .2]], GLOW.red);
  wire([[-1, -.3, -.2], [-.4, -.12, -.3], [.1, -.05, .1], [.5, -.3, .2], [1.05, -.12, 0]], GLOW.yellow);
  wire([[-1.05, -.1, .1], [-.5, -.3, -.1], [.2, -.2, -.3], [.6, -.06, .1], [1, -.32, -.1]], GLOW.green);
  // the bitten one, in two halves
  wire([[-1, -.34, .5], [-.75, -.36, .55], [-.35, -.36, .62], [-.06, -.24, .47]], GLOW.blue);
  wire([[.1, -.2, .45], [.3, -.14, .5], [.6, -.32, .4], [1, -.2, .3]], GLOW.blue);
  const spark = put(group, mergeGeometries(range(4).map(i =>
    new BoxGeometry(.2, .009, .009).rotateZ(i * Math.PI / 4))), GLOW.bright, .02, -.21, .47);
  return {
    group,
    update(time: number) {
      culprit.run(0);
      culprit.group.rotation.z = .04 + Math.sin(time * 22) * .025 * (Math.sin(time * 1.7) > -.3 ? 1 : 0);
      const flicker = Math.sin(time * 31) * Math.sin(time * 7.3);
      spark.visible = prefersReducedMotion || flicker > .1;
      spark.scale.setScalar(.6 + Math.abs(flicker) * .7);
      spark.rotation.z = Math.floor(time * 12) * .7;
    },
  };
}

/** Warming the last eggs of the page. */
function brood() {
  const group = new Group();
  const keeper = createMouse();
  keeper.group.position.set(-.52, FLOOR, .4);
  group.add(keeper.group);
  const nest = range(5).map(i => new TorusGeometry(.4 + i % 2 * .04, .018, 6, 40).rotateX(Math.PI / 2 + (i - 2) * .06)
    .translate(.25, FLOOR + .03 + i * .018, .4));
  put(group, mergeGeometries(nest), GLOW.brown);
  // rounder at the bottom, with a painted band
  const profile = range(17).map(i => {
    const t = i / 16 * Math.PI;
    return new Vector2(Math.sin(t) * .095 * (1 + .16 * Math.cos(t)), .13 - Math.cos(t) * .13);
  });
  const eggs = ([['red', .05, .42], ['green', .25, .52], ['blue', .45, .4], ['yellow', .26, .25]] as const).map(([color, x, z]) => {
    const egg = put(group, new LatheGeometry(profile, 24), GLOW[color], x, FLOOR + .03, z);
    put(egg, new TorusGeometry(.098, .008, 6, 32).rotateX(Math.PI / 2), GLOW.bright, 0, .12);
    return egg;
  });
  return {
    group,
    update(time: number) {
      keeper.run(0);
      const t = time % 3.2; // one is about to hatch
      eggs[1].rotation.z = t < .9 ? Math.sin(t * 28) * .16 * Math.sin(t / .9 * Math.PI) : 0;
    },
  };
}

/** Inside the Camino's waymarker, with a scallop shell and a staff. In the landscape's space. */
function pilgrimage() {
  const group = new Group();
  const stone = put(group, new BoxGeometry(1.28, 1.72, 1.2), GLOW.shell, 0, -2.12);
  const pilgrim = createMouse();
  pilgrim.group.scale.setScalar(1.7);
  pilgrim.group.position.set(-.05, -2.88, 0);
  group.add(pilgrim.group);
  put(pilgrim.group, new CylinderGeometry(.009, .009, .42, 8), GLOW.brown, .3, .2, .06);
  put(pilgrim.group, blob(.035, .045, .035, .3, .34, .06), GLOW.brown); // the gourd on it
  put(pilgrim.group, mergeGeometries([ // a wide hat
    new CylinderGeometry(.11, .11, .012, 24).translate(.19, .235, 0), blob(.055, .05, .055, .19, .25),
  ]), GLOW.brown);

  const ribs = range(9).map(i => {
    const angle = (i - 4) * .27;
    const length = .4 - Math.abs(i - 4) * .018;
    return new CapsuleGeometry(.036, length, 4, 10).scale(1, 1, .5).translate(0, length / 2, 0).rotateZ(angle);
  });
  put(group, mergeGeometries([...ribs, new BoxGeometry(.2, .05, .05)]), GLOW.yellow, 0, -1.95);
  return {
    group,
    stone,
    update(time: number) {
      pilgrim.run(time * 6);
    },
  };
}

/** Buried under the wheat, which explains the circles. In the soil's space: its top is at y = 0. */
function saucer() {
  const group = new Group();
  const ship = new Group();
  ship.position.set(0, -.36, 1.5);
  group.add(ship);
  const hull = [[0, -.12], [.5, -.1], [1.15, .02], [1.2, .05], [1.1, .09], [.48, .17], [0, .17]];
  put(ship, new LatheGeometry(hull.map(([r, y]) => new Vector2(r, y)), 64), GLOW.hull);
  put(ship, new SphereGeometry(.46, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, .95, 1), GLOW.shell, 0, .16);
  const pilot = createMouse();
  pilot.group.position.set(-.05, .15, 0);
  pilot.group.scale.setScalar(1.25);
  ship.add(pilot.group);
  const lamps = range(12).map(i => {
    const angle = i / 12 * Math.PI * 2;
    return put(ship, blob(.05, .035, .05), i % 2 ? GLOW.red : GLOW.yellow, Math.cos(angle) * .95, .07, Math.sin(angle) * .95);
  });
  return {
    group,
    update(time: number) {
      pilot.run(0);
      ship.rotation.z = Math.sin(time * 1.1) * .02;
      lamps.forEach((lamp, i) => lamp.scale.setScalar(prefersReducedMotion || (Math.floor(time * 5) + i) % 3 ? .7 : 1.5));
    },
  };
}

/** `stand` and `soil` carry their own hiding places. The waymarker's goes in the scene. */
export function createStowaway(stand: Object3D, soil: Object3D) {
  const inStand = { 0: chase(), 1: nap(), 3: chew(), 6: brood() } as Record<number, ReturnType<typeof chase>>;
  const pilgrim = pilgrimage();
  const ufo = saucer();
  for (const { group } of Object.values(inStand)) stand.add(group);
  soil.add(ufo.group);
  const position = vec(0, 0);
  let chapter = 0;

  return {
    /** Add this one to the scene. */
    waymarker: pilgrim.group,
    /** The waymarker is made of splats, so this stands in for it when a ray looks for it. */
    stone: pilgrim.stone,
    /** Where the mouse of this chapter is, in the world, or null. The Semantra chapter has none. */
    find(): Vector3 | null {
      const home = chapter === 4 ? pilgrim : chapter === 5 ? ufo : inStand[chapter];
      return home?.group.getObjectByName(MOUSE)!.getWorldPosition(position) ?? null;
    },

    /** `progress` is in chapters, `turn` is what the visitor has dragged. */
    update(now: number, progress: number, turn: number) {
      const time = prefersReducedMotion ? 1 : now;
      chapter = Math.floor(progress + .4); // swaps halfway through a transition
      for (const [key, hideout] of Object.entries(inStand)) {
        hideout.group.visible = Number(key) === chapter;
        if (hideout.group.visible) hideout.update(time, turn);
      }
      pilgrim.group.visible = chapter === 4;
      pilgrim.group.rotation.y = turn;
      if (chapter === 4) pilgrim.update(time);
      if (chapter === 5) ufo.update(time);
    },
  };
}
