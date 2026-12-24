import { attribute, output, uniform, vec4 } from 'three/tsl';
import {
  BufferAttribute, BufferGeometry, Color, DoubleSide, DynamicDrawUsage, Group, InstancedMesh, LineBasicNodeMaterial, LineSegments,
  Matrix4, Mesh, MeshBasicNodeMaterial, type PerspectiveCamera, SphereGeometry, Vector3,
} from 'three/webgpu';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import type { Community, Crow } from '../crow/assembly';
import { byId, prefersReducedMotion, viewHeight, viewWidth } from '../dom';
import { clamp, createRandom, ease, mix, range, vec } from '../math';
import { toSRGB } from '../screenOutput';
import { breathe } from '../slices';
import { share } from './pace';

// The crow as Semantra would show it: parts are nodes, touching parts are links, and each part of its
// anatomy is a community. Colours are Semantra's territory hues with more chroma.

/** Where each community gathers: still roughly a crow, with its wings up. */
export const PLACES: Record<Community, { at: Vector3; color: string; label: string }> = {
  head: { at: vec(2.2, 1.85, .1), color: '#3f6fa8', label: 'Head' },
  body: { at: vec(.95, .1, .5), color: '#5f8f5a', label: 'Body' },
  skeleton: { at: vec(-.7, .5, -.3), color: '#7b746a', label: 'Skeleton' },
  drive: { at: vec(-.75, -.95, .3), color: '#d2542f', label: 'Drive' },
  leftWing: { at: vec(.1, 2.25, -.6), color: '#8a6fb5', label: 'Left wing' },
  rightWing: { at: vec(-1.95, 1.75, .6), color: '#c79a35', label: 'Right wing' },
  tail: { at: vec(-2.5, -.35, 0), color: '#b8607a', label: 'Tail' },
  legs: { at: vec(.55, -2.0, 0), color: '#4a9490', label: 'Legs' },
};
const COMMUNITIES = Object.keys(PLACES) as Community[];

/** What joins up across communities, as in the real bird. */
const BRIDGES: [Community, Community, number][] = [
  ['head', 'body', 4], ['head', 'skeleton', 2], ['body', 'skeleton', 6], ['skeleton', 'drive', 5], ['body', 'drive', 3],
  ['leftWing', 'skeleton', 4], ['rightWing', 'skeleton', 4], ['leftWing', 'body', 2], ['rightWing', 'body', 2],
  ['tail', 'skeleton', 3], ['tail', 'body', 1], ['legs', 'body', 3], ['legs', 'drive', 3],
];

const BACKGROUND = new Color('#cbccc7');
const HOVER_DISTANCE = 26; // pixels
const HOP_SECONDS = .13;
const PULSE_SECONDS = .5;

interface Link {
  a: number;
  b: number;
  bridges: boolean;
}

/** Each part joins its two nearest in the same community, and the closest pairs join communities. */
async function createLinks({ parts }: Crow): Promise<Link[]> {
  const links = new Map<string, Link>();
  const join = (i: number, j: number, bridges: boolean) => {
    const [a, b] = i < j ? [i, j] : [j, i];
    if (a !== b && !links.has(`${a},${b}`)) links.set(`${a},${b}`, { a, b, bridges });
  };
  const members = (community: Community) => range(parts.length).filter(i => parts[i].community === community);
  const between = (i: number, j: number) => parts[i].center.distanceToSquared(parts[j].center);

  for (const community of COMMUNITIES) {
    await breathe();
    const all = members(community);
    const middle = all.reduce((sum, i) => sum.add(parts[i].center), vec(0, 0)).divideScalar(all.length);
    const hubs = [...all]
      .sort((i, j) => parts[i].center.distanceToSquared(middle) - parts[j].center.distanceToSquared(middle))
      .slice(0, Math.ceil(all.length / 14));
    for (const i of all) {
      for (const j of [...all].sort((p, q) => between(i, p) - between(i, q)).slice(1, 3)) join(i, j, false);
      join(i, hubs[i % hubs.length], false);
    }
    hubs.forEach((hub, k) => join(hub, hubs[(k + 1) % hubs.length], false));
  }
  for (const [from, to, count] of BRIDGES) {
    await breathe();
    const pairs = members(from).flatMap(i => members(to).map(j => [i, j, between(i, j)]));
    const used = new Set<number>();
    for (const [i, j] of pairs.sort((p, q) => p[2] - q[2])) {
      if (used.has(i) || used.has(j)) continue;
      used.add(i).add(j);
      join(i, j, true);
      if (used.size >= count * 2) break;
    }
  }
  return [...links.values()];
}

