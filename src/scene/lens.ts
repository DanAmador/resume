import { Fn, normalView, positionGeometry, screenCoordinate, screenUV, texture, uniform, vec4 } from 'three/tsl';
import {
  AdditiveBlending, Color, DoubleSide, HalfFloatType, type Material, Mesh, MeshBasicNodeMaterial,
  NodeMaterial, type Object3D, type PerspectiveCamera, PlaneGeometry, RenderTarget, type Scene, Vector2,
  type WebGPURenderer,
} from 'three/webgpu';
import { type Crow, INSIDES_LAYER } from '../crow/assembly';
import { forPieces, isHolder } from '../crow/batch';
import { sweep } from '../crow/materials';
import { byId, viewHeight, viewWidth } from '../dom';
import { clamp } from '../math';
import { toSRGB } from '../screenOutput';
import type { Splats } from '../splats';
import type { Field } from './field';
import { isNarrow } from './stage';

export type LensMode = 'xray' | 'wire' | 'normal' | 'splat';

/** The same look for ordinary meshes and for the crow's merged pieces. */
interface Pair {
  plain: Material;
  pieces: Material;
}
const pair = (create: () => NodeMaterial): Pair => ({ plain: create(), pieces: forPieces(create()) });

interface View {
  /** Stands in for the material of every mesh, or null to leave them alone. */
  material: Pair | null;
  background: Color;
}

const xray = (color: string, opacity: number) => new MeshBasicNodeMaterial({
  color, opacity, transparent: true, blending: AdditiveBlending, depthWrite: false, depthTest: false, side: DoubleSide,
});

/** View-space normals written as they are, for a paler look than MeshNormalMaterial's. */
function normals() {
  const material = new MeshBasicNodeMaterial({ side: DoubleSide });
  material.colorNode = normalView.mul(.5).add(.5);
  return material;
}

const VIEWS: Record<LensMode, View> = {
  xray: { material: pair(() => xray('#7fc4ff', .045)), background: new Color('#0b1720') },
  wire: {
    material: pair(() => new MeshBasicNodeMaterial({ color: '#131412', wireframe: true, transparent: true, opacity: .32 })),
    background: new Color('#f2f2ee'),
  },
  normal: { material: pair(normals), background: new Color('#8080ff') },
  splat: { material: null, background: new Color('#e9e9e4') },
};
const XRAY_INSIDES = pair(() => xray('#ffd9a0', .13));

const NAMES: Record<LensMode, string> = { xray: 'X-ray', wire: 'Wireframe', normal: 'Normals', splat: 'Splats' };
const MODES = Object.keys(NAMES) as LensMode[];

/** Room the label needs beside the lens. */
const LABEL_WIDTH = 110;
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
  splats: Splats;
}

/** A round lens that draws the scene a second time in another way. Closed until open() is called. */
export function createLens({ renderer, scene, camera, crow, stand, field, hidden, splats }: LensOptions) {
  const element = byId('lens');
  const label = element.querySelector('span')!;
  const target = new RenderTarget(4, 4, { samples: 4, type: HalfFloatType });
  const porthole = createPorthole(target);
  porthole.mesh.visible = false;
  scene.add(porthole.mesh);

  const meshes: Mesh[] = [];
  for (const root of [crow.group, stand, field.soil]) root.traverse(o => { if (o instanceof Mesh && !isHolder(o)) meshes.push(o); });

  let mode: LensMode = 'splat'; // so the first one is x-ray
  let isOpen = false;
  let x = 0, y = 0;

  function place(nextX: number, nextY: number) {
    x = clamp(nextX, 30, viewWidth() - 30);
    y = clamp(nextY, 60, viewHeight() - 60);
    element.style.translate = `${x}px ${y}px`;
    // keep the label on screen
    element.classList.toggle('label-left', x + element.offsetWidth / 2 + LABEL_WIDTH > viewWidth());
  }

  // scene.overrideMaterial won't do: it takes `transparent` from the material it replaces
  function renderWith({ plain, pieces }: Pair) {
    const originals = meshes.map(m => m.material);
    for (const m of meshes) m.material = m.userData.isBatch ? pieces : plain;
    renderer.setTransparentSort((a, b) => a.z! - b.z!); // nearest first, so near wires hide far ones
    renderer.render(scene, camera);
    renderer.setTransparentSort(null);
    meshes.forEach((m, i) => { m.material = originals[i]; });
  }

  /** Draws the scene into `target` in the current mode. */
  function renderView() {
    const { material, background } = VIEWS[mode];
    scene.background = background;
    renderer.setRenderTarget(target);

    if (mode === 'xray') { // shell first, then the insides over it in a warmer tint
      camera.layers.set(0);
      renderWith(material!);
      camera.layers.set(INSIDES_LAYER);
      scene.background = null;
      renderer.autoClear = false;
      renderWith(XRAY_INSIDES);
      renderer.autoClear = true;
      camera.layers.set(0);
      camera.layers.enable(INSIDES_LAYER);
    } else if (material) {
      renderWith(material);
    } else {
      const mainSweep = sweep.value;
      sweep.value = 99; // the whole crow, however far the page has got
      splats.uniforms.raw.value = 1;
      renderer.render(scene, camera);
      splats.uniforms.raw.value = 0;
      sweep.value = mainSweep;
    }

    renderer.setRenderTarget(null);
  }

  return {
    needsSplats: () => isOpen && mode === 'splat',

    /** Opens in its usual place, in the given mode or the one after the last. */
    open(next: LensMode = MODES[(MODES.indexOf(mode) + 1) % MODES.length]) {
      isOpen = true;
      mode = next;
      label.textContent = NAMES[mode];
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

    /** Call before the main render, which shows the result. Leaves the scene's objects as it found them. */
    render() {
      if (!isOpen && !porthole.mesh.visible) return; // measuring costs a layout
      const radius = element.getBoundingClientRect().width / 2; // follows the animation in style.css
      porthole.mesh.visible = radius > 2;
      if (!porthole.mesh.visible) return;

      const objects = [crow.group, stand, field.soil, splats.mesh, porthole.mesh, ...hidden];
      const visibility = objects.map(o => o.visible);
      crow.group.visible = mode !== 'splat';
      stand.visible = stand.visible && mode !== 'xray' && mode !== 'splat';
      field.soil.visible = mode !== 'xray' && mode !== 'splat';
      for (const o of [porthole.mesh, ...hidden]) o.visible = false;
      splats.mesh.visible = mode === 'splat';
      field.setView(mode);
      renderView();
      field.setView(null);
      objects.forEach((o, i) => { o.visible = visibility[i]; });

      const ratio = renderer.getPixelRatio();
      porthole.center.value.set(x * ratio, y * ratio);
      porthole.radius.value = radius * ratio - 1;
    },
  };
}
