import { type Object3D, type Ray, Raycaster } from 'three/webgpu';
import { type Pose, poseAt, scrollProgress } from './chapters';
import { countChapters, countPage } from './count';
import { createCrow } from './crow';
import { INSIDES_LAYER } from './crow/assembly';
import { createAlien } from './crow/alien';
import { inked } from './crow/ink';
import { crowMaterial, type Look, setOtherworld, sweep } from './crow/materials';
import { uploadPieces } from './crow/partTable';
import { byId, isSmallScreen, measureView, prefersReducedMotion, viewHeight, viewWidth } from './dom';
import { clamp, createRandom, ease, mix, vec } from './math';
import { createDizzy } from './scene/dizzy';
import { createField } from './scene/field';
import { createGaze } from './scene/gaze';
import { createGloom, SIP } from './scene/gloom';
import { createGraph } from './scene/graph';
import { createHop } from './scene/hop';
import { createLens } from './scene/lens';
import { createMood } from './scene/mood';
import { setTime, share, ticksPassed } from './scene/pace';
import { createPaint } from './scene/paint';
import { createPlumage } from './scene/plumage';
import { createPointer } from './scene/pointer';
import { createQuality } from './scene/quality';
import { BACKGROUND, createCamera, createRenderer, createScene, isNarrow, poseCamera } from './scene/stage';
import { createStance, type Ground } from './scene/stance';
import { createStand, STAND_TOP } from './scene/stand';
import { createStowaway } from './scene/stowaway';
import { runInOneGo } from './slices';
import { rehearse, warmUp } from './scene/warmUp';
import { createSplats } from './splats';
import { waymarkerTop } from './splats/landscape';

declare global {
  interface Window {
    /** Only with ?still: draws one frame and returns the part count. For screenshots. */
    still?: (lens?: boolean, x?: number, y?: number, now?: number) => number;
  }
}

const query = new URLSearchParams(location.search);
const isStill = query.has('still');
/** Frames between two shadow renders. */
const SHADOW_EVERY = isSmallScreen ? 2 : 1;

const MOUSE_SECONDS = .8;
const SECRET_SECONDS = 12;

countPage();
countChapters();

const canvas = byId<HTMLCanvasElement>('gl');
const renderer = await createRenderer(canvas, query.has('webgl')); // ?webgl tests the fallback
const { scene, shadow } = createScene(renderer);
const camera = createCamera();
camera.layers.enable(INSIDES_LAYER);

const random = createRandom(7);
const crow = createCrow(random);
const stand = createStand();
const dizzy = createDizzy();
scene.matrixWorldAutoUpdate = false; // frame() does it once, and the lens needs no second time
scene.add(crow.group, stand.group, dizzy.gears);

const raycaster = new Raycaster();
raycaster.layers.enableAll();
const plumage = createPlumage(crow);

// What later chapters need. Built in the background once the crow is on screen, so it doesn't wait for them.
let gloom: ReturnType<typeof createGloom> | undefined;
let graph: Awaited<ReturnType<typeof createGraph>> | undefined;
let paint: Awaited<ReturnType<typeof createPaint>> | undefined;
let alien: ReturnType<typeof createAlien> | undefined;
let field: Awaited<ReturnType<typeof createField>> | undefined;
let splats: Awaited<ReturnType<typeof createSplats>> | undefined;
let lens: ReturnType<typeof createLens> | undefined;
let stowaway: ReturnType<typeof createStowaway> | undefined;

/** Close enough to a part to mean the crow, also when it is in pieces. */
function pointsAtCrow(ray: Ray): boolean {
  const position = vec(0, 0);
  return crow.parts.some(({ mesh }) => ray.distanceSqToPoint(mesh.getWorldPosition(position)) < .05);
}

