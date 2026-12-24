import {
  CatmullRomCurve3, CylinderGeometry, Group, InstancedMesh, LatheGeometry, Matrix4, Mesh, SphereGeometry, TorusGeometry,
  TubeGeometry, Vector2,
} from 'three/webgpu';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type Crow, NECK } from '../crow/assembly';
import { torso } from '../crow/body';
import { plate } from '../crow/geometry';
import { createBatch, createHolder } from '../crow/batch';
import { crowMaterial } from '../crow/materials';
import { SURFACES } from '../crow/surfaces';
import { prefersReducedMotion } from '../dom';
import { clamp, createRandom, ease, mix, range, vec } from '../math';
import { standard } from '../screenOutput';
import type { HeadPose } from './gaze';
import { STAND_TOP } from './stand';

const SIGH_EVERY = 6;
const CHEER_SECONDS = 2.6;
const FALL_SECONDS = 4;
const FEATHER_EVERY = 5;
const DROPS = 46;

/** It sips this often, for this long, and the coffee works until this many seconds after the first drop. */
const SIP_EVERY = 11;
const SIP_SECONDS = 2.8;
const COFFEE_SECONDS = 8;
/** The crow's exact pose while it drinks, so the mug can stand where the beak ends up. */
export const SIP = { lean: -.16, height: -.1, pitch: -.95 };
const BEAK_TIP = vec(2.36, 1.8);
const COFFEE = BEAK_TIP.clone().sub(NECK).applyAxisAngle(vec(0, 0, 1), SIP.pitch).add(NECK)
  .applyAxisAngle(vec(0, 0, 1), SIP.lean).add(vec(0, SIP.height + .03));

/** [x, y, z, radius] */
const PUFFS: [number, number, number, number][] = [
  [0, .04, 0, .3], [-.32, -.02, .05, .23], [.33, -.02, -.03, .24], [-.13, .15, -.1, .22], [.17, .17, .05, .2],
  [-.55, -.07, 0, .15], [.56, -.06, .02, .16], [.05, -.04, .2, .21], [-.1, -.05, -.22, .2],
];

/** How this chapter turns the base before anyone drags it. The feathers are placed for that. */
const USUAL_HEADING = -.5;