/** A small force-directed layout: nodes push apart, links pull, and communities hold together. */
async function layOut({ parts }: Crow, links: Link[]): Promise<Vector3[]> {
  const random = createRandom(5);
  const at = parts.map(({ community }) =>
    PLACES[community].at.clone().add(vec(random() - .5, random() - .5, random() - .5)));
  const push = parts.map(() => vec(0, 0));
  const d = vec(0, 0);
  for (const step of range(140)) {
    await breathe();
    const heat = 1 - step / 140;
    for (const p of push) p.set(0, 0, 0);
    for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) {
      d.copy(at[i]).sub(at[j]);
      const squared = d.lengthSq() + .004;
      if (squared > 2.2) continue;
      d.multiplyScalar(.0032 / squared);
      push[i].add(d);
      push[j].sub(d);
    }
    for (const { a, b, bridges } of links) {
      d.copy(at[b]).sub(at[a]);
      const length = d.length() || 1;
      d.multiplyScalar(bridges ? .004 : .05 * (length - .2) / length);
      push[a].add(d);
      push[b].sub(d);
    }
    at.forEach((point, i) => {
      push[i].addScaledVector(d.copy(PLACES[parts[i].community].at).sub(point), .055);
      point.add(push[i].clampLength(0, .02 + .25 * heat));
    });
  }
  return at;
}

/** A soft skin around a community: the hull of a small ball at every node. */
function createTerritory(points: Vector3[], color: string) {
  const knobs = new SphereGeometry(.2, 8, 6).attributes.position;
  const cloud = points.flatMap(p => range(knobs.count).map(i => vec(0, 0).fromBufferAttribute(knobs, i).add(p)));
  const opacity = uniform(0);
  const material = new MeshBasicNodeMaterial({ color, transparent: true, depthWrite: false });
  material.outputNode = vec4(toSRGB(output.rgb), opacity);
  const mesh = new Mesh(new ConvexGeometry(cloud), material);
  mesh.renderOrder = -1;
  return { mesh, opacity };
}

interface CommunityView {
  community: Community;
  territory: ReturnType<typeof createTerritory>;
  element: HTMLElement;
  anchor: Vector3;
  focus: number;
}