/** What the crow stands on can be looked into as well. */
function pointsAtPlatform(): boolean {
  const platforms = [];
  if (stand.group.visible) platforms.push(stand.group);
  if (field?.group.visible) platforms.push(field.soil);
  if (stowaway?.waymarker.visible) platforms.push(stowaway.stone);
  return raycaster.intersectObjects(platforms).length > 0;
}

const cursorPixels = () => ({ x: (pointer.aim.x + 1) / 2 * viewWidth(), y: (1 - pointer.aim.y) / 2 * viewHeight() });

const pointer = createPointer(canvas, {
  onTap() {
    raycaster.setFromCamera(pointer.aim, camera);
    plumage.ruffle(raycaster.ray);
    mood.click();
    if (pointsAtCrow(raycaster.ray)) hop.go();
    gloom?.cheer(performance.now() / 1000);
    if (inked.value > .5) paint?.throw(performance.now() / 1000, raycaster);
    if (graph?.group.visible) {
      const { x, y } = cursorPixels();
      graph.pulse(performance.now() / 1000, camera, x, y);
    }
    if (field?.group.visible) field.next(performance.now() / 1000, raycaster.ray);
  },
  onHold() {
    raycaster.setFromCamera(pointer.aim, camera);
    if (!lens || !(pointsAtCrow(raycaster.ray) || pointsAtPlatform())) return false;
    lens.open();
    return true;
  },
  onCircles(direction) {
    if (dizzy.start(performance.now() / 1000, direction)) mood.caw(1);
  },
});
const gaze = createGaze(crow, camera, pointer);
const mood = createMood();
const hop = createHop();
const stance = createStance(crow);
crow.head.rotation.order = 'YZX';
crow.group.rotation.order = 'ZXY'; // lean after turning, so it leans the same way whatever it faces

// the keyboard's way to hold the crow
let keyHeld = false;
canvas.addEventListener('keydown', event => {
  const holds = event.key === 'Enter' || event.key === ' ';
  if (!holds && !lens?.nudge(event.key)) return;
  event.preventDefault();
  if (!holds || event.repeat) return;
  keyHeld = true;
  lens?.open();
});
canvas.addEventListener('keyup', event => { if (event.key === 'Enter' || event.key === ' ') keyHeld = false; });
canvas.addEventListener('blur', () => { keyHeld = false; });

/** The lens is there only while the crow is held. */
function updateLens() {
  if (pointer.holding) {
    const { x, y } = cursorPixels();
    lens?.follow(x, y, pointer.touch);
  } else if (!keyHeld && !isStill) lens?.close();
}

/** Easter egg: whoever watches a mouse through the lens for a moment gets a link to crow.html. */
const secret = byId('secret');
let watched = 0, hideSecretAt = 0;
function rewardMouseHunters(time: number, dt: number) {
  const mouse = lens && stowaway?.find();
  if (mouse && lens!.shows(mouse)) {
    watched += dt;
    if (watched > MOUSE_SECONDS) {
      secret.hidden = false;
      hideSecretAt = time + SECRET_SECONDS;
    }
  } else if (watched) watched = Math.max(0, watched - dt);
  if (!secret.hidden && time > hideSecretAt && document.activeElement !== secret) secret.hidden = true;
}

function resize() {
  renderer.setSize(viewWidth(), viewHeight(), false);
  camera.aspect = viewWidth() / viewHeight();
  lens?.resize();
}
measureView(canvas);
const quality = createQuality(renderer, resize);
addEventListener('resize', () => { if (measureView(canvas)) resize(); });

let frames = 0;
let progress = 0;

