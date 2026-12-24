import type { Ray } from 'three/webgpu';
import type { Pose } from '../chapters';
import type { Part } from '../crow/assembly';
import { prefersReducedMotion } from '../dom';
import { clamp, ease, mix, vec } from '../math';

const RIPPLE_SECONDS = 1.6;
const RIPPLE_SPEED = 3.6;

/** Moves and colours every part: exploded view, graph, paint, hover lift and click ripple. */
export function createPlumage(parts: Part[]) {
  const ripple = { startedAt: -9, origin: vec(0, 0) };
  const position = vec(0, 0);
  let caw = 0; // 1 opens the beak
  let fluff = 0;

  /** How far the cursor or the ripple wants to raise a plate. */
  function targetLift(part: Part, rippleAge: number, hoverRay: Ray | null): number {
    const rippling = rippleAge < RIPPLE_SECONDS;
    if (!part.lifts || prefersReducedMotion || !(hoverRay || rippling)) return 0;
    part.mesh.getWorldPosition(position);
    const hover = hoverRay ? Math.exp(-hoverRay.distanceSqToPoint(position) / .11) : 0;
    if (!rippling) return hover;
    const fromFront = position.distanceTo(ripple.origin) - rippleAge * RIPPLE_SPEED;
    return Math.max(hover, 1.5 * Math.exp(-fromFront * fromFront * 9) * (1 - rippleAge / RIPPLE_SECONDS));
  }

  return {
    /** Sends a ripple out from where the ray passes the crow's middle. */
    ruffle(ray: Ray) {
      ripple.startedAt = performance.now() / 1000;
      ray.closestPointToPoint(vec(0, .8), ripple.origin);
      caw = 1;
    },

    /** Raises every feather by at least this much for the next frame. */
    fluff(amount: number) {
      fluff = amount;
    },

    /** Holds the beak open by at least this much, from 0 to 1. */
    gape(amount: number) {
      caw = Math.max(caw, amount);
    },

    /** Needs up-to-date world matrices. `hoverRay` is null when nothing hovers. */
    update(time: number, { open, graph, paint }: Pose, hoverRay: Ray | null) {
      caw *= .93;
      const rippleAge = time - ripple.startedAt;
      const idle = prefersReducedMotion ? 0 : 1;
      parts.forEach((part, i) => {
        const lift = Math.max(targetLift(part, rippleAge, hoverRay), part.fluffs ? fluff : 0);
        part.lift = mix(part.lift, lift, lift > part.lift ? .3 : .07);

        const away = ease(clamp((open - part.delay * .7) / (1 - part.delay * .7)));
        const { mesh } = part;
        mesh.position.copy(part.home)
          .addScaledVector(part.explode, away * (1 + .12 * paint))
          .addScaledVector(part.outward, part.lift * .13 * (1 - .7 * away));
        mesh.scale.setScalar(1 - .62 * graph);
        const wobble = Math.sin(time * .6 + i) * .05 * idle * away;
        mesh.quaternion.setFromAxisAngle(part.spinAxis, paint * 1.5 * part.spin + wobble + part.lift * .16);
        if (part.isJaw) {
          mesh.rotation.z -= caw * .3;
          mesh.position.y -= caw * .1;
        }

        const { material } = mesh;
        material.color.copy(part.baseColor).lerp(part.paint, paint * .92);
        material.metalness = mix(part.baseMetalness, .05, paint);
        material.iridescence = part.baseIridescence * (1 - paint);
      });
    },
  };
}
