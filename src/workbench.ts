// The crow on its own, for crow.html. The site (main.ts) does the same with more around it,
// so this is the place to start reading. Each frame goes through the steps in frame().

import { output, vec4 } from 'three/tsl';
import {
  Color, CylinderGeometry, Group, Mesh, MeshBasicNodeMaterial, type Object3D, Raycaster, SphereGeometry, Vector2, Vector3,
} from 'three/webgpu';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { countPage } from './count';
import { createCrow } from './crow';
import { INSIDES_LAYER, type Part } from './crow/assembly';
import { crowMaterial, setOtherworld, sweep } from './crow/materials';
import { uploadPieces } from './crow/partTable';
import { byId, measureView, prefersReducedMotion, viewHeight, viewWidth } from './dom';
import { clamp, createRandom, ease, mix, vec } from './math';
import { createGraph, PLACES } from './scene/graph';
import { createHop } from './scene/hop';
import { setTime, share } from './scene/pace';
import { createPaint } from './scene/paint';
import { createPlumage } from './scene/plumage';
import { createQuality } from './scene/quality';
import { BACKGROUND, createCamera, createRenderer, createScene } from './scene/stage';
import { createStance } from './scene/stance';
import { toSRGB } from './screenOutput';
import { createSplats } from './splats';

/* ---------- build everything once ---------- */

countPage();

const canvas = byId<HTMLCanvasElement>('gl');
const renderer = await createRenderer(canvas, new URLSearchParams(location.search).has('webgl'));
const { scene, shadow } = createScene(renderer);
scene.background = BACKGROUND;
scene.matrixWorldAutoUpdate = false; // step 4 does it
const camera = createCamera();
camera.layers.enable(INSIDES_LAYER);
camera.position.set(3.4, 1.4, 14);
const orbit = new OrbitControls(camera, canvas);
orbit.target.set(0, .2, 0);
orbit.minDistance = 2;
orbit.maxDistance = 30;

const random = createRandom(7);
const crow = createCrow(random);
scene.add(crow.group);
crow.head.rotation.order = 'YZX';
for (const lid of crow.eyelids) lid.rotation.x = Math.PI; // eyes open

const plumage = createPlumage(crow); // moves the pieces
const hop = createHop();
const stance = createStance(crow); // bends the legs
const graph = await createGraph(crow); // the dots and their links
const paint = await createPaint(crow, new Group()); // outlines and paint
const splats = await createSplats(crow.parts, [], random, { crow: 24000, landscape: 0 });
scene.add(splats.mesh);

/* ---------- the sliders ---------- */

const form = byId<HTMLFormElement>('controls');
const input = (name: string) => form.elements.namedItem(name) as HTMLInputElement;
/** The sliders' values, following them smoothly. Most are the rows of chapters.ts. */
const now = { open: 0, graph: 0, paint: 0, splat: 0, alien: 0, head: 0, crouch: 0 };

function followSliders() {
  for (const name of Object.keys(now) as (keyof typeof now)[]) {
    const wanted = input(name).valueAsNumber;
    now[name] = Math.abs(wanted - now[name]) < .0005 ? wanted : mix(now[name], wanted, share(.15));
  }
}

byId('hop').addEventListener('click', hop.go);

/* ---------- one frame ---------- */

const GROUND = -1.24;
/** The clicked piece with its path, and the joints. The key in workbench.css has the same colours. */
const PIECE_COLOR = '#ff5a1f';
const JOINT_COLOR = '#00b4ff';
const hues = new Map(Object.entries(PLACES).map(([name, { color }]) => [name, new Color(color)]));