/** Body, head, eyelids and feet. */
function poseCrow(time: number, pose: Pose, heading: number, assembled: number, snap: boolean) {
  const { group, head, eyelids } = crow;
  gloom?.feel(time, pose.gloom * assembled, (1 - mood.asleep) * (1 - dizzy.level));
  const { level: low, sip, sigh } = gloom ?? { level: 0, sip: 0, sigh: 0 };
  const looking = gaze.bodyYaw * (1 - sip); // squarely in front of the mug

  // body: a dizzy one sways in circles over its feet
  const angle = dizzy.phase * .6;
  const sway = dizzy.level * assembled * .11;
  const swayX = Math.cos(angle) * sway;
  const swayZ = Math.sin(angle) * sway;
  const bob = prefersReducedMotion ? 0 : Math.sin(time * 1.3) * .012 * pose.open;
  const hover = pose.alien * (.6 + (prefersReducedMotion ? 0 : .07 * Math.sin(time * .9)));
  const height = hover + pose.open * .25 + bob + (mood.hop + hop.height - mood.crouch - sway * .4) * assembled - low * (.13 + sigh * .05);
  const tip = (hop.pitch - mood.bow * .2 - mood.heave * .07) * assembled;
  group.rotation.set(swayZ * .9, heading + looking + hop.body.yaw, -swayX * .9 - low * (.13 + sigh * .03) + tip);
  group.rotation.z = mix(group.rotation.z, SIP.lean, sip);
  // where it has hopped to turns with the platform
  const { x, z } = hop.body;
  const hopX = x * Math.cos(heading) + z * Math.sin(heading);
  const hopZ = z * Math.cos(heading) - x * Math.sin(heading);
  group.position.set(swayX + hopX, mix(height, SIP.height, sip), swayZ + hopZ);

  // head
  const look = mood.head(gaze.head);
  look.pitch -= tip * .85; // the head stays level while the body tips
  const spin = dizzy.head();
  const sad = gloom?.head(look, time) ?? look;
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
  const eyesClosed = Math.max(mood.eyesClosed, dizzy.level * .35, low * (.52 + sigh * .12));
  for (const lid of eyelids) lid.rotation.x = Math.PI * (1 - eyesClosed) * assembled;

  // feet: on the turntable, or on the waymarker once the landscape is there
  const cos = Math.cos(pointer.yaw), sin = Math.sin(pointer.yaw);
  // the alien crow floats, so its ground does too
  const ground: Ground = (x, z) => hover + mix(STAND_TOP, waymarkerTop(x * cos - z * sin, z * cos + x * sin), pose.splat);
  const lean = { x: hop.feet.x + Math.cos(angle - heading) * sway * .8, z: hop.feet.z };
  stance.update({
    time, heading, bodyYaw: looking + hop.feet.yaw, lean, hop: mood.hop + hop.feetHeight, air: hop.air, ground, weight: assembled, snap,
  });

  plumage.gape(Math.max(mood.beak, dizzy.level * .5, low * clamp(sigh) * .35));
  plumage.fluff(mood.fluff);
  plumage.balance((hop.wings + mood.bow * .16 + mood.heave * .22) * assembled, (hop.tail - mood.heave * .2) * assembled);

  alien?.update(time, pose.alien, { eyesClosed, excited: Math.max(mood.fluff, dizzy.level * .7) });

  gloom?.update(time, pose.gloom * assembled, heading, snap);
  dizzy.placeGears(head.getWorldPosition(vec(0, 0)).add(vec(.2, .78)));
}

