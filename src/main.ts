import { Raycaster } from 'three';
import { poseAt, scrollProgress } from './chapters';
import { createCrow } from './crow';
import { INSIDES_LAYER } from './crow/assembly';
import { sweep } from './crow/materials';
import { byId, prefersReducedMotion, viewWidth } from './dom';
import { clamp, createRandom, ease, mix } from './math';
import { createEdges } from './scene/edges';
import { createGaze } from './scene/gaze';
import { createLens, type LensMode } from './scene/lens';
import { createPlumage } from './scene/plumage';
import { createPointer } from './scene/pointer';
import { BACKGROUND, createCamera, createRenderer, createScene, poseCamera } from './scene/stage';
import { createStand } from './scene/stand';
import { createSplats } from './splats';

declare global {
  interface Window {
    /** Only with ?still: draws one frame and returns the part count. For screenshots. */
    still?: (mode?: LensMode, x?: number, y?: number, now?: number) => number;
  }
}

const isStill = location.search === '?still';
const INTRO_DELAY = .5;
const INTRO_SECONDS = 2.2;

const canvas = byId<HTMLCanvasElement>('gl');
const renderer = createRenderer(canvas);
const scene = createScene(renderer);
const camera = createCamera();
camera.layers.enable(INSIDES_LAYER);

const random = createRandom(7);
const crow = createCrow(random);
const stand = createStand();
const edges = createEdges(crow.parts);
const isSmallScreen = Math.min(innerWidth, innerHeight) < 600;
const splats = createSplats(crow, random, isSmallScreen
  ? { crow: 26000, landscape: 22000 }
  : { crow: 52000, landscape: 45000 });
scene.add(crow.group, splats.mesh, stand.group, edges.lines);

const raycaster = new Raycaster();
const plumage = createPlumage(crow.parts);
const pointer = createPointer(canvas, () => {
  raycaster.setFromCamera(pointer.aim, camera);
  plumage.ruffle(raycaster.ray);
});
const gaze = createGaze(crow, camera, pointer);
const lens = createLens({
  renderer, scene, camera, splats, stand: stand.group, crow: crow.group, edges: edges.lines,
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
  crow.group.rotation.y = heading + gaze.bodyYaw;
  const bob = prefersReducedMotion ? 0 : Math.sin(time * 1.3) * .012 * pose.open;
  crow.group.position.y = pose.open * .25 + bob;
  crow.group.updateMatrixWorld();
  raycaster.setFromCamera(pointer.aim, camera);
  plumage.update(time, pose, pointer.hovers && !pointer.dragging ? raycaster.ray : null);

  // mesh to splats, from left to right
  const wipe = Math.max(pose.splat, 1 - ease(introAt(time)));
  sweep.value = mix(-5.5, 5.5, wipe);
  const showSplats = wipe > .001;

  // surroundings
  stand.update(pose, crow.group.rotation.y);
  scene.updateMatrixWorld();
  edges.update(pose.graph);
  poseCamera(camera, pose);

  splats.uniforms.time.value = prefersReducedMotion ? 0 : time;
  splats.uniforms.land.value = pose.splat;
  splats.uniforms.landTurn.value = pointer.yaw;
  if (showSplats || lens.needsSplats()) splats.update(camera, pose.paint, pose.splat > .02);
  crow.group.visible = wipe < .999;
  splats.mesh.visible = showSplats;

  scene.background = BACKGROUND;
  renderer.render(scene, camera);
  lens.render();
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
