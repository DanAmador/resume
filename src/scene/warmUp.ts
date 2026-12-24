import type { Camera, Object3D, Scene, WebGPURenderer } from 'three/webgpu';

const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

/** Builds the shaders of later chapters one by one in the background, so that scrolling to them doesn't stutter. */
export async function warmUp(renderer: WebGPURenderer, scene: Scene, camera: Camera, objects: Object3D[]) {
  for (const object of objects) {
    await pause(120);
    const hidden: Object3D[] = [];
    object.traverse(o => {
      if (o.visible) return;
      hidden.push(o);
      o.visible = true;
    });
    const compiled = renderer.compileAsync(object, camera, scene);
    for (const o of hidden) o.visible = false; // it has made its list by now
    await compiled;
  }
}
