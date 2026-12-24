import { type Ray, Raycaster } from 'three/webgpu';
import { type Pose, poseAt, scrollProgress } from './chapters';
import { createCrow } from './crow';
import { INSIDES_LAYER } from './crow/assembly';
import { createAlien } from './crow/alien';
import { paintMaterials } from './crow/batch';
import { inked } from './crow/ink';
import { otherworld, otherworldTime, sweep } from './crow/materials';
import { uploadPieces } from './crow/partTable';
import { byId, isSmallScreen, measureView, prefersReducedMotion, viewHeight, viewWidth } from './dom';
import { clamp, createRandom, ease, mix, vec } from './math';
import { createDizzy } from './scene/dizzy';
import { createField } from './scene/field';
import { createGaze } from './scene/gaze';
import { createGloom, SIP } from './scene/gloom';
import { createGraph } from './scene/graph';
import { createLens, type LensMode } from './scene/lens';
import { createMood } from './scene/mood';
import { createPaint } from './scene/paint';
import { createPlumage } from './scene/plumage';
import { createPointer } from './scene/pointer';
import { createQuality } from './scene/quality';
import { BACKGROUND, createCamera, createRenderer, createScene, poseCamera } from './scene/stage';
import { createStance, type Ground } from './scene/stance';
import { createStand, STAND_TOP } from './scene/stand';
import { warmUp } from './scene/warmUp';
import { createSplats } from './splats';
import { waymarkerTop } from './splats/landscape';

declare global {
  interface Window {
    /** Only with ?still: draws one frame and returns the part count. For screenshots. */
    still?: (mode?: LensMode, x?: number, y?: number, now?: number) => number;
  }
}

const query = new URLSearchParams(location.search);
const isStill = query.has('still');
const INTRO_DELAY = .5;
const INTRO_SECONDS = 2.2;
/** Frames between two shadow renders, and between two sorts of the splats. */
const SHADOW_EVERY = isSmallScreen ? 2 : 1;
const SORT_EVERY = isSmallScreen ? 3 : 2;

const canvas = byId<HTMLCanvasElement>('gl');
const renderer = await createRenderer(canvas, query.has('webgl')); // ?webgl tests the fallback
const { scene, shadow } = createScene(renderer);
const camera = createCamera();
camera.layers.enable(INSIDES_LAYER);

const random = createRandom(7);
const crow = createCrow(random);
const alien = createAlien(crow);
const stand = createStand();
const paint = createPaint(crow, stand.group);
const graph = createGraph(crow);
const dizzy = createDizzy();
const gloom = createGloom(crow);
const field = createField(isSmallScreen ? 24000 : 80000);
const splats = createSplats(crow.parts, [
  { sources: alien.solids, count: isSmallScreen ? 2500 : 5000 },
], random, isSmallScreen ? { crow: 20000, landscape: 18000 } : { crow: 52000, landscape: 45000 });
scene.matrixWorldAutoUpdate = false; // frame() does it once, and the lens needs no second time
scene.add(crow.group, splats.mesh, stand.group, field.group, gloom.group, dizzy.gears);

const raycaster = new Raycaster();
const plumage = createPlumage(crow, graph.layout);

/** Close enough to a part to mean the crow, also when it is in pieces. */
function pointsAtCrow(ray: Ray): boolean {
  const position = vec(0, 0);
  return crow.parts.some(({ mesh }) => ray.distanceSqToPoint(mesh.getWorldPosition(position)) < .05);
}

const cursorPixels = () => ({ x: (pointer.aim.x + 1) / 2 * viewWidth(), y: (1 - pointer.aim.y) / 2 * viewHeight() });

const pointer = createPointer(canvas, {
  onTap() {
    raycaster.setFromCamera(pointer.aim, camera);
    plumage.ruffle(raycaster.ray);
    mood.click();
    gloom.cheer(performance.now() / 1000);
    if (inked.value > .5) paint.throw(performance.now() / 1000, raycaster);
    if (graph.group.visible) {
      const { x, y } = cursorPixels();
      graph.pulse(performance.now() / 1000, camera, x, y);
    }
    if (field.group.visible) field.next(performance.now() / 1000, raycaster.ray);
  },
  onHold() {
    raycaster.setFromCamera(pointer.aim, camera);
    if (!pointsAtCrow(raycaster.ray)) return false;
    lens.open();
    return true;
  },
  onCircles(direction) {
    if (dizzy.start(performance.now() / 1000, direction)) mood.caw(1);
  },
});
const gaze = createGaze(crow, camera, pointer);
const mood = createMood();
const stance = createStance(crow);
crow.head.rotation.order = 'YZX';
crow.group.rotation.order = 'ZXY'; // lean after turning, so it leans the same way whatever it faces
const lens = createLens({
  renderer, scene, camera, splats, stand: stand.group, crow, field,
  hidden: [...graph.extras, gloom.group, dizzy.gears, ...paint.outlines],
});

