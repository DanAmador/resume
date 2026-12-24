import {
  BufferGeometry, DoubleSide, DynamicDrawUsage, Float32BufferAttribute, Group, Matrix4, Mesh, type Object3D, Quaternion, Vector3,
} from 'three/webgpu';
import { torso } from '../crow/body';
import { plate } from '../crow/geometry';
import { prefersReducedMotion } from '../dom';
import { clamp, mix, range, vec } from '../math';
import { standard } from '../screenOutput';

// Cloth with Verlet integration: a point has no velocity, only where it is and where it was. Each step moves
// it on by that difference plus gravity, then nudges neighbours back to their distance and out of the chest.
// Points are in the crow's space, so the knot and the chest stay put; when the crow moves, the points are
// moved the other way first, and that is what makes the tie lag behind and swing.

const ROWS = 15;
const COLUMNS = 3;
const GRAVITY = 12;
const STEPS_PER_SECOND = 240;
const ROUNDS = 10;
/** Share of the speed left after a second. With reduced motion it sinks back without swinging. */
const KEEP = prefersReducedMotion ? .001 : .22;
const BREEZE = prefersReducedMotion ? 0 : .5;
/** How far off the chest it rests, as a share of the chest's radius. Clears the feathers. */
const LIFT = 1.18;
/** Share of the sliding that rubbing on the feathers stops, each step. */
const FRICTION = .06;
/** After a gap this long it starts again, already hanging. */
const LONGEST_GAP = .25;

const TOP = .91;
const LENGTH = 1.02;
const TIP = 12 / 14;
const halfWidth = (t: number) => t < TIP ? mix(.055, .15, t / TIP) : mix(.15, .004, (t - TIP) / (1 - TIP));

/** Slices of the chest, tail to neck, to push the cloth out of. */
const SLICES = range(41).map(i => {
  const u = i / 40;
  const center = torso.center(u);
  const along = torso.center(Math.min(1, u + .004)).sub(torso.center(Math.max(0, u - .004))).normalize();
  const radii = torso.radii(u);
  return { center, along, up: radii.x * LIFT, side: radii.y * LIFT };
});

/** Moves a point in the crow's space out of the chest. Returns whether it was inside. */
function leaveChest(point: Vector3): boolean {
  const ahead = ({ center, along }: typeof SLICES[number]) => (point.x - center.x) * along.x + (point.y - center.y) * along.y;
  let nearest = 0;
  let distance = Infinity;
  for (let i = 0; i < SLICES.length; i++) {
    const { center } = SLICES[i];
    const d = (point.x - center.x) ** 2 + (point.y - center.y) ** 2;
    if (d < distance) { distance = d; nearest = i; }
  }
  const beyond = ahead(SLICES[nearest]);
  const other = nearest + (beyond > 0 ? 1 : -1);
  if (other < 0 || other >= SLICES.length) return false; // past the neck or the tail
  const a = SLICES[nearest], b = SLICES[other];
  const t = clamp(beyond / (beyond - ahead(b) || 1));
  // along this slice: `out` is up or down, z is sideways
  const x = mix(a.center.x, b.center.x, t), y = mix(a.center.y, b.center.y, t);
  const alongX = mix(a.along.x, b.along.x, t), alongY = mix(a.along.y, b.along.y, t);
  const out = (point.y - y) * alongX - (point.x - x) * alongY;
  const depth = Math.hypot(out / mix(a.up, b.up, t), point.z / mix(a.side, b.side, t));
  if (depth >= 1 || depth < .01) return false;
  const push = out * (1 / depth - 1);
  point.x -= push * alongY;
  point.y += push * alongX;
  point.z /= depth;
  return true;
}

