import { type Group, Quaternion, Vector3 } from 'three/webgpu';
import type { Crow, Leg } from '../crow/assembly';
import { clamp, ease, mix, vec } from '../math';

/** Height of whatever the crow stands on, at a world position. */
export type Ground = (x: number, z: number) => number;

/** From the ground up to the foot joint. */
const FOOT_HEIGHT = .08;
const STEP_SECONDS = .2;
const STEP_HEIGHT = .1;
/** A foot steps when it is this far from where it should be, or this far once the body is still. */
const STRETCH_LIMIT = .09;
const TIDY_LIMIT = .025;
const TIDY_AFTER = .5;

const UP = vec(0, 1);

/** A foot on the ground, relative to what the crow stands on, so that can turn without a step. */
interface Foot {
  x: number;
  z: number;
  yaw: number;
  /** 0 to 1 during a step, 1 on the ground. */
  progress: number;
  from: { x: number; z: number; yaw: number };
  to: { x: number; z: number; yaw: number };
}

const rotate = (x: number, z: number, angle: number) => ({
  x: x * Math.cos(angle) + z * Math.sin(angle),
  z: z * Math.cos(angle) - x * Math.sin(angle),
});

/** Points a bone from one joint to the next. */
function aim(bone: Group, from: Vector3, to: Vector3, restFrom: Vector3, restTo: Vector3) {
  bone.position.copy(from);
  bone.quaternion.setFromUnitVectors(restTo.clone().sub(restFrom).normalize(), to.clone().sub(from).normalize());
}

/** Two-bone inverse kinematics in crow space: where the knee goes for a given hip and ankle. */
function solveKnee(leg: Leg, ankle: Vector3): Vector3 {
  const thigh = leg.hip.distanceTo(leg.knee);
  const shin = leg.knee.distanceTo(leg.ankle);
  const along = ankle.clone().sub(leg.hip);
  const reach = clamp(along.length(), Math.abs(thigh - shin) + .01, thigh + shin - .001);
  along.normalize();
  ankle.copy(leg.hip).addScaledVector(along, reach);
  const down = (thigh * thigh - shin * shin + reach * reach) / (2 * reach);
  const out = Math.sqrt(Math.max(0, thigh * thigh - down * down));
  const forward = vec(1, 0).addScaledVector(along, -along.x).normalize(); // knees bend toward the beak
  return leg.hip.clone().addScaledVector(along, down).addScaledVector(forward, out);
}

/** Keeps the feet planted while the body moves over them, and steps when they are left behind. */
export function createStance({ group, legs }: Crow) {
  const feet: Foot[] = legs.map(({ foot: { x, z } }) => {
    const place = { x, z, yaw: 0 };
    return { ...place, progress: 1, from: place, to: place };
  });
  let lastTime = 0;
  let lastBodyYaw = 0;
  let stillFor = 0;

  function takeSteps(dt: number, bodyYaw: number, lean: { x: number; z: number }, air: number, snap: boolean) {
    stillFor = Math.abs(bodyYaw - lastBodyYaw) < .002 ? stillFor + dt : 0;
    lastBodyYaw = bodyYaw;

    const wanted = legs.map(({ foot }) => {
      const { x, z } = rotate(foot.x, foot.z, bodyYaw);
      return { x: x + lean.x, z: z + lean.z, yaw: bodyYaw };
    });
    const errors = feet.map((foot, i) =>
      Math.hypot(foot.x - wanted[i].x, foot.z - wanted[i].z) + Math.abs(foot.yaw - bodyYaw) * .12);
    const worst = errors[0] > errors[1] ? 0 : 1;
    const bothDown = feet.every(foot => foot.progress === 1);
    if (snap) {
      feet.forEach((foot, i) => Object.assign(foot, wanted[i], { progress: 1 }));
    } else if (air) { // both feet hop along with the body
      feet.forEach((foot, i) => Object.assign(foot, {
        x: mix(foot.x, wanted[i].x, air), z: mix(foot.z, wanted[i].z, air), yaw: mix(foot.yaw, bodyYaw, air), progress: 1,
      }));
    } else if (bothDown && errors[worst] > (stillFor > TIDY_AFTER ? TIDY_LIMIT : STRETCH_LIMIT)) {
      const foot = feet[worst];
      foot.progress = 0;
      foot.from = { x: foot.x, z: foot.z, yaw: foot.yaw };
      foot.to = wanted[worst];
    }

    for (const foot of feet) {
      if (foot.progress === 1) continue;
      foot.progress = Math.min(1, foot.progress + dt / STEP_SECONDS);
      const t = ease(foot.progress);
      foot.x = mix(foot.from.x, foot.to.x, t);
      foot.z = mix(foot.from.z, foot.to.z, t);
      foot.yaw = mix(foot.from.yaw, foot.to.yaw, t);
    }
  }

  const inverse = new Quaternion();
  const normal = vec(0, 1);

  function poseLeg(leg: Leg, foot: Foot, heading: number, ground: Ground, weight: number) {
    const { x, z } = rotate(foot.x, foot.z, heading);
    const e = .08;
    normal.set(ground(x - e, z) - ground(x + e, z), 2 * e, ground(x, z - e) - ground(x, z + e)).normalize();

    // foot flat on the ground, in world space and then in crow space
    const joint = vec(x, ground(x, z) + Math.sin(foot.progress * Math.PI) * STEP_HEIGHT, z)
      .addScaledVector(normal, FOOT_HEIGHT);
    const turn = new Quaternion().setFromUnitVectors(UP, normal)
      .multiply(new Quaternion().setFromAxisAngle(UP, foot.yaw + heading));
    group.worldToLocal(joint);
    turn.premultiply(inverse.copy(group.quaternion).invert());

    // the exploded view wants the legs as they were built
    const footJoint = leg.foot.clone().lerp(joint, weight);
    const footTurn = new Quaternion().slerp(turn, weight);

    // the shank keeps half its angle to the foot, and the knee takes up the rest
    const halfTurn = new Quaternion().slerp(footTurn, .5);
    const ankle = leg.ankle.clone().sub(leg.foot).applyQuaternion(halfTurn).add(footJoint);
    const knee = solveKnee(leg, ankle);
    aim(leg.thighBone.group, leg.hip, knee, leg.hip, leg.knee);
    aim(leg.shinBone.group, knee, ankle, leg.knee, leg.ankle);
    aim(leg.shankBone.group, ankle, footJoint, leg.ankle, leg.foot);
    leg.footBone.group.position.copy(footJoint);
    leg.footBone.group.quaternion.copy(footTurn);
  }

  return {
    /**
     * Call once the body is in place. `heading` turns with the ground, `bodyYaw` is the body's
     * turn on top of it. `lean` moves the spot the feet aim for, `hop` lifts both off the ground,
     * `air` above 0 lets them follow the body through it, and `weight` 0 leaves the legs at rest.
     */
    update({ time, heading, bodyYaw, lean, hop, air = 0, ground, weight, snap }: {
      time: number;
      heading: number;
      bodyYaw: number;
      lean: { x: number; z: number };
      hop: number;
      air?: number;
      ground: Ground;
      weight: number;
      snap: boolean;
    }) {
      const dt = clamp(time - lastTime, 0, .05);
      lastTime = time;
      takeSteps(dt, bodyYaw, lean, air, snap);
      group.updateWorldMatrix(true, false);
      legs.forEach((leg, i) => poseLeg(leg, feet[i], heading, (x, z) => ground(x, z) + hop, weight));
    },
  };
}