function frame(milliseconds: number) {
  const time = milliseconds / 1000;
  setTime(time);

  // 1. Read the sliders. On the site, scrolling sets these numbers.
  followSliders();

  // 2. Bend the joints. The feet stay on the ground, so the knees have to give.
  crow.head.rotation.y = now.head * 1.4;
  const together = 1 - ease(clamp(Math.max(now.open, now.graph) * 4));
  hop.update(time, 0, together, together === 1);
  crow.group.position.set(hop.body.x, hop.height * together - now.crouch * .32, hop.body.z);
  crow.group.rotation.set(0, hop.body.yaw, hop.pitch * together);
  crow.head.rotation.z = -hop.pitch * together * .85;
  plumage.balance(hop.wings * together, hop.tail * together);
  stance.update({
    time, heading: 0, bodyYaw: hop.feet.yaw, lean: hop.feet, hop: hop.feetHeight, air: hop.air, ground: () => GROUND, snap: false,
    weight: together, // loose legs go back to how they were built
  });

  // 3. Move each piece away from its home, or into its dot.
  plumage.update(time, { ...now, gloom: 0, turn: 0 }, null, graph.layout);
  if (input('groups').checked) for (const part of crow.parts) part.color.copy(hues.get(part.community)!);
  if (picked) picked.color.set(PIECE_COLOR);

  // 4. Work out where that puts everything, and send one table with all pieces to the graphics card.
  scene.updateMatrixWorld();
  uploadPieces(now.paint);

  // 5. Choose the look. All three draw the same pieces from the same table.
  paint.update(time, now.paint);
  setOtherworld(now.alien, prefersReducedMotion ? 0 : time, crow.group);
  sweep.value = mix(-5.5, 5.5, now.splat); // solid to the right of it, splats to the left
  const showsSplats = now.splat > .001;
  const material = crowMaterial(now.paint > .001 ? 'ink' : now.alien > .001 || showsSplats ? 'alien' : 'plain');
  for (const mesh of crow.solids) {
    mesh.material = material;
    mesh.visible = now.graph < .98 && now.splat < .999;
  }
  splats.mesh.visible = showsSplats;
  splats.uniforms.time.value = prefersReducedMotion ? 0 : time;

  // 6. Draw.
  orbit.update();
  camera.updateMatrixWorld();
  if (showsSplats) splats.update(camera, false, false, false);
  graph.update(time, now.graph, camera, null);
  drawJoints();
  shadow.needsUpdate = true;
  renderer.render(scene, camera);
}

/* ---------- explaining: the joints, and the clicked piece ---------- */

/** Shows through the crow. */
function overlay(color: string) {
  const material = new MeshBasicNodeMaterial({ color, depthTest: false, transparent: true });
  material.outputNode = vec4(toSRGB(output.rgb), 1);
  return material;
}

const helpers = new Group();
scene.add(helpers);
const UP = vec(0, 1);

/** A line between two points that can move. */
function createStick(color: string, radius: number) {
  const mesh = new Mesh(new CylinderGeometry(radius, radius, 1, 8), overlay(color));
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  helpers.add(mesh);
  return {
    mesh,
    set(from: Vector3, to: Vector3) {
      const along = to.clone().sub(from);
      mesh.position.copy(from).lerp(to, .5);
      mesh.scale.y = Math.max(.0001, along.length());
      mesh.quaternion.setFromUnitVectors(UP, along.normalize());
      mesh.updateMatrixWorld();
    },
  };
}

/** Every joint and the one it hangs from, as a tree. The body itself is the root. */
const joints: { name: string; bone: Object3D; from: Object3D }[] = [
  { name: 'the neck', bone: crow.head, from: crow.group },
  ...crow.eyelids.map(bone => ({ name: 'an eyelid', bone, from: crow.head })),
  ...crow.legs.flatMap(({ thighBone, shinBone, shankBone, footBone }) => [
    { name: 'a hip', bone: thighBone.group, from: crow.group },
    { name: 'a knee', bone: shinBone.group, from: thighBone.group },
    { name: 'an ankle', bone: shankBone.group, from: shinBone.group },
    { name: 'a foot', bone: footBone.group, from: shankBone.group },
  ]),
];
const drawnJoints = joints.map(joint => {
  const ball = new Mesh(new SphereGeometry(.05, 16, 12), overlay(JOINT_COLOR));
  ball.renderOrder = 11;
  helpers.add(ball);
  return { ...joint, ball, stick: createStick(JOINT_COLOR, .014) };
});
const flight = createStick(PIECE_COLOR, .012);