/** Goes on the crow's body: a stiff knot, and cloth below it. */
export function createTie(body: Object3D) {
  const group = new Group();
  const cloth = standard({ color: '#e4481f', roughness: .7, side: DoubleSide });
  const knot = new Mesh(plate((u, v) => {
    const across = (2 * v - 1) * mix(.105, .06, u);
    return torso.surface(mix(.955, .895, u), Math.PI, 1.27).setZ(across).add(vec(-.5 * across * across, 0));
  }, 6, 6, .014), cloth);

  // it starts flat, straight down from the knot
  const top = torso.surface(TOP, Math.PI, 1.2);
  const start = range(ROWS).flatMap(row => range(COLUMNS).map(column => {
    const t = row / (ROWS - 1);
    return vec(top.x, top.y - t * LENGTH, (column - 1) * halfWidth(t));
  }));
  const now = start.map(point => point.clone());
  const before = start.map(point => point.clone());

  const reach = start.map((point, i) => point.distanceTo(start[i % COLUMNS]) * 1.01);

  /** Pairs that keep their distance. The softer ones, two rows apart, resist folding. */
  const threads: { a: number; b: number; length: number; stiffness: number }[] = [];
  const tieUp = (row: number, column: number, rows: number, columns: number, stiffness: number) => {
    const other = column + columns;
    if (row + rows >= ROWS || other < 0 || other >= COLUMNS) return;
    const a = row * COLUMNS + column, b = (row + rows) * COLUMNS + other;
    threads.push({ a, b, length: start[a].distanceTo(start[b]), stiffness });
  };
  for (const row of range(ROWS)) for (const column of range(COLUMNS)) {
    tieUp(row, column, 0, 1, 1);
    tieUp(row, column, 0, 2, 1);
    tieUp(row, column, 1, 0, 1);
    tieUp(row, column, 1, 1, .6);
    tieUp(row, column, 1, -1, .6);
    tieUp(row, column, 2, 0, .12);
  }

  const geometry = new BufferGeometry();
  const positions = new Float32BufferAttribute(new Float32Array(now.length * 3), 3).setUsage(DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  geometry.setIndex(range(ROWS - 1).flatMap(row => range(COLUMNS - 1).flatMap(column => {
    const a = row * COLUMNS + column, b = a + COLUMNS;
    return [a, b, a + 1, a + 1, b, b + 1];
  })));
  const blade = new Mesh(geometry, cloth);
  blade.frustumCulled = false; // its bounds would have to follow it
  group.add(knot, blade);
  for (const mesh of [knot, blade]) mesh.castShadow = true;
  body.add(group);

  const place = new Vector3(), lastPlace = new Vector3(), stepPlace = new Vector3();
  const turn = new Quaternion(), lastTurn = new Quaternion(), stepTurn = new Quaternion(), turnBack = new Quaternion();
  const size = new Vector3(), pull = new Vector3(), offset = new Vector3();
  const from = new Matrix4(), to = new Matrix4(), move = new Matrix4();
  let lastTime: number | null = null;
  let lastStep = 1 / STEPS_PER_SECOND;

  /** One step in the crow's space, which is turned by `facing`. */
  function step(seconds: number, time: number, facing: Quaternion) {
    const keep = KEEP ** seconds * seconds / lastStep;
    lastStep = seconds;
    pull.set(BREEZE * Math.sin(time * 1.9), -GRAVITY, BREEZE * Math.sin(time * 1.3 + 1))
      .applyQuaternion(turnBack.copy(facing).invert()).multiplyScalar(seconds * seconds);
    for (let i = COLUMNS; i < now.length; i++) {
      offset.copy(now[i]).sub(before[i]).multiplyScalar(keep).add(pull);
      before[i].copy(now[i]);
      now[i].add(offset);
    }
    for (let round = 0; round < ROUNDS; round++) {
      for (const { a, b, length, stiffness } of threads) {
        offset.copy(now[b]).sub(now[a]);
        const distance = offset.length();
        if (distance < 1e-6 || b < COLUMNS) continue;
        // the first row is held by the knot, so the other end does all the moving
        const held = a < COLUMNS;
        offset.multiplyScalar((distance - length) / distance * stiffness * (held ? 1 : .5));
        if (!held) now[a].add(offset);
        now[b].sub(offset);
      }
    }
    // a sudden jerk is more than those rounds can take back, so nothing gets further from the knot than the cloth is long
    for (let i = COLUMNS; i < now.length; i++) {
      const knotted = now[i % COLUMNS];
      now[i].sub(knotted).clampLength(0, reach[i]).add(knotted);
    }
    for (let i = COLUMNS; i < now.length; i++) {
      if (leaveChest(now[i])) before[i].lerp(now[i], FRICTION);
    }
  }

  function hang(time: number) {
    start.forEach((point, i) => {
      now[i].copy(point);
      before[i].copy(point);
    });
    for (const i of range(180)) {
      step(1 / 120, time, turn);
      // without most of its speed it settles instead of swinging
      if (i % 4 === 0) before.forEach((point, k) => point.lerp(now[k], .5));
    }
    before.forEach((point, k) => point.copy(now[k]));
  }

  return {
    group,

    /** Call once the crow is in place. `snap` shows it at rest. */
    update(time: number, shown: number, snap: boolean) {
      group.visible = shown > .01;
      if (!group.visible) {
        lastTime = null;
        return;
      }
      group.scale.setScalar(shown);
      body.updateWorldMatrix(true, false);
      body.matrixWorld.decompose(place, turn, size);
      const seconds = lastTime === null ? Infinity : time - lastTime;
      if (snap || seconds < 0 || seconds > LONGEST_GAP) hang(time);
      else if (seconds > 0) {
        const steps = Math.ceil(seconds * STEPS_PER_SECOND);
        from.compose(lastPlace, lastTurn, size);
        for (let i = 1; i <= steps; i++) {
          to.compose(stepPlace.lerpVectors(lastPlace, place, i / steps), stepTurn.slerpQuaternions(lastTurn, turn, i / steps), size);
          move.copy(to).invert().multiply(from);
          for (let k = COLUMNS; k < now.length; k++) {
            now[k].applyMatrix4(move);
            before[k].applyMatrix4(move);
          }
          from.copy(to);
          step(seconds / steps, time, stepTurn);
        }
      }
      lastTime = time;
      lastPlace.copy(place);
      lastTurn.copy(turn);

      now.forEach(({ x, y, z }, i) => positions.setXYZ(i, x, y, z));
      positions.needsUpdate = true;
      geometry.computeVertexNormals();
    },
  };
}
