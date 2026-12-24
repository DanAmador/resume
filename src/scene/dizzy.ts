import { Group, Mesh, type Object3D } from 'three/webgpu';
import { gear } from '../crow/geometry';
import { prefersReducedMotion } from '../dom';
import { clamp, ease, range, vec } from '../math';
import { standard } from '../screenOutput';
import type { HeadPose } from './gaze';

const SECONDS = 5.5;
const FADE_IN = .4;
const FADE_OUT = 2;
const SPIN = 5; // radians a second

/** Easter egg: circle the cursor and the crow gets dizzy. Loose gears orbit its head until it recovers. */
export function createDizzy(head: Object3D) {
  const gears = new Group();
  const metals = [
    standard({ color: '#c1924a', metalness: 1, roughness: .3 }),
    standard({ color: '#a9adb0', metalness: 1, roughness: .28 }),
    standard({ color: '#c8683d', metalness: 1, roughness: .3 }),
  ];
  for (const i of range(6)) gears.add(new Mesh(gear(vec(0, 0), i % 2 ? .1 : .075, i % 2 ? 11 : 9, .025), metals[i % 3]));
  gears.visible = false;

  let startedAt = -SECONDS;
  let direction = 1;
  const center = vec(0, 0);

  const dizzy = {
    gears,
    /** 0 to 1. */
    level: 0,
    /** Where the spin is, in radians. */
    phase: 0,

    /** Returns false if it is dizzy already. */
    start(time: number, spin: number): boolean {
      if (prefersReducedMotion || time - startedAt < SECONDS) return false;
      startedAt = time;
      direction = spin;
      return true;
    },

    /** The head rolls around instead of following the cursor. */
    head: (): HeadPose => ({
      roll: .32 * Math.sin(dizzy.phase + 1),
      yaw: -.55 + .5 * Math.cos(dizzy.phase),
      pitch: .28 * Math.sin(dizzy.phase),
    }),

    update(time: number) {
      const age = time - startedAt;
      dizzy.level = ease(clamp(age / FADE_IN)) * ease(clamp((SECONDS - age) / FADE_OUT));
      dizzy.phase = age * SPIN * direction;
    },

    /** Call once the head is in place. */
    placeGears() {
      gears.visible = dizzy.level > .01;
      if (!gears.visible) return;
      head.getWorldPosition(center);
      gears.children.forEach((child, i) => {
        const angle = -dizzy.phase * .7 + i / gears.children.length * Math.PI * 2;
        child.position.set(
          center.x + .2 + Math.cos(angle) * .68,
          center.y + .78 + Math.sin(angle * 2 + i) * .05,
          center.z + Math.sin(angle) * .68,
        );
        child.rotation.set(.5 * Math.sin(angle), -angle, dizzy.phase * 1.5);
        child.scale.setScalar(Math.max(.001, dizzy.level));
      });
    },
  };
  return dizzy;
}