// the keyboard's way to hold the crow
let keyHeld = false;
canvas.addEventListener('keydown', event => {
  const holds = event.key === 'Enter' || event.key === ' ';
  if (!holds && !lens.nudge(event.key)) return;
  event.preventDefault();
  if (!holds || event.repeat) return;
  keyHeld = true;
  lens.open();
});
canvas.addEventListener('keyup', event => { if (event.key === 'Enter' || event.key === ' ') keyHeld = false; });
canvas.addEventListener('blur', () => { keyHeld = false; });

/** The lens is there only while the crow is held. */
function updateLens() {
  if (pointer.holding) {
    const { x, y } = cursorPixels();
    lens.follow(x, y, pointer.touch);
  } else if (!keyHeld && !isStill) lens.close();
}

function resize() {
  renderer.setSize(viewWidth(), viewHeight(), false);
  camera.aspect = viewWidth() / viewHeight();
  lens.resize();
}
measureView(canvas);
const quality = createQuality(renderer, resize);
addEventListener('resize', () => { if (measureView(canvas)) resize(); });

let frames = 0;
let progress = 0;
let startedAt: number | null = null;

/** 0 to 1. On load the splats turn into the solid crow, unless that would be in the way. */
const skipIntro = prefersReducedMotion || isStill || scrollY > 200;
const introAt = (time: number) =>
  skipIntro ? 1 : clamp((time - (startedAt ??= time) - INTRO_DELAY) / INTRO_SECONDS);

/** Body, head, eyelids and feet. */
function poseCrow(time: number, pose: Pose, heading: number, assembled: number, snap: boolean) {
  const { group, head, eyelids } = crow;
  gloom.feel(time, pose.gloom * assembled, (1 - mood.asleep) * (1 - dizzy.level));
  const { level: low, sip } = gloom;
  const bodyYaw = gaze.bodyYaw * (1 - sip); // squarely in front of the mug

  // body: a dizzy one sways in circles over its feet
  const angle = dizzy.phase * .6;
  const sway = dizzy.level * assembled * .11;
  const swayX = Math.cos(angle) * sway;
  const swayZ = Math.sin(angle) * sway;
  const bob = prefersReducedMotion ? 0 : Math.sin(time * 1.3) * .012 * pose.open;
  const hover = pose.alien * (.6 + (prefersReducedMotion ? 0 : .07 * Math.sin(time * .9)));
  const height = hover + pose.open * .25 + bob + (mood.hop - mood.crouch - sway * .4) * assembled - low * (.13 + gloom.sigh * .05);
  group.rotation.set(swayZ * .9, heading + bodyYaw, -swayX * .9 - low * (.13 + gloom.sigh * .03));
  group.rotation.z = mix(group.rotation.z, SIP.lean, sip);
  group.position.set(swayX, mix(height, SIP.height, sip), swayZ);

  // head
  const look = mood.head(gaze.head);
  const spin = dizzy.head();
  const sad = gloom.head(look, time);
  look.roll = mix(look.roll, sad.roll, low);
  look.yaw = mix(look.yaw, sad.yaw, low);
  look.pitch = mix(look.pitch, sad.pitch, low);
  head.rotation.set(
    mix(look.roll, spin.roll, dizzy.level),
    mix(look.yaw, spin.yaw, dizzy.level),
    mix(look.pitch, spin.pitch, dizzy.level),
  );
  const slurp = prefersReducedMotion ? 0 : .025 * Math.sin(time * 9) * sip;
  head.rotation.set(mix(head.rotation.x, 0, sip), mix(head.rotation.y, 0, sip), mix(head.rotation.z, SIP.pitch + slurp, sip));
  const eyesClosed = Math.max(mood.eyesClosed, dizzy.level * .35, low * (.52 + gloom.sigh * .12));
  for (const lid of eyelids) lid.rotation.x = Math.PI * (1 - eyesClosed) * assembled;

  // feet: on the turntable, or on the waymarker once the landscape is there
  const cos = Math.cos(pointer.yaw), sin = Math.sin(pointer.yaw);
  // the alien crow floats, so its ground does too
  const ground: Ground = (x, z) => hover + mix(STAND_TOP, waymarkerTop(x * cos - z * sin, z * cos + x * sin), pose.splat);
  const lean = { x: Math.cos(angle - heading) * sway * .8, z: 0 };
  stance.update({ time, heading, bodyYaw, lean, hop: mood.hop, ground, weight: assembled, snap });

  plumage.gape(Math.max(mood.beak, dizzy.level * .5, low * clamp(gloom.sigh) * .35));
  plumage.fluff(mood.fluff);

  alien.update(time, pose.alien, { eyesClosed, excited: Math.max(mood.fluff, dizzy.level * .7) });
  otherworld.value = pose.alien;
  otherworldTime.value = prefersReducedMotion ? 0 : time;

  gloom.update(time, pose.gloom * assembled, heading);
  dizzy.placeGears(head.getWorldPosition(vec(0, 0)).add(vec(.2, .78)));
}

