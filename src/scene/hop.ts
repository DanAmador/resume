import { prefersReducedMotion } from '../dom';
import { clamp, ease, mix, range } from '../math';

// Crows get around in two-footed hops, always the way they face. This one hops to the front of its platform,
// has a look, and later hops around in a small loop to the back again.

/** Sinks, pushes off with its feet still down, flies, and takes the landing in its knees. */
const SINK_SECONDS = .13;
const PUSH_SECONDS = .07;
const AIR_SECONDS = .29;
const LAND_SECONDS = .16;
const TAKE_OFF = SINK_SECONDS + PUSH_SECONDS;
const TOUCH_DOWN = TAKE_OFF + AIR_SECONDS;
const HOP_SECONDS = TOUCH_DOWN + LAND_SECONDS;
const HOP_HEIGHT = .27;

/** Where it stops, ahead of the middle of the platform and behind it. */
const FRONT = .3;
const BACK = -.32;
const LOOP_HOPS = 6;
const FULL_TURN = Math.PI * 2;

const between = (min: number, max: number) => mix(min, max, Math.random());

/** On the platform. `yaw` is on top of where the body faces anyway. */
interface Spot {
  x: number;
  z: number;
  yaw: number;
}

const blend = (a: Spot, b: Spot, t: number): Spot =>
  ({ x: mix(a.x, b.x, t), z: mix(a.z, b.z, t), yaw: mix(a.yaw, b.yaw, t) });

/** Follows a target like something with weight: a little late, and a little too far. */
function createSpring(stiffness: number, damping: number) {
  let speed = 0;
  const spring = {
    value: 0,
    follow(target: number, dt: number) {
      const steps = Math.ceil(dt * 240);
      for (let i = 0; i < steps; i++) {
        speed += ((target - spring.value) * stiffness - speed * damping) * dt / steps;
        spring.value += speed * dt / steps;
      }
    },
  };
  return spring;
}

/** One bout of hops from where it stands. `facing` is where the body points at yaw 0. */
function plan(from: Spot, facing: number): Spot[] {
  const cos = Math.cos(facing), sin = Math.sin(facing);
  const ahead = from.x * cos - from.z * sin;
  const aside = from.x * sin + from.z * cos;
  const spot = (a: number, s: number, yaw: number): Spot => ({ x: a * cos + s * sin, z: s * cos - a * sin, yaw });

  if (ahead < .1) {
    const count = FRONT - ahead > .4 ? 2 : 1;
    return range(count).map(i => spot(mix(ahead, FRONT, (i + 1) / count), aside * (1 - (i + 1) / count), from.yaw));
  }
  // six hops, a sixth of a turn each: long ones while it faces back, short ones to turn on
  const side = Math.random() < .5 ? -1 : 1;
  const long = .1 + (ahead - BACK) / 2;
  let a = ahead, s = aside;
  return range(LOOP_HOPS).map(i => {
    const angle = side * (i + 1) / LOOP_HOPS * FULL_TURN;
    const length = Math.cos(angle) < -.1 ? long : .1;
    a += Math.cos(angle) * length;
    s -= Math.sin(angle) * length + aside / LOOP_HOPS;
    return spot(a, s, from.yaw + angle);
  });
}

export function createHop() {
  let from: Spot = { x: 0, z: 0, yaw: 0 }, to = from;
  let bout: Spot[] = [];
  let startedAt = -9, lastTime = 0;
  let nextAt = performance.now() / 1000 + 3;
  const legs = createSpring(1500, 48);
  const tilt = createSpring(700, 32);
  const wings = createSpring(420, 25);
  const tail = createSpring(260, 17);

  const hop = {
    body: from,
    /** The middle between the feet. They leave later than the body and arrive before it. */
    feet: from,
    /** Of the body, with the legs' bending, and of the feet, which it tucks up. */
    height: 0,
    feetHeight: 0,
    /** Beak up is positive. */
    pitch: 0,
    /** How far the wings are held out, about 0 to 1, and the tail raised, in radians. */
    wings: 0,
    tail: 0,
    /** 0 to 1 while it is in the air: how far the feet have caught up. */
    air: 0,

    /** Starts the next bout as soon as it can. */
    go() {
      if (!bout.length) nextAt = 0;
    },

    /** Puts off the next hop. One in the air still lands. */
    wait(time: number) {
      nextAt = Math.max(nextAt, time + .25);
    },

    /** `scale` is 0 to 1, for smaller platforms. `free` is false while it has something else to do. */
    update(time: number, facing: number, scale: number, free: boolean) {
      if (prefersReducedMotion) return;
      const dt = clamp(time - lastTime, 0, .05);
      lastTime = time;

      if (time - startedAt >= HOP_SECONDS) {
        from = to;
        if (!free) {
          // back to where it faced before, on foot
          const rest = Math.round(to.yaw / FULL_TURN) * FULL_TURN;
          from = to = { ...to, yaw: mix(to.yaw, rest, 1 - Math.exp(-dt * 4)) };
          bout = [];
          nextAt = Math.max(nextAt, time + 1);
        } else if (time > nextAt) {
          if (!bout.length) bout = plan(from, facing);
          to = bout.shift()!;
          startedAt = time;
          nextAt = time + HOP_SECONDS + (bout.length ? between(0, .06) : between(3.5, 8));
        }
      }

      const since = time - startedAt;
      const pushed = clamp((since - SINK_SECONDS) / PUSH_SECONDS);
      const flown = clamp((since - TAKE_OFF) / AIR_SECONDS);
      const landed = clamp((since - TOUCH_DOWN) / LAND_SECONDS);
      const flying = flown > 0 && flown < 1;

      const moved = .1 * pushed ** 2 + .8 * flown + .1 * (1 - (1 - landed) ** 2);
      const scaled = ({ x, z, yaw }: Spot): Spot => ({ x: x * scale, z: z * scale, yaw });
      const turned = ease(clamp((since - SINK_SECONDS) / (PUSH_SECONDS + AIR_SECONDS * .5))); // the body leads the turn
      hop.body = scaled({ ...blend(from, to, moved), yaw: mix(from.yaw, to.yaw, turned) });
      hop.feet = scaled(blend(from, to, ease(flown)));
      hop.air = flying ? ease(clamp(flown * 1.7)) : 0;

      const arc = 4 * flown * (1 - flown) * HOP_HEIGHT * mix(.6, 1, scale);
      // what the muscles aim for: [knees bent, beak up, wings out, tail up]
      const [bend, up, out, raised] =
        since < SINK_SECONDS ? [.2, -.24, .1, .22]
          : since < TAKE_OFF ? [-.1, .2, .7, -.3]
            : flown < .55 ? [0, .16, .85, -.22]
              : flying ? [-.03, -.04, .6, .1]
                : landed < .45 ? [.21, -.2, .25, .3]
                  : [0, 0, 0, 0];
      legs.follow(bend, dt);
      tilt.follow(up, dt);
      wings.follow(out, dt);
      tail.follow(raised, dt);
      hop.height = arc - legs.value;
      hop.feetHeight = arc + (flying ? Math.sin(flown * Math.PI) * .11 : 0);
      hop.pitch = tilt.value;
      hop.wings = Math.max(0, wings.value);
      hop.tail = tail.value;
    },
  };
  return hop;
}
