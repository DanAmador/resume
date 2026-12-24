import { Quaternion, type Ray, type Vector3 } from 'three/webgpu';
import type { Pose } from '../chapters';
import type { Crow, Part } from '../crow/assembly';
import { prefersReducedMotion } from '../dom';
import { clamp, ease, mix, vec } from '../math';
import { decay, share } from './pace';

const RIPPLE_SECONDS = 1.6;
const RIPPLE_SPEED = 3.6;
/** The alien crow glitches for this long, this often. */
const SLIP_SECONDS = 1.1;
const SLIP_EVERY = 5;

/** Where the wings and the tail hinge when the crow hops. */
const SHOULDERS = { rightWing: vec(.5, 1, .34), leftWing: vec(.5, 1, -.34) };
const WING_AXES = { rightWing: vec(-1, .65).normalize(), leftWing: vec(1, -.65).normalize() };
const TAIL_ROOT = vec(-1.25, -.02);
const TAIL_AXIS = vec(0, 0, -1);

/** Moves and colours every part: exploded view, graph, paint, hover lift and click ripple. */
export function createPlumage({ parts }: Crow) {
  const ripple = { startedAt: -9, origin: vec(0, 0) };
  const position = vec(0, 0);
  let caw = 0; // 1 opens the beak
  let fluff = 0;
  let wings = 0, tail = 0;
  const hinge = new Quaternion();
  function swing({ mesh }: Part, pivot: Vector3, axis: Vector3, angle: number) {
    hinge.setFromAxisAngle(axis, angle);
    mesh.position.sub(pivot).applyQuaternion(hinge).add(pivot);
    mesh.quaternion.premultiply(hinge);
  }

  /** How far the cursor or the ripple wants to raise a plate. */
  function targetLift(part: Part, rippleAge: number, hoverRay: Ray | null): number {
    const rippling = rippleAge < RIPPLE_SECONDS;
    if (!part.lifts || prefersReducedMotion || !(hoverRay || rippling)) return 0;
    position.setFromMatrixPosition(part.mesh.matrixWorld); // from the last frame, which is close enough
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

    /** Holds the wings out, 0 to 1, and the tail up, in radians. */
    balance(wingsOut: number, tailUp: number) {
      wings = wingsOut;
      tail = tailUp;
    },

    /** Holds the beak open by at least this much, from 0 to 1. */
    gape(amount: number) {
      caw = Math.max(caw, amount);
    },

    /** `nodes` is where the graph puts each part. `hoverRay` is null when nothing hovers. */
    update(time: number, { open, graph, paint, alien, gloom }: Pose, hoverRay: Ray | null, nodes: Vector3[] = []) {
      caw *= decay(.93);
      const rise = share(.3), settle = share(.07);
      const rippleAge = time - ripple.startedAt;
      const idle = prefersReducedMotion ? 0 : 1;
      // the alien crow's plates float loose, and a band of them slips sideways now and then
      const slipAge = time % SLIP_EVERY / SLIP_SECONDS;
      const slipHeight = mix(2.6, -1.4, slipAge);
      const slip = slipAge < 1 ? alien * idle * .22 : 0;
      const tumble = paint * (1 - paint) * 8;
      parts.forEach((part, i) => {
        const lift = Math.max(targetLift(part, rippleAge, hoverRay), part.fluffs ? fluff : 0);
        part.lift = mix(part.lift, lift, lift > part.lift ? rise : settle);

        const away = ease(clamp((open - part.delay * .7) / (1 - part.delay * .7)));
        const { mesh } = part;
        mesh.position.copy(part.home)
          .addScaledVector(part.explode, away)
          .addScaledVector(part.outward, part.lift * .13 * (1 - .7 * away));
        if (gloom && (part.community === 'leftWing' || part.community === 'rightWing')) {
          mesh.position.y -= gloom * .11; // the wings hang
          mesh.position.x += gloom * .05;
        }
        if (alien && part.lifts) {
          const breath = .75 + .25 * Math.sin(time * 1.1 * idle + part.center.y * 3);
          mesh.position.addScaledVector(part.outward, alien * .07 * breath);
        }
        if (slip) {
          const band = Math.exp(-(((part.center.y - slipHeight) / .22) ** 2));
          mesh.position.z += slip * band * (i % 2 ? 1 : -1);
          mesh.position.x += slip * band * .6;
        }
        // into its node: `center - home` is where the part's bone starts
        if (graph) mesh.position.lerp(position.copy(nodes[i]).sub(part.center).add(part.home), ease(clamp(graph * 1.2 - .1)));
        mesh.scale.setScalar(Math.max(.03, 1 - 1.15 * graph));
        const wobble = Math.sin(time * .6 + i) * .05 * idle * away;
        mesh.quaternion.setFromAxisAngle(part.spinAxis, tumble * part.spin + wobble + part.lift * .16);
        const { community } = part;
        if (wings > .001 && (community === 'leftWing' || community === 'rightWing')) {
          swing(part, SHOULDERS[community], WING_AXES[community], wings * .4 * (1 - away));
        } else if (tail && community === 'tail') swing(part, TAIL_ROOT, TAIL_AXIS, tail * (1 - away));
        if (part.isJaw) {
          mesh.rotation.z -= caw * .3;
          mesh.position.y -= caw * .1;
        }

        part.color.copy(part.baseColor).lerp(part.paint, paint * .92);
      });
    },
  };
}
