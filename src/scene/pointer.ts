import { Vector2 } from 'three/webgpu';
import { viewWidth } from '../dom';

const TAP_DISTANCE = 6;

/** How many circles in quick succession count, and how fast they are forgotten. */
const CIRCLES = 2.5;
const CIRCLE_MEMORY = 2.5; // seconds
const CIRCLE_SAMPLE = 10; // pixels

/** Adds up how far the cursor's path has turned, so circles count wherever and however big they are. */
function createCircleDetector(onCircles: (direction: number) => void) {
  let x = 0, y = 0, heading = 0, turned = 0, time = 0;
  return (event: PointerEvent) => {
    const dx = event.clientX - x, dy = event.clientY - y;
    if (Math.hypot(dx, dy) < CIRCLE_SAMPLE) return;
    const nextHeading = Math.atan2(dy, dx);
    const turn = Math.atan2(Math.sin(nextHeading - heading), Math.cos(nextHeading - heading));
    turned *= Math.exp((time - event.timeStamp) / 1000 / CIRCLE_MEMORY);
    if (Math.abs(turn) < 2) turned += turn; // sharper than that is shaking, not circling
    x = event.clientX;
    y = event.clientY;
    heading = nextHeading;
    time = event.timeStamp;
    if (Math.abs(turned) < CIRCLES * Math.PI * 2) return;
    onCircles(Math.sign(turned));
    turned = 0;
  };
}

/** Cursor position, and dragging the canvas to turn the crow. */
export function createPointer(
  canvas: HTMLElement,
  { onTap, onCircles }: { onTap: () => void; onCircles: (direction: number) => void },
) {
  const pointer = {
    /** Normalised device coordinates: -1 to 1, y up. */
    aim: new Vector2(-.25, -.1),
    /** True while a mouse is in use. Touch has no hover. */
    hovers: false,
    dragging: false,
    /** Extra turn from dragging. Drifts back to 0. */
    yaw: 0,
    /** One frame of momentum after a drag. */
    settle() {
      if (pointer.dragging) return;
      pointer.yaw += velocity;
      velocity *= .93;
      pointer.yaw *= .985;
    },
  };
  let velocity = 0;
  let lastX = 0;
  let travelled = 0;

  canvas.addEventListener('pointerdown', event => {
    pointer.dragging = true;
    lastX = event.clientX;
    travelled = 0;
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', event => {
    if (!pointer.dragging) return;
    const moved = event.clientX - lastX;
    velocity = moved * .006;
    pointer.yaw += velocity;
    travelled += Math.abs(moved);
    lastX = event.clientX;
  });
  canvas.addEventListener('pointerup', () => {
    if (pointer.dragging && travelled < TAP_DISTANCE) onTap();
    pointer.dragging = false;
  });
  canvas.addEventListener('pointercancel', () => { pointer.dragging = false; });

  const detectCircles = createCircleDetector(onCircles);
  const aim = (event: PointerEvent) => {
    detectCircles(event);
    pointer.aim.set(event.clientX / viewWidth() * 2 - 1, 1 - event.clientY / innerHeight * 2);
    pointer.hovers = event.pointerType === 'mouse';
  };
  addEventListener('pointermove', aim, { passive: true });
  addEventListener('pointerdown', aim, { passive: true, capture: true }); // before the canvas sees it

  return pointer;
}

export type Pointer = ReturnType<typeof createPointer>;