/** `snap` skips all easing, so one frame shows the final state. Without `draws` it only moves things. */
function frame(now: number, snap = false, draws = true) {
  const time = now / 1000;
  setTime(time);
  const target = scrollProgress();
  progress = snap || prefersReducedMotion ? target : mix(progress, target, share(.09));
  const pose = poseAt(progress);
  // a chapter that isn't built yet shows the plain crow
  if (!gloom) pose.gloom = 0;
  if (!graph) pose.graph = pose.open = 0;
  if (!paint) pose.paint = 0;
  if (!splats) pose.splat = 0;
  if (!alien || !field) pose.alien = 0;

  // crow
  pointer.settle();
  const heading = pose.turn + pointer.yaw;
  gaze.update(time, heading, hop.body.yaw, pose.open, snap);
  dizzy.update(time);
  const assembled = 1 - ease(clamp(pose.open * 4));
  if (!isStill) mood.update(time, assembled === 1 && dizzy.level === 0 && !pointer.dragging);
  if (!isStill) {
    // no hopping while it floats or mopes next to its mug, and the waymarker is small
    // a narrow screen has no room beside the platform either
    const room = assembled * (1 - pose.gloom) * (1 - pose.alien) * mix(1, .35, pose.splat);
    if (mood.bow) hop.wait(time); // it caws standing
    hop.update(time, gaze.bodyYaw, isNarrow() ? room * .4 : room, room > .25 && mood.asleep === 0 && dizzy.level === 0);
  }
  poseCrow(time, pose, heading, assembled, snap);
  raycaster.setFromCamera(pointer.aim, camera);
  const hoverRay = pointer.hovers && !pointer.dragging ? raycaster.ray : null;
  plumage.update(time, pose, hoverRay, graph?.layout);

  // mesh to splats, from left to right
  const wipe = pose.splat;
  sweep.value = mix(-5.5, 5.5, wipe);
  const showSplats = wipe > .001;

  // surroundings
  paint?.update(time, pose.paint);
  stand.setInk(pose.paint > .001);
  stand.update(pose, heading);
  field?.update(time, pose.alien, pointer.yaw, hoverRay, snap);
  stowaway?.update(time, progress, pointer.yaw);
  scene.updateMatrixWorld();
  uploadPieces(pose.paint);
  setOtherworld(pose.alien, prefersReducedMotion ? 0 : time, crow.group);
  poseCamera(camera, pose);
  graph?.update(time, pose.graph, camera, hoverRay && cursorPixels());

  if (splats) {
    splats.uniforms.time.value = prefersReducedMotion ? 0 : time;
    splats.uniforms.land.value = pose.splat;
    splats.uniforms.landTurn.value = pointer.yaw;
    if (showSplats) splats.update(camera, pose.splat > .02, pose.paint < .001 && pose.alien < .001, snap);
    splats.mesh.visible = showSplats;
  }
  crow.group.visible = wipe < .999;
  const material = crowMaterial(pose.paint > .001 ? 'ink' : pose.alien > .001 || showSplats ? 'alien' : 'plain');
  for (const mesh of crow.solids) {
    mesh.material = material;
    mesh.visible = pose.graph < .98; // by then every part is inside its node
  }

  if (!draws) return;
  updateLens();
  lens?.render();
  rewardMouseHunters(time, ticksPassed() / 60);

  // every other frame is enough for the soft shadow, and nothing solid is left once it is all splats
  frames++;
  // in ink there is no light, so no shadow either
  const castsShadow = crow.group.visible && pose.paint <= .001;
  shadow.needsUpdate = castsShadow && (snap || frames % SHADOW_EVERY === 0) || frames < 3;
  scene.background = BACKGROUND;
  rehearse(renderer, scene, camera);
  renderer.render(scene, camera);
}

