import {
  ACESFilmicToneMapping, BoxGeometry, Color, DirectionalLight, DoubleSide, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, PCFSoftShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, WebGLRenderer,
} from 'three';
import type { Pose } from '../chapters';
import { viewWidth } from '../dom';
import { mix } from '../math';

export const BACKGROUND = new Color('#cbccc7');

/** Phone layout. Keep in step with the media query in style.css. */
const NARROW_WIDTH = 760;
export const isNarrow = () => innerWidth <= NARROW_WIDTH;

const LEDGE_Y = -1.39;

export function createRenderer(canvas: HTMLCanvasElement): WebGLRenderer {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(BACKGROUND, 1);
  return renderer;
}

/** A softbox studio, used only for reflections. */
function createReflections(renderer: WebGLRenderer) {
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
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 5;
  sun.shadow.bias = -.0006;
  sun.shadow.normalBias = .02;
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 });
  return sun;
}

export function createScene(renderer: WebGLRenderer): Scene {
  const scene = new Scene();
  scene.environment = createReflections(renderer);
  scene.add(createSun());
  return scene;
}

/** What the crow stands on until the exploded view and the landscape. */
export function createLedge() {
  const ledge = new Mesh(
    new BoxGeometry(3.1, .3, 1.9),
    new MeshStandardMaterial({ color: '#b9bab4', roughness: .85 }),
  );
  ledge.position.set(.1, LEDGE_Y, 0);
  ledge.receiveShadow = true;
  return ledge;
}

export function poseLedge(ledge: Mesh, { open, splat }: Pose, turn: number) {
  ledge.position.y = LEDGE_Y - open * 9 - splat * 7;
  ledge.visible = open < .6 && splat < .7;
  ledge.rotation.y = turn;
}

export const createCamera = () => new PerspectiveCamera(28, 1, .1, 80);

/** Backs off as the crow opens, and keeps it clear of the text. */
export function poseCamera(camera: PerspectiveCamera, { open, splat }: Pose) {
  const width = viewWidth();
  const narrow = isNarrow();
  const near = narrow ? 19 * Math.max(1, .5 / camera.aspect) : 12.2 * Math.max(1, 1.35 / camera.aspect);
  const far = narrow ? 27 : 17;
  const distance = mix(near, far, Math.max(open, splat * (narrow ? .7 : .9)));
  camera.position.set(0, 1 + open * .6 + splat * 2.6, distance);
  camera.lookAt(0, .42 - splat * .95, 0);
  const offsetX = narrow ? 0 : -width * .2;
  const offsetY = narrow ? innerHeight * .17 : 0;
  camera.setViewOffset(width, innerHeight, offsetX, offsetY, width, innerHeight);
  camera.updateMatrixWorld();
}