/** Shows the crow as a graph with communities, over the parts as they shrink into nodes. */
export async function createGraph(crow: Crow) {
  const { group: body, parts } = crow;
  const links = await createLinks(crow);
  const layout = await layOut(crow, links);
  const neighbours = parts.map((): number[] => []);
  for (const { a, b } of links) {
    neighbours[a].push(b);
    neighbours[b].push(a);
  }

  const group = new Group();
  const flat = new MeshBasicNodeMaterial({ side: DoubleSide });
  flat.outputNode = vec4(toSRGB(output.rgb), 1);
  const nodes = new InstancedMesh(new SphereGeometry(1, 14, 9), flat, parts.length);
  nodes.frustumCulled = false;
  nodes.instanceMatrix.setUsage(DynamicDrawUsage);
  for (const i of range(parts.length)) nodes.setColorAt(i, BACKGROUND); // warmUp() builds the shader before the first update
  group.add(nodes);
  const sizes = neighbours.map(({ length }) => .036 + .016 * Math.sqrt(length));

  // two vertices a link: a position and how dark it is
  const positions = new Float32Array(links.length * 6);
  const strengths = new Float32Array(links.length * 2);
  const linkGeometry = new BufferGeometry();
  linkGeometry.setAttribute('position', new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage));
  linkGeometry.setAttribute('strength', new BufferAttribute(strengths, 1).setUsage(DynamicDrawUsage));
  const ink = new LineBasicNodeMaterial({ color: '#16150f', transparent: true, depthWrite: false });
  ink.outputNode = vec4(toSRGB(output.rgb), attribute<'float'>('strength', 'float'));
  const lines = new LineSegments(linkGeometry, ink);
  lines.frustumCulled = false;
  group.add(lines);

  const labels = byId('communities');
  const communities: CommunityView[] = [];
  for (const community of COMMUNITIES) {
    await breathe();
    const members = range(parts.length).filter(i => parts[i].community === community);
    const { color, label } = PLACES[community];
    const territory = createTerritory(members.map(i => layout[i]), color);
    group.add(territory.mesh);
    const top = Math.max(...members.map(i => layout[i].y)) + .3;
    const middle = members.reduce((sum, i) => sum.add(layout[i]), vec(0, 0)).divideScalar(members.length);
    const element = document.createElement('span');
    element.textContent = label;
    labels.append(element);
    communities.push({ community, territory, element, anchor: middle.setY(top), focus: 1 });
  }
  const communityOf = parts.map(part => COMMUNITIES.indexOf(part.community));
  const hues = COMMUNITIES.map(community => new Color(PLACES[community].color));

  body.add(group);

  const now = parts.map(() => vec(0, 0));
  const matrix = new Matrix4();
  const toBody = new Matrix4();
  const tint = new Color();
  const projected = vec(0, 0);
  let hovered = -1;
  let hops: number[] = [];
  let pulsedAt = -99;

  /** The node nearest to a point on the page, or -1. */
  function nodeAt(camera: PerspectiveCamera, x: number, y: number): number {
    let best = -1, bestDistance = HOVER_DISTANCE;
    now.forEach((point, i) => {
      projected.copy(point).applyMatrix4(body.matrixWorld).project(camera);
      const distance = Math.hypot((projected.x + 1) / 2 * viewWidth() - x, (1 - projected.y) / 2 * viewHeight() - y);
      if (distance < bestDistance) {
        best = i;
        bestDistance = distance;
      }
    });
    return best;
  }

  return {
    group,
    /** Where each part goes, in the crow's space. */
    layout,
    /** The lens leaves these out. */
    extras: [lines, ...communities.map(c => c.territory.mesh)],

    /** A click sends a pulse along the links, from the node there or from any. */
    pulse(time: number, camera: PerspectiveCamera, x: number, y: number) {
      const hit = nodeAt(camera, x, y);
      const start = hit < 0 ? Math.floor(Math.random() * parts.length) : hit;
      hops = parts.map(() => Infinity);
      hops[start] = 0;
      const queue = [start];
      for (const i of queue) for (const j of neighbours[i]) {
        if (hops[j] < Infinity) continue;
        hops[j] = hops[i] + 1;
        queue.push(j);
      }
      pulsedAt = time;
    },

    /** Call once the parts and camera are in place. `cursor` is in pixels, or null when nothing hovers. */
    update(time: number, amount: number, camera: PerspectiveCamera, cursor: { x: number; y: number } | null) {
      group.visible = amount > .01;
      labels.style.opacity = String(ease(clamp(amount * 4 - 3)));
      if (!group.visible) return;

      const gathered = ease(clamp(amount * 1.2 - .1));
      toBody.copy(body.matrixWorld).invert();
      parts.forEach(({ mesh }, i) => {
        now[i].setFromMatrixPosition(mesh.matrixWorld).applyMatrix4(toBody).lerp(layout[i], gathered);
        if (prefersReducedMotion) return;
        now[i].x += Math.sin(time * .7 + i) * .018 * gathered;
        now[i].y += Math.cos(time * .6 + i * 1.7) * .018 * gathered;
      });

      hovered = cursor && amount > .8 ? nodeAt(camera, cursor.x, cursor.y) : -1;
      const focused = hovered < 0 ? -1 : communityOf[hovered];
      communities.forEach((entry, i) => {
        entry.focus = mix(entry.focus, focused < 0 || focused === i ? 1 : .16, prefersReducedMotion ? 1 : share(.15));
        entry.territory.opacity.value = ease(clamp(amount * 3 - 2)) * (focused === i ? .3 : .17) * entry.focus;
        projected.copy(entry.anchor).applyMatrix4(body.matrixWorld).project(camera);
        entry.element.style.translate =
          `${(projected.x + 1) / 2 * viewWidth()}px ${(1 - projected.y) / 2 * viewHeight()}px`;
        entry.element.style.opacity = String(entry.focus);
      });

      const pulseOf = (i: number) => {
        const age = (time - pulsedAt - hops[i] * HOP_SECONDS) / PULSE_SECONDS;
        return age > 0 && age < 1 ? Math.sin(age * Math.PI) : 0;
      };
      parts.forEach((_, i) => {
        const { focus } = communities[communityOf[i]];
        const pulse = pulseOf(i);
        const size = sizes[i] * ease(clamp(amount * 2 - .5)) * (1 + pulse * .9 + (i === hovered ? .6 : 0));
        nodes.setMatrixAt(i, matrix.makeScale(size, size, size).setPosition(now[i]));
        nodes.setColorAt(i, tint.copy(BACKGROUND).lerp(hues[communityOf[i]], mix(.3, 1, focus)));
      });
      nodes.instanceMatrix.needsUpdate = true;
      nodes.instanceColor!.needsUpdate = true;

      links.forEach(({ a, b, bridges }, i) => {
        now[a].toArray(positions, i * 6);
        now[b].toArray(positions, i * 6 + 3);
        const touched = a === hovered || b === hovered;
        const focus = Math.max(communities[communityOf[a]].focus, communities[communityOf[b]].focus);
        const strength = touched ? .95 : (bridges ? .42 : .26) * focus;
        strengths[i * 2] = amount * Math.min(1, strength + pulseOf(a) * .6);
        strengths[i * 2 + 1] = amount * Math.min(1, strength + pulseOf(b) * .6);
      });
      linkGeometry.attributes.position.needsUpdate = true;
      linkGeometry.attributes.strength.needsUpdate = true;
    },
  };
}
