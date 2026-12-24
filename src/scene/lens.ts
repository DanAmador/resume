import { Fn, positionGeometry, screenCoordinate, screenUV, texture, uniform, vec4 } from 'three/tsl';
import {
  AdditiveBlending, Color, DoubleSide, HalfFloatType, type Material, Mesh, MeshBasicNodeMaterial,
  NodeMaterial, type Object3D, type PerspectiveCamera, PlaneGeometry, RenderTarget, type Scene, Vector2, Vector3,
  type WebGPURenderer,
} from 'three/webgpu';
import { type Crow, INSIDES_LAYER } from '../crow/assembly';
import { forPieces, isHolder } from '../crow/batch';
import { byId, viewHeight, viewWidth } from '../dom';
import { clamp } from '../math';
import { toSRGB } from '../screenOutput';
import type { Field } from './field';
import { isNarrow } from './stage';
import { STOWAWAY_LAYER, xrayGlow } from './stowaway';
import { reveal } from './warmUp';

/** The same look for ordinary meshes and for the crow's merged pieces. */
interface Pair {
  plain: Material;
  pieces: Material;
}

const crowGlow = (color: string, opacity: number) => new MeshBasicNodeMaterial({
  color, opacity, transparent: true, blending: AdditiveBlending, depthWrite: false, depthTest: false, side: DoubleSide,
});
const PLATE = new Color('#0b1720');
const SHELL: Pair = { plain: xrayGlow('#7fc4ff', .022, .085), pieces: forPieces(crowGlow('#7fc4ff', .045)) };
const INSIDES: Pair = { plain: crowGlow('#ffd9a0', .13), pieces: forPieces(crowGlow('#ffd9a0', .13)) };

/** How far above a finger the lens sits, in pixels. */
const TOUCH_LIFT = 90;

const ARROW_STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-24, 0],
  ArrowRight: [24, 0],
  ArrowUp: [0, -24],
  ArrowDown: [0, 24],
};

/** A full-screen quad, last in the main render, that shows the lens's own render through a circle. */
function createPorthole(target: RenderTarget) {
  const center = uniform(new Vector2());
  const radius = uniform(1);
  const material = new NodeMaterial();
  material.vertexNode = vec4(positionGeometry.xy, 0, 1);
  material.fragmentNode = Fn(() => {
    screenCoordinate.xy.distance(center).greaterThan(radius).discard();
    return vec4(toSRGB(texture(target.texture, screenUV).rgb), 1);
  })();
  material.transparent = true;
  material.depthTest = false;
  material.depthWrite = false;
  const mesh = new Mesh(new PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 10;
  return { mesh, center, radius };
}

interface LensOptions {
  renderer: WebGPURenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  crow: Crow;
  stand: Object3D;
  field: Field;
  /** Things the lens leaves out. */
  hidden: Object3D[];
}

/** A round lens that x-rays the scene by drawing it a second time. Closed until open() is called. */
export function createLens({ renderer, scene, camera, crow, stand, field, hidden }: LensOptions) {
  const element = byId('lens');
  const target = new RenderTarget(4, 4, { samples: 4, type: HalfFloatType });
  const porthole = createPorthole(target);
  porthole.mesh.visible = false;
  scene.add(porthole.mesh);

  const meshes: Mesh[] = [];
  for (const root of [crow.group, stand, field.soil]) root.traverse(o => {
    if (o instanceof Mesh && !isHolder(o) && !o.layers.isEnabled(STOWAWAY_LAYER)) meshes.push(o);
  });

  let isOpen = false;
  const seen = new Vector3();
  let x = 0, y = 0;

  function place(nextX: number, nextY: number) {
    x = clamp(nextX, 30, viewWidth() - 30);
    y = clamp(nextY, 60, viewHeight() - 60);
    element.style.translate = `${x}px ${y}px`;
  }

  // scene.overrideMaterial won't do: it takes `transparent` from the material it replaces
  function renderWith({ plain, pieces }: Pair) {
    const originals = meshes.map(m => m.material);
    for (const m of meshes) m.material = m.userData.isBatch ? pieces : plain;
    renderer.render(scene, camera);
    meshes.forEach((m, i) => { m.material = originals[i]; });
  }

  /** Draws into `target`: the shell, then the insides over it in a warmer tint, then who lives there. */
  function renderPlate() {
    scene.background = PLATE;
    renderer.setRenderTarget(target);
    camera.layers.set(0);
    renderWith(SHELL);
    scene.background = null;
    renderer.autoClear = false;
    camera.layers.set(INSIDES_LAYER);
    renderWith(INSIDES);
    camera.layers.set(STOWAWAY_LAYER);
    renderer.render(scene, camera);
    renderer.autoClear = true;
    camera.layers.set(0);
    camera.layers.enable(INSIDES_LAYER);
    renderer.setRenderTarget(null);
  }

  /** Leaves the scene's objects as it found them. */
  function renderView() {
    const objects = [crow.group, porthole.mesh, ...hidden];
    const visibility = objects.map(o => o.visible);
    for (const o of objects) o.visible = o === crow.group;
    field.setXray(true);
    renderPlate();
    field.setXray(false);
    objects.forEach((o, i) => { o.visible = visibility[i]; });
  }

  return {
    /** What shows the picture on the page. */
    glass: porthole.mesh,

    /** Draws everything once, unseen, so the first hold doesn't stall on shaders. */
    prepare(...objects: Object3D[]) {
      const restore = objects.map(reveal).reverse();
      renderView();
      for (const putBack of restore) putBack();
    },

    /** Opens in its usual place. */
    open() {
      isOpen = true;
      element.classList.add('open');
      if (isNarrow()) place(viewWidth() * .56, viewHeight() * .33);
      else place(viewWidth() * .765, viewHeight() * .42);
    },

    close() {
      isOpen = false;
      element.classList.remove('open');
    },

    /** Moves it to a point on the page, or above the finger that is on it. */
    follow(nextX: number, nextY: number, touch: boolean) {
      place(nextX, nextY - (touch ? TOUCH_LIFT : 0));
    },

    /** Whether a place in the world is well inside it. */
    shows(place: Vector3): boolean {
      if (!isOpen) return false;
      const { x: px, y: py } = seen.copy(place).project(camera);
      return Math.hypot((px + 1) / 2 * viewWidth() - x, (1 - py) / 2 * viewHeight() - y) < porthole.radius.value / renderer.getPixelRatio() * .75;
    },

    /** An arrow key moves it. Returns whether the key was one. */
    nudge(key: string): boolean {
      const step = ARROW_STEPS[key];
      if (isOpen && step) place(x + step[0], y + step[1]);
      return isOpen && !!step;
    },

    resize() {
      const ratio = renderer.getPixelRatio();
      target.setSize(viewWidth() * ratio, viewHeight() * ratio);
      if (isOpen) place(x, y);
    },

    /** Call before the main render, which shows the result. */
    render() {
      if (!isOpen && !porthole.mesh.visible) return; // measuring costs a layout
      const radius = element.getBoundingClientRect().width / 2; // follows the animation in style.css
      porthole.mesh.visible = radius > 2;
      if (!porthole.mesh.visible) return;

      renderView();
      const ratio = renderer.getPixelRatio();
      porthole.center.value.set(x * ratio, y * ratio);
      porthole.radius.value = radius * ratio - 1;
    },
  };
}
