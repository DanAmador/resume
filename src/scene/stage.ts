import {
  Color, DirectionalLight, DoubleSide, LinearSRGBColorSpace, Mesh, MeshBasicMaterial, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, WebGPURenderer,
} from 'three/webgpu';
import type { Pose } from '../chapters';
import { SHADOW_LAYER } from '../crow/assembly';
import { isSmallScreen, viewHeight, viewWidth } from '../dom';
import { mix } from '../math';
import { screenColor } from '../screenOutput';

export const BACKGROUND = screenColor('#cbccc7');

/** Phone layout, also for portrait tablets. Keep in step with the media query in style.css. */
const NARROW_WIDTH = 760;
export const isNarrow = () => innerWidth <= NARROW_WIDTH || innerHeight > innerWidth;

/** WebGPU where the browser has it, otherwise WebGL 2. */
export async function createRenderer(canvas: HTMLCanvasElement, forceWebGL: boolean): Promise<WebGPURenderer> {
  const renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.outputColorSpace = LinearSRGBColorSpace; // materials convert for themselves: see screenOutput.ts
  await renderer.init();
  return renderer;
}

/** A softbox studio, used only for reflections. */
function createReflections(renderer: WebGPURenderer) {
  const studio = new Scene();
  studio.background = new Color('#4a4c4c');
  const softbox = (
    [x, y, z]: [number, number, number], width: number, height: number, intensity: number, tint = '#fff',
  ) => {
    const color = new Color(tint).multiplyScalar(intensity);
    const panel = new Mesh(new PlaneGeometry(width, height), new MeshBasicMaterial({ color, side: DoubleSide }));
    panel.position.set(x, y, z);
    panel.lookAt(0, 0, 0);
    studio.add(panel);
  };
  softbox([0, 9, 1], 11, 4, 9);
  softbox([-9, 3, 5], 2.5, 9, 7, '#dfe9ff');
  softbox([9, 2, 4], 2, 8, 8, '#fff1df');
  softbox([0, 2, -9], 12, 2, 4, '#cfe0ff');
  softbox([3, -7, 4], 10, 6, .6);
  return new PMREMGenerator(renderer).fromScene(studio, .02).texture;
}

function createSun(): DirectionalLight {
  const sun = new DirectionalLight('#fff', 2.6);
  sun.position.set(3.5, 8, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(isSmallScreen ? 1024 : 2048);
  sun.shadow.autoUpdate = false; // frame() says when
  sun.shadow.camera.layers.enable(SHADOW_LAYER);
  sun.shadow.radius = 5;
  sun.shadow.bias = -.0006;
  sun.shadow.normalBias = .02;
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 });
  return sun;
}

export function createScene(renderer: WebGPURenderer) {
  const scene = new Scene();
  scene.environment = createReflections(renderer);
  const sun = createSun();
  scene.add(sun);
  return { scene, shadow: sun.shadow };
}

export const createCamera = () => new PerspectiveCamera(28, 1, .1, 80);

/** Backs off as the crow opens, and keeps it clear of the text. */
export function poseCamera(camera: PerspectiveCamera, { open, splat, alien, gloom }: Pose) {
  const width = viewWidth();
  const narrow = isNarrow();
  const near = narrow ? 19 * Math.max(1, .5 / camera.aspect) : 12.2 * Math.max(1, 1.35 / camera.aspect);
  const far = narrow ? 27 * Math.max(1, .58 / camera.aspect) : 17 * Math.max(1, 1.5 / camera.aspect);
  const distance = mix(near, far, Math.max(open, splat * (narrow ? .7 : .9), alien * (narrow ? 1.2 : 1.05)));
  camera.position.set(0, 1 + open * .6 + splat * 2.6 + alien * 8, distance * (1 + alien * .03 + gloom * .13));
  camera.lookAt(0, .42 - splat * .95 - alien * .85 + gloom * .2, 0);
  const offsetX = narrow ? 0 : -width * .2;
  const offsetY = narrow ? viewHeight() * .17 : 0;
  camera.setViewOffset(width, viewHeight(), offsetX, offsetY, width, viewHeight());
  camera.updateMatrixWorld();
}
