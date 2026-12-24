import type { Ray, Vector3 } from 'three/webgpu';
import type { Pose } from '../chapters';
import type { Crow, Part } from '../crow/assembly';
import { prefersReducedMotion } from '../dom';
import { clamp, ease, mix, vec } from '../math';

const RIPPLE_SECONDS = 1.6;
const RIPPLE_SPEED = 3.6;
/** The alien crow glitches for this long, this often. */
const SLIP_SECONDS = 1.1;
const SLIP_EVERY = 5;

/** `nodes` is where the graph puts each part. Moves and colours every part: exploded view, graph, paint, hover lift and click ripple. */
export function createPlumage({ parts }: Crow, nodes: Vector3[]) {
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
    update(time: number, { open, graph, paint, alien, gloom }: Pose, hoverRay: Ray | null) {
      caw *= .93;
      const rippleAge = time - ripple.startedAt;
      const idle = prefersReducedMotion ? 0 : 1;
      // the alien crow's plates float loose, and a band of them slips sideways now and then
      const slipAge = time % SLIP_EVERY / SLIP_SECONDS;
      const slipHeight = mix(2.6, -1.4, slipAge);
      const slip = slipAge < 1 ? alien * idle * .22 : 0;
      const tumble = paint * (1 - paint) * 8;
      parts.forEach((part, i) => {
        const lift = Math.max(targetLift(part, rippleAge, hoverRay), part.fluffs ? fluff : 0);
        part.lift = mix(part.lift, lift, lift > part.lift ? .3 : .07);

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