/** A mug on a steel arm that is bolted to the turntable. The crow has no hands. */
function createCoffee() {
  const group = new Group();
  const china = standard({ color: '#f1eee4', roughness: .35 });
  const steel = standard({ color: '#a9adb0', metalness: 1, roughness: .28 });
  const brass = standard({ color: '#c1924a', metalness: 1, roughness: .3 });
  const put = (mesh: Mesh, x: number, y: number) => {
    mesh.position.set(x, y, 0);
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const { x, y } = COFFEE;
  const profile = [[0, -.27], [.15, -.27], [.17, -.25], [.175, .06], [.165, .07], [.155, .06], [.15, -.2], [0, -.2]];
  put(new Mesh(new LatheGeometry(profile.map(([r, h]) => new Vector2(r, h)), 40), china), x, y);
  put(new Mesh(new TorusGeometry(.085, .022, 10, 28, Math.PI).rotateZ(-Math.PI / 2), china), x + .165, y - .1);
  put(new Mesh(new CylinderGeometry(.153, .153, .01, 32), standard({ color: '#3b2114', roughness: .2 })), x, y);
  put(new Mesh(new CylinderGeometry(.2, .18, .03, 36), steel), x, y - .285);

  const foot = STAND_TOP + .02;
  const arm = new CatmullRomCurve3([vec(1.02, foot), vec(1.12, foot + .35), vec(x - .1, y - .75), vec(x, y - .29)]);
  put(new Mesh(new TubeGeometry(arm, 32, .026, 10), steel), 0, 0);
  put(new Mesh(new CylinderGeometry(.075, .085, .05, 24), brass), 1.02, foot);
  put(new Mesh(new SphereGeometry(.045, 20, 14), brass), x - .1, y - .75);

  const white = standard({ color: '#ffffff', roughness: 1, transparent: true, opacity: .55, depthWrite: false });
  const steam = range(5).map(() => {
    const puff = new Mesh(new SphereGeometry(.05, 14, 10), white);
    group.add(puff);
    return puff;
  });
  return { group, steam };
}

/** The day job: the crow slumps under a rain cloud of its own, in a tie, and sheds the odd feather. */
export function createGloom({ group: body, head, parts }: Crow) {
  const random = createRandom(3);
  const group = new Group();

  const cloud = new Group();
  const fluff = standard({ color: '#6d7278', roughness: 1 });
  cloud.add(new Mesh(mergeGeometries(PUFFS.map(([x, y, z, radius]) =>
    new SphereGeometry(radius, 24, 16).scale(1, .85, 1).translate(x, y, z))), fluff));
  const rain = new InstancedMesh(new CylinderGeometry(.007, .007, .13, 5), standard({ color: '#3f6fa8', roughness: .3 }), DROPS);
  rain.frustumCulled = false;
  const drops = range(DROPS).map(() => ({ x: (random() - .5) * 1.1, z: (random() - .5) * .5, phase: random(), speed: mix(1.1, 1.5, random()) }));
  group.add(cloud, rain);

  // the tie follows the chest, from the neck down
  const tie = new Group();
  const cloth = standard({ color: '#e4481f', roughness: .7 });
  const strip = (from: number, to: number, width: (t: number) => number, lift: number) =>
    new Mesh(plate((u, v) => {
      const across = (2 * v - 1) * width(u);
      const point = torso.surface(mix(from, to, u), Math.PI, lift);
      return point.setZ(across).add(vec(-.5 * across * across, 0));
    }, 20, 6, .014), cloth);
  tie.add(
    strip(.91, .52, t => t < .86 ? mix(.055, .15, t / .86) : .15 * (1 - (t - .86) / .14) + .002, 1.2),
    strip(.955, .895, t => mix(.105, .06, t), 1.27),
  );
  tie.traverse(o => { o.castShadow = true; });
  body.add(tie);

  const coffee = createCoffee();
  group.add(coffee.group);

  // loose feathers, copied from the shortest ones on its wing
  const wing = parts.filter(part => part.community === 'rightWing' && part.isSkin);
  const shed = new Group(); // turns with the base they lie on
  group.add(shed);
  const feathers = range(5).map(i => {
    const mesh = createHolder(wing[wing.length - 1 - i * 2].mesh.geometry);
    shed.add(mesh);
    return { mesh, isSkin: true, surface: 'shell' as const, color: SURFACES.shell.color, x: mix(-.75, .85, random()), z: mix(.35, .8, random()), turn: random() * 6 };
  });
  createBatch(feathers, group).draw(crowMaterial('plain')).castShadow = true;

  const matrix = new Matrix4();
  const above = vec(0, 0);
  let cheeredAt = -99;
  let since: number | null = null;

  const gloom = {
    group,
    /** 0 to 1: how low it feels right now. */
    level: 0,
    /** 0 to 1 over each breath out. */
    sigh: 0,

    /** 0 to 1: beak in the mug. */
    sip: 0,

    /** A click helps, briefly. */
    cheer(time: number) {
      if (time - cheeredAt > CHEER_SECONDS) cheeredAt = time;
    },

    /** Beak to the chest, with a slow shake now and then. */
    head(look: HeadPose, time: number): HeadPose {
      const shake = prefersReducedMotion ? 0 : .13 * Math.sin(time * 2.4) * clamp(Math.sin(time * .42) * 3 - 2);
      return { roll: .16, yaw: look.yaw * .35 + shake, pitch: -.74 - gloom.sigh * .12 };
    },

    /** Call before the crow is posed. `amount` is 0 to 1, `awake` drops to 0 when something else is on its mind. */
    feel(time: number, amount: number, awake: number) {
      const cheerAge = (time - cheeredAt) / CHEER_SECONDS;
      const cheer = prefersReducedMotion ? 0 : ease(clamp(cheerAge * 9)) * ease(clamp((1 - cheerAge) * 2.2));
      const sipTime = since === null || prefersReducedMotion ? -1 : (time - since - 2.5) % SIP_EVERY;
      gloom.sip = amount * awake * ease(clamp(sipTime / .7)) * ease(clamp((SIP_SECONDS - sipTime) / .6));
      const coffeeTime = sipTime - 1.2;
      const buzz = ease(clamp(coffeeTime / .8)) * ease(clamp((COFFEE_SECONDS - coffeeTime) / 3.5));
      gloom.level = amount * awake * (1 - Math.max(cheer, buzz * .8)) * .92;
      const breath = time % SIGH_EVERY / SIGH_EVERY;
      // a sharp breath in, then everything sinks
      gloom.sigh = prefersReducedMotion ? 0
        : breath < .14 ? -.8 * Math.sin(breath / .14 * Math.PI / 2)
        : breath < .5 ? mix(-.8, 1, ease((breath - .14) / .36))
        : 1 - ease((breath - .5) / .5);
    },

    /** Call once the crow is in place. */
    update(time: number, amount: number, heading: number) {
      const shown = ease(clamp(amount * 1.6 - .5));
      group.visible = tie.visible = shown > .01;
      if (!group.visible) {
        since = null;
        return;
      }
      since ??= time;
      const t = prefersReducedMotion ? 0 : time;
      const low = amount ? gloom.level / amount : 0;

      head.updateWorldMatrix(true, false);
      head.localToWorld(above.set(.2, .2, 0));
      cloud.position.set(above.x + .05 * Math.sin(t * .8), 2.62 + (1 - low) * .22 + .03 * Math.sin(t * 1.3), above.z);
      cloud.scale.setScalar(shown * mix(.72, 1, low));
      coffee.group.rotation.y = heading;
      shed.rotation.y = heading - USUAL_HEADING;
      coffee.group.scale.setScalar(Math.max(.001, shown));
      coffee.steam.forEach((puff, i) => {
        const rise = (t * .38 + i / coffee.steam.length) % 1;
        puff.position.set(COFFEE.x + .05 * Math.sin(rise * 7 + i * 2), COFFEE.y + .05 + rise * .55, .04 * Math.cos(rise * 6 + i));
        puff.scale.setScalar(Math.max(.001, Math.sin(rise * Math.PI) * (.6 + rise)));
      });
      tie.scale.setScalar(Math.max(.001, shown));

      drops.forEach(({ x, z, phase, speed }, i) => {
        const fall = (t * speed + phase) % 1;
        const y = mix(cloud.position.y - .2, STAND_TOP + .06, fall);
        // each drop finishes its fall before the rain stops
        const size = shown * (low > i / DROPS ? 1 : 0) * clamp((1 - fall) * 12);
        matrix.makeScale(Math.max(.001, size), Math.max(.001, size), Math.max(.001, size))
          .setPosition(cloud.position.x + x, y, cloud.position.z + z);
        rain.setMatrixAt(i, matrix);
      });
      rain.instanceMatrix.needsUpdate = true;

      feathers.forEach(({ mesh, x, z, turn }, i) => {
        const age = prefersReducedMotion ? 1 : (time - since! - 1.5 - i * FEATHER_EVERY) / FALL_SECONDS;
        if (age <= 0) {
          mesh.scale.setScalar(0);
          return;
        }
        const down = clamp(age);
        const swing = Math.sin(down * 13) * (1 - down);
        mesh.position.set(x + swing * .3, mix(.75, STAND_TOP + .035, down), z + (1 - down) * .1);
        mesh.rotation.set(Math.PI / 2 + swing * .5, swing * .4, turn + down * 1.5);
        mesh.scale.setScalar(Math.max(.001, .8 * shown));
      });
    },
  };
  return gloom;
}