/** `snap` skips all easing, so one frame shows the final state. */
function frame(now: number, snap = false) {
  const time = now / 1000;
  const target = scrollProgress();
  progress = snap || prefersReducedMotion ? target : mix(progress, target, .09);
  const pose = poseAt(progress);

  // crow
  pointer.settle();
  const heading = pose.turn + pointer.yaw;
  gaze.update(time, heading, pose.open, snap);
  dizzy.update(time);
  const assembled = 1 - ease(clamp(pose.open * 4));
  if (!isStill) mood.update(time, assembled === 1 && dizzy.level === 0 && !pointer.dragging);
  poseCrow(time, pose, heading, assembled, snap);
  raycaster.setFromCamera(pointer.aim, camera);
  const hoverRay = pointer.hovers && !pointer.dragging ? raycaster.ray : null;
  plumage.update(time, pose, hoverRay);

  // mesh to splats, from left to right
  const wipe = Math.max(pose.splat, 1 - ease(introAt(time)));
  sweep.value = mix(-5.5, 5.5, wipe);
  const showSplats = wipe > .001;

  // surroundings
  paint.update(time, pose.paint);
  stand.update(pose, heading);
  field.update(time, pose.alien, pointer.yaw, hoverRay, snap);
  scene.updateMatrixWorld();
  uploadPieces(pose.paint);
  paintMaterials(pose.paint);
  poseCamera(camera, pose);
  graph.update(time, pose.graph, camera, hoverRay && cursorPixels());

  splats.uniforms.time.value = prefersReducedMotion ? 0 : time;
  splats.uniforms.land.value = pose.splat;
  splats.uniforms.landTurn.value = pointer.yaw;
  if (showSplats || lens.needsSplats()) splats.update(camera, pose.splat > .02, snap ? 1 : SORT_EVERY);
  crow.group.visible = wipe < .999;
  for (const mesh of crow.solids) mesh.visible = pose.graph < .98; // by then every part is inside its node
  splats.mesh.visible = showSplats;

  updateLens();
  lens.render();

  // every other frame is enough for the soft shadow, and nothing solid is left once it is all splats
  frames++;
  shadow.needsUpdate = snap || (crow.group.visible && frames % SHADOW_EVERY === 0) || frames < 3;
  scene.background = BACKGROUND;
  renderer.render(scene, camera);
}

if (isStill) {
  window.still = (mode, x, y, now = 0) => {
    if (mode) lens.open(mode);
    if (x !== undefined && y !== undefined) {
      pointer.aim.set(x, -y);
      pointer.hovers = true;
    }
    pointer.yaw = 0;
    const frames = now ? 14 : 1; // the hover lift needs a few frames to rise
    for (let i = 0; i < frames; i++) frame(now, true);
    return crow.parts.length;
  };
} else {
  renderer.setAnimationLoop(time => {
    quality.watch(time);
    frame(time);
  });
  setTimeout(() => void warmUp(renderer, scene, camera, [
    ...gloom.group.children, graph.group, crow.outline, ...alien.meshes, field.soil, field.wheat,
  ]), (INTRO_DELAY + INTRO_SECONDS) * 1000);
}

const status = byId('fail');
status.hidden = true;
status.textContent = '';
