import { Raycaster } from 'three/webgpu';
import { type Pose, poseAt, scrollProgress } from './chapters';
import { createCrow } from './crow';
import { INSIDES_LAYER } from './crow/assembly';
import { sweep } from './crow/materials';
import { byId, prefersReducedMotion, viewWidth } from './dom';
import { clamp, createRandom, ease, mix } from './math';
import { createDizzy } from './scene/dizzy';
import { createEdges } from './scene/edges';
import { createGaze } from './scene/gaze';
import { createLens, type LensMode } from './scene/lens';
import { createMood } from './scene/mood';
import { createPlumage } from './scene/plumage';
import { createPointer } from './scene/pointer';
import { BACKGROUND, createCamera, createRenderer, createScene, poseCamera } from './scene/stage';
import { createStance, type Ground } from './scene/stance';
import { createStand, STAND_TOP } from './scene/stand';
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

const canvas = byId<HTMLCanvasElement>('gl');
const renderer = await createRenderer(canvas, query.has('webgl')); // ?webgl tests the fallback
const scene = createScene(renderer);
const camera = createCamera();
camera.layers.enable(INSIDES_LAYER);

const random = createRandom(7);
const crow = createCrow(random);
const stand = createStand();
const edges = createEdges(crow.parts);
const dizzy = createDizzy(crow.head);
const isSmallScreen = Math.min(innerWidth, innerHeight) < 600;
const splats = createSplats(crow, random, isSmallScreen
  ? { crow: 26000, landscape: 22000 }
  : { crow: 52000, landscape: 45000 });
scene.add(crow.group, splats.mesh, stand.group, edges.lines, dizzy.gears);

const raycaster = new Raycaster();
const plumage = createPlumage(crow.parts);
const pointer = createPointer(canvas, {
  onTap() {
    raycaster.setFromCamera(pointer.aim, camera);
    plumage.ruffle(raycaster.ray);
    mood.click();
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
  renderer, scene, camera, splats, stand: stand.group, crow: crow.group, hidden: [edges.lines, dizzy.gears],
});

function resize() {
  renderer.setSize(viewWidth(), innerHeight, false);
  camera.aspect = viewWidth() / innerHeight;
  lens.resize();
}
addEventListener('resize', resize);
resize();

let progress = 0;
let startedAt: number | null = null;

/** 0 to 1. On load the splats turn into the solid crow, unless that would be in the way. */
const skipIntro = prefersReducedMotion || isStill || scrollY > 200;
const introAt = (time: number) =>
  skipIntro ? 1 : clamp((time - (startedAt ??= time) - INTRO_DELAY) / INTRO_SECONDS);

/** Body, head, eyelids and feet. */
function poseCrow(time: number, pose: Pose, heading: number, assembled: number, snap: boolean) {
  const { group, head, eyelids } = crow;

  // body: a dizzy one sways in circles over its feet
  const angle = dizzy.phase * .6;
  const sway = dizzy.level * assembled * .11;
  const swayX = Math.cos(angle) * sway;
  const swayZ = Math.sin(angle) * sway;
  const bob = prefersReducedMotion ? 0 : Math.sin(time * 1.3) * .012 * pose.open;
  const height = pose.open * .25 + bob + (mood.hop - mood.crouch - sway * .4) * assembled;
  group.rotation.set(swayZ * .9, heading + gaze.bodyYaw, -swayX * .9);
  group.position.set(swayX, height, swayZ);

  // head
  const look = mood.head(gaze.head);
  const spin = dizzy.head();
  head.rotation.set(
    mix(look.roll, spin.roll, dizzy.level),
    mix(look.yaw, spin.yaw, dizzy.level),
    mix(look.pitch, spin.pitch, dizzy.level),
  );
  const eyesClosed = Math.max(mood.eyesClosed, dizzy.level * .35);
  for (const lid of eyelids) lid.rotation.x = Math.PI * (1 - eyesClosed) * assembled;

  // feet: on the turntable, or on the waymarker once the landscape is there
  const cos = Math.cos(pointer.yaw), sin = Math.sin(pointer.yaw);
  const ground: Ground = (x, z) => mix(STAND_TOP, waymarkerTop(x * cos - z * sin, z * cos + x * sin), pose.splat);
  const lean = { x: Math.cos(angle - heading) * sway * .8, z: 0 };
  stance.update({ time, heading, bodyYaw: gaze.bodyYaw, lean, hop: mood.hop, ground, weight: assembled, snap });

  group.updateMatrixWorld();
  dizzy.placeGears();
  plumage.gape(Math.max(mood.beak, dizzy.level * .5));
  plumage.fluff(mood.fluff);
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
  plumage.update(time, pose, pointer.hovers && !pointer.dragging ? raycaster.ray : null);

  // mesh to splats, from left to right
  const wipe = Math.max(pose.splat, 1 - ease(introAt(time)));
  sweep.value = mix(-5.5, 5.5, wipe);
  const showSplats = wipe > .001;

  // surroundings
  stand.update(pose, heading);
  scene.updateMatrixWorld();
  edges.update(pose.graph);
  poseCamera(camera, pose);

  splats.uniforms.time.value = prefersReducedMotion ? 0 : time;
  splats.uniforms.land.value = pose.splat;
  splats.uniforms.landTurn.value = pointer.yaw;
  if (showSplats || lens.needsSplats()) splats.update(camera, pose.paint, pose.splat > .02);
  crow.group.visible = wipe < .999;
  splats.mesh.visible = showSplats;

  lens.render();
  scene.background = BACKGROUND;
  renderer.render(scene, camera);
}

if (isStill) {
  window.still = (mode, x, y, now = 0) => {
    if (mode) lens.setMode(mode);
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
  renderer.setAnimationLoop(time => frame(time));
}

const status = byId('fail');
status.hidden = true;
status.textContent = '';
