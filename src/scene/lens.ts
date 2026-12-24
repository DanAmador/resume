import {
  AdditiveBlending, Color, DoubleSide, type Material, Mesh, MeshBasicMaterial, MeshNormalMaterial, type Object3D,
  type PerspectiveCamera, PlaneGeometry, Scene, ShaderMaterial, Vector2, type WebGLRenderer, WebGLRenderTarget,
} from 'three';
import { INSIDES_LAYER } from '../crow/assembly';
import { sweep } from '../crow/materials';
import { byId, viewWidth } from '../dom';
import { clamp } from '../math';
import type { Splats } from '../splats';
import { isNarrow } from './stage';

export type LensMode = 'xray' | 'wire' | 'normal' | 'splat';

interface View {
  /** Replaces every material in the scene. */
  material: Material | null;
  background: Color;
}

const xray = (color: string, opacity: number) => new MeshBasicMaterial({
  color, opacity, transparent: true, blending: AdditiveBlending, depthWrite: false, depthTest: false, side: DoubleSide,
});

const VIEWS: Record<LensMode, View> = {
  xray: { material: xray('#7fc4ff', .045), background: new Color('#0b1720') },
  wire: {
    material: new MeshBasicMaterial({ color: '#131412', wireframe: true, transparent: true, opacity: .22 }),
    background: new Color('#f2f2ee'),
  },
  normal: { material: new MeshNormalMaterial({ side: DoubleSide }), background: new Color('#8080ff') },
  splat: { material: null, background: new Color('#e9e9e4') },
};
const XRAY_INSIDES = xray('#ffd9a0', .13);

/** Room the mode buttons and their labels need beside the lens. */
const MODES_WIDTH = 120;

const ARROW_STEPS: Record<string, [number, number]> = {
  ArrowLeft: [-24, 0],
  ArrowRight: [24, 0],
  ArrowUp: [0, -24],
  ArrowDown: [0, 24],
};

/** Shows the lens's own render through a circle. */
function createPorthole(target: WebGLRenderTarget) {
  const uniforms = {
    image: { value: target.texture },
    center: { value: new Vector2() },
    radius: { value: 1 },
  };
  const quad = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms,
    depthTest: false,
    transparent: true,
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0., 1.);
      }`,
    fragmentShader: `
      uniform sampler2D image;
      uniform vec2 center;
      uniform float radius;
      varying vec2 vUv;
      void main() {
        if (distance(gl_FragCoord.xy, center) > radius) discard;
        gl_FragColor = vec4(texture2D(image, vUv).rgb, 1.);
        #include <colorspace_fragment>
      }`,
  }));
  quad.frustumCulled = false;
  return { scene: new Scene().add(quad), uniforms };
}

interface LensOptions {
  renderer: WebGLRenderer;
  scene: Scene;
  camera: PerspectiveCamera;
  crow: Object3D;
  stand: Object3D;
  edges: Object3D;
  splats: Splats;
}

/** A round lens that draws the scene a second time in another way. */
export function createLens({ renderer, scene, camera, crow, stand, edges, splats }: LensOptions) {
  const element = byId('lens');
  const ring = element.querySelector<HTMLButtonElement>('.ring')!;
  const modeButtons = element.querySelectorAll<HTMLButtonElement>('[data-mode]');
  const target = new WebGLRenderTarget(4, 4, { samples: 4 });
  const porthole = createPorthole(target);

  let mode: LensMode = 'xray';
  let x = 0, y = 0;
  let movedByUser = false;
  let grabOffset: [number, number] | null = null;

  function place(nextX: number, nextY: number) {
    x = clamp(nextX, 30, viewWidth() - 30);
    y = clamp(nextY, 60, innerHeight - 60);
    element.style.transform = `translate(${x}px,${y}px)`;
    // keep the mode buttons and their labels on screen
    element.classList.toggle('modes-left', x + ring.offsetWidth / 2 + MODES_WIDTH > viewWidth());
  }

  function setMode(next: LensMode) {
    mode = next;
    for (const b of modeButtons) b.setAttribute('aria-pressed', String(b.dataset.mode === next));
  }

  ring.addEventListener('pointerdown', event => {
    grabOffset = [event.clientX - x, event.clientY - y];
    movedByUser = true;
    ring.setPointerCapture(event.pointerId);
  });
  ring.addEventListener('pointermove', event => {
    if (grabOffset) place(event.clientX - grabOffset[0], event.clientY - grabOffset[1]);
  });
  const release = () => { grabOffset = null; };
  ring.addEventListener('pointerup', release);
  ring.addEventListener('pointercancel', release);
  ring.addEventListener('keydown', event => {
    const step = ARROW_STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    movedByUser = true;
    place(x + step[0], y + step[1]);
  });
  for (const b of modeButtons) b.addEventListener('click', () => setMode(b.dataset.mode as LensMode));

  /** Draws the scene into `target` in the current mode. */
  function renderView() {
    const { material, background } = VIEWS[mode];
    scene.overrideMaterial = material;
    scene.background = background;
    renderer.setRenderTarget(target);

    if (mode === 'xray') { // shell first, then the insides over it in a warmer tint
      camera.layers.set(0);
      renderer.render(scene, camera);
      camera.layers.set(INSIDES_LAYER);
      scene.overrideMaterial = XRAY_INSIDES;
      scene.background = null;
      renderer.autoClear = false;
      renderer.render(scene, camera);
      renderer.autoClear = true;
      camera.layers.set(0);
      camera.layers.enable(INSIDES_LAYER);
    } else if (mode === 'splat') {
      const mainSweep = sweep.value;
      sweep.value = 99; // the whole crow, however far the page has got
      splats.uniforms.raw.value = 1;
      renderer.render(scene, camera);
      splats.uniforms.raw.value = 0;
      sweep.value = mainSweep;
    } else {
      renderer.render(scene, camera);
    }

    renderer.setRenderTarget(null);
    scene.overrideMaterial = null;
  }

  function renderPorthole() {
    const ratio = renderer.getPixelRatio();
    porthole.uniforms.center.value.set(x * ratio, (innerHeight - y) * ratio);
    porthole.uniforms.radius.value = ring.offsetWidth / 2 * ratio - 1;
    renderer.autoClear = false;
    renderer.render(porthole.scene, camera);
    renderer.autoClear = true;
  }

  return {
    setMode,
    needsSplats: () => mode === 'splat',

    resize() {
      const ratio = renderer.getPixelRatio();
      target.setSize(viewWidth() * ratio, innerHeight * ratio);
      if (movedByUser) place(x, y);
      else if (isNarrow()) place(viewWidth() * .56, innerHeight * .33);
      else place(viewWidth() * .765, innerHeight * .42);
    },

    /** Call after the main render. Leaves the scene as it found it. */
    render() {
      const objects = [crow, stand, edges, splats.mesh];
      const visibility = objects.map(o => o.visible);
      crow.visible = mode !== 'splat';
      stand.visible = stand.visible && mode !== 'xray' && mode !== 'splat';
      edges.visible = false;
      splats.mesh.visible = mode === 'splat';
      renderer.shadowMap.autoUpdate = false;

      renderView();

      renderer.shadowMap.autoUpdate = true;
      objects.forEach((o, i) => { o.visible = visibility[i]; });
      renderPorthole();
    },
  };
}
