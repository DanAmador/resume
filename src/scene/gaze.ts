import type { PerspectiveCamera } from 'three/webgpu';
import { NECK, type Crow } from '../crow/assembly';
import { prefersReducedMotion } from '../dom';
import { clamp, mix, vec } from '../math';
import { share } from './pace';
import type { Pointer } from './pointer';

export interface HeadPose {
  roll: number;
  yaw: number;
  pitch: number;
}

/** A plane between the crow and the viewer, where the cursor is taken to be. */
const CURSOR_PLANE_Z = 3.2;

/**
 * The crow looks at the cursor: a real aim, split between body and head.
 * The head takes most of the turn in quick stops, as a bird's does. The body follows slowly.
 */
export function createGaze({ group }: Crow, camera: PerspectiveCamera, pointer: Pointer) {
  let targetYaw = -.4, targetPitch = 0, targetRoll = 0;
  let targetSetAt = 0;
  const eyes = vec(0, 0), toCursor = vec(0, 0), direction = vec(0, 0);

  const gaze = {
    bodyYaw: 0,
    head: { roll: 0, yaw: -.4, pitch: 0 } as HeadPose,
    /** `heading` is where the body faces before looking, and `turned` how far hopping has turned it since. `snap` skips the easing. */
    update(time: number, heading: number, turned: number, open: number, snap: boolean) {
      direction.set(pointer.aim.x, pointer.aim.y, .5).unproject(camera).sub(camera.position).normalize();
      toCursor.copy(camera.position)
        .addScaledVector(direction, (CURSOR_PLANE_Z - camera.position.z) / direction.z);
      group.updateWorldMatrix(true, false);
      group.localToWorld(eyes.copy(NECK)).y += .35;
      toCursor.sub(eyes);

      // 0 faces right, negative turns to the viewer
      const turn = Math.atan2(-toCursor.z, toCursor.x) - heading;
      const wanted = clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -2.5, 1.2);
      const elevation = Math.atan2(toCursor.y, Math.hypot(toCursor.x, toCursor.z));
      // facing away, it looks ahead rather than over its shoulder
      const nextYaw = clamp(wanted * .68, -1.45, .8) * (1 - .75 * open) * (.5 + .5 * Math.cos(turned));
      const nextPitch = clamp(elevation, -.55, .6) * (1 - .8 * open);

      const change = Math.abs(nextYaw - targetYaw) + Math.abs(nextPitch - targetPitch);
      if (snap || change > .1 || time - targetSetAt > .7) {
        targetYaw = nextYaw;
        targetPitch = nextPitch;
        targetSetAt = time;
        const sway = prefersReducedMotion ? 0 : .12 * Math.sin(time * 2.3);
        targetRoll = clamp(-nextYaw * .16 + sway, -.3, .3);
      }

      gaze.bodyYaw = mix(gaze.bodyYaw, clamp(wanted * .32, -.75, .35) * (1 - .85 * open), snap ? 1 : share(.05));
      gaze.head.roll = mix(gaze.head.roll, targetRoll, snap ? 1 : share(.15));
      gaze.head.yaw = mix(gaze.head.yaw, targetYaw, snap ? 1 : share(.2));
      gaze.head.pitch = mix(gaze.head.pitch, targetPitch, snap ? 1 : share(.2));
    },
  };
  return gaze;
}