/** Everything after the first chapter, one thing at a time and the one in view first. */
async function buildChapters() {
  let building = 0;
  const distance = (chapter: number) => Math.abs(chapter - scrollProgress());
  const pause = () => isStill || distance(building) < 1 ? undefined : new Promise(resolve => setTimeout(resolve, 60));
  const ready = (...objects: Object3D[]) =>
    isStill ? undefined : warmUp(renderer, scene, camera, objects, () => distance(building) < 1);
  const probe = (look: Look) => { // a mesh nobody sees, to build the crow's other materials
    const mesh = crow.solids[0].clone();
    mesh.material = crowMaterial(look);
    return mesh;
  };
  // two chapters need it, whichever comes first
  let sharedAlien: ReturnType<typeof createAlien> | undefined;
  const getAlien = () => {
    if (!sharedAlien) {
      sharedAlien = createAlien(crow);
      sharedAlien.update(0, 0, { eyesClosed: 0, excited: 0 });
    }
    return sharedAlien;
  };

  /** By the chapter's column in TRACKS. They must not need each other. */
  const builders = new Map([
    [1, async () => {
      const newGloom = createGloom(crow);
      scene.add(newGloom.group);
      newGloom.update(0, 0, 0, true);
      await ready(...newGloom.group.children, newGloom.tie);
      gloom = newGloom;
    }],
    [2, async () => {
      const newGraph = await createGraph(crow);
      newGraph.group.visible = false;
      await ready(newGraph.group);
      graph = newGraph;
    }],
    [3, async () => {
      const newPaint = await createPaint(crow, stand.group);
      await ready(probe('ink'), ...newPaint.outlines, ...stand.inkProbes());
      paint = newPaint;
    }],
    [4, async () => {
      const { solids } = getAlien();
      await pause();
      const newSplats = await createSplats(crow.parts, [
        { sources: solids, count: isSmallScreen ? 2500 : 5000 },
      ], random, isSmallScreen ? { crow: 20000, landscape: 18000 } : { crow: 36000, landscape: 34000 });
      scene.add(newSplats.mesh);
      await ready(probe('alien'), newSplats.mesh);
      splats = newSplats;
    }],
    [5, async () => {
      const newAlien = getAlien();
      await pause();
      const newField = await createField(isSmallScreen ? 24000 : 80000);
      newField.group.visible = false;
      scene.add(newField.group);
      await ready(probe('alien'), ...newAlien.meshes, newField.soil, newField.wheat);
      alien = newAlien;
      field = newField;
    }],
  ]);
  while (builders.size) {
    // looked up again each time, because people keep scrolling
    building = [...builders.keys()].reduce((nearest, chapter) => distance(chapter) < distance(nearest) ? chapter : nearest);
    await pause();
    await builders.get(building)!();
    builders.delete(building);
  }

  // the lens looks into all of them
  if (!gloom || !graph || !paint || !splats || !field) return;
  building = 0;
  stowaway = createStowaway(stand.group, field.soil);
  scene.add(stowaway.waymarker);
  lens = createLens({
    renderer, scene, camera, stand: stand.group, crow, field,
    hidden: [splats.mesh, ...graph.extras, gloom.group, dizzy.gears, ...paint.outlines],
  });
  lens.resize();
  await pause();
  lens.prepare(stand.group, field.group, stowaway.waymarker);
  await ready(lens.glass);
}

const poster = byId('poster');

if (isStill) {
  runInOneGo();
  await buildChapters();
  poster.hidden = true;
  window.still = (opensLens, x, y, now = 0) => {
    if (opensLens) lens?.open();
    if (x !== undefined && y !== undefined) {
      pointer.aim.set(x, -y);
      pointer.hovers = true;
    }
    pointer.yaw = 0;
    const frames = now ? 14 : 1; // the hover lift needs a few frames to rise
    for (let i = 0; i < frames; i++) frame(now, true);
    return crow.parts.length;
  };
} else if (import.meta.env.DEV && query.has('poster')) {
  poster.hidden = true;
  const { savePoster } = await import('./poster');
  renderer.setPixelRatio(2);
  resize();
  frame(0, true);
  await savePoster(canvas, () => frame(0, true));
} else {
  frame(performance.now(), true, false); // everything in place, nothing drawn yet
  await renderer.compileAsync(scene, camera); // leaves the page free to scroll meanwhile
  const showStats = query.has('stats') ? (await import('./scene/stats')).createStats(renderer) : null;
  renderer.setAnimationLoop(time => {
    quality.watch(time);
    const started = performance.now();
    frame(time);
    showStats?.(performance.now() - started);
    if (frames === 3) poster.classList.add('done');
  });
  // let the crow settle, unless the page opened further down and has more to show
  if (scrollProgress() < .3) await new Promise(resolve => setTimeout(resolve, 600));
  await buildChapters();
}
