import type { Camera, Object3D, Scene, WebGPURenderer } from 'three/webgpu';

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

let waiting: { object: Object3D; done: () => void } | null = null;

/** Shows everything in `object` and above it. Returns a function that puts it all back. */
export function reveal(object: Object3D) {
  const before: [Object3D, boolean, boolean][] = [];
  const show = (o: Object3D) => {
    before.push([o, o.visible, o.frustumCulled]);
    o.visible = true;
    o.frustumCulled = false;
  };
  object.traverse(show);
  object.traverseAncestors(show);
  return () => {
    for (const [o, visible, culled] of before) {
      o.visible = visible;
      o.frustumCulled = culled;
    }
  };
}

/**
 * Builds the shaders of later chapters one by one in the background, so that scrolling to them doesn't stutter.
 * Compiling isn't enough: WebGL drivers finish the job at the first draw, so each is also drawn once, by rehearse().
 * `inView` tells whether somebody is waiting for them, so it's no time to be gentle.
 */
export async function warmUp(renderer: WebGPURenderer, scene: Scene, camera: Camera, objects: Object3D[], inView: () => boolean) {
  for (const object of objects) {
    await pause(inView() ? 0 : 120);
    const restore = reveal(object);
    const compiled = renderer.compileAsync(object, camera, scene);
    restore(); // it has made its list by now
    await compiled;
    await new Promise<void>(done => { waiting = { object, done }; });
  }
}

/** Draws what is waiting for its first draw. Call it right before the real frame, which paints over it. */
export function rehearse(renderer: WebGPURenderer, scene: Scene, camera: Camera) {
  if (!waiting) return;
  const { object, done } = waiting;
  waiting = null;
  const isLoose = !object.parent;
  if (isLoose) scene.add(object);
  const restore = reveal(object);
  renderer.render(scene, camera);
  restore();
  if (isLoose) scene.remove(object);
  done();
}