/** The middle of the body, where the neck and hips are taken to start. */
const ROOT = vec(0, .6);
const placeOf = (bone: Object3D) =>
  bone === crow.group ? crow.group.localToWorld(ROOT.clone()) : bone.getWorldPosition(vec(0, 0));

function drawJoints() {
  const shown = input('joints').checked;
  for (const { bone, from, ball, stick } of drawnJoints) {
    ball.visible = stick.mesh.visible = shown;
    ball.position.copy(placeOf(bone));
    ball.updateMatrixWorld();
    stick.set(placeOf(from), ball.position);
  }
  flight.mesh.visible = !!picked;
  if (picked) flight.set(picked.mesh.parent!.localToWorld(picked.home.clone()), picked.mesh.getWorldPosition(vec(0, 0)));
}

let picked: Part | null = null;
const raycaster = new Raycaster();
const hint = byId('piece').textContent;

/** The piece under the cursor, or the nearest one, which is how the small dots are hit. */
function pieceAt(x: number, y: number): Part | null {
  raycaster.setFromCamera(new Vector2(x / viewWidth() * 2 - 1, 1 - y / viewHeight() * 2), camera);
  const hit = now.graph < .5 && raycaster.intersectObjects(crow.parts.map(part => part.mesh), false)[0];
  if (hit) return crow.parts.find(part => part.mesh === hit.object)!;
  let nearest: Part | null = null, distance = 18; // pixels
  for (const part of crow.parts) {
    const { x: px, y: py } = part.mesh.getWorldPosition(vec(0, 0)).project(camera);
    const away = Math.hypot((px + 1) / 2 * viewWidth() - x, (1 - py) / 2 * viewHeight() - y);
    if (away < distance) [nearest, distance] = [part, away];
  }
  return nearest;
}

function describe(part: Part): string {
  const joint = joints.find(({ bone }) => bone === part.mesh.parent);
  return [
    `Piece ${crow.parts.indexOf(part) + 1} of ${crow.parts.length}`,
    `Group: ${PLACES[part.community].label.toLowerCase()}`,
    `Material: ${part.surface}`,
    `Moves with: ${joint?.name ?? 'the body'}`,
    `Flies: ${part.explode.length().toFixed(1)} units, along the orange line`,
  ].join('\n');
}

let pressed = { x: 0, y: 0 };
canvas.addEventListener('pointerdown', ({ offsetX: x, offsetY: y }) => { pressed = { x, y }; });
canvas.addEventListener('pointerup', ({ offsetX: x, offsetY: y }) => {
  if (Math.hypot(x - pressed.x, y - pressed.y) > 6) return; // that was a drag
  picked = pieceAt(x, y);
  byId('piece').textContent = picked ? describe(picked) : hint;
  byId('piece').classList.toggle('picked', !!picked);
});
form.addEventListener('reset', () => {
  picked = null;
  byId('piece').textContent = hint;
  byId('piece').classList.remove('picked');
});

/* ---------- size, and go ---------- */

/** Half of what the view must span from side to side, at a distance of 1. */
const HALF_WIDTH = .27;

function resize() {
  renderer.setSize(viewWidth(), viewHeight(), false);
  camera.aspect = viewWidth() / viewHeight();
  // wide enough for the crow and its dots, however narrow the window is
  camera.fov = Math.max(28, 2 * Math.atan(HALF_WIDTH / camera.aspect) * 180 / Math.PI);
  camera.updateProjectionMatrix();
}
measureView(canvas);
const quality = createQuality(renderer, resize);
new ResizeObserver(() => { if (measureView(canvas)) resize(); }).observe(canvas);

renderer.setAnimationLoop(time => {
  quality.watch(time);
  frame(time);
});
