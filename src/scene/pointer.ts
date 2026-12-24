import { Vector2 } from 'three/webgpu';
import { viewHeight, viewWidth } from '../dom';
import { decay, ticksPassed } from './pace';

const TAP_DISTANCE = 6;
const HOLD_MS = 220;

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
  { onTap, onHold, onCircles }: {
    onTap: () => void;
    /** A press that stays put for a moment. Return true to take it: it then no longer turns the crow. */
    onHold: () => boolean;
    onCircles: (direction: number) => void;
  },
) {
  const pointer = {
    /** Normalised device coordinates: -1 to 1, y up. */
    aim: new Vector2(-.25, -.1),
    /** True while a mouse is in use. Touch has no hover. */
    hovers: false,
    dragging: false,
    /** True while a press is held that onHold took. */
    holding: false,
    touch: false,
    /** Extra turn from dragging. Drifts back to 0. */
    yaw: 0,
    /** One frame of momentum after a drag. */
    settle() {
      if (pointer.dragging) return;
      pointer.yaw += velocity * ticksPassed();
      velocity *= decay(.93);
      pointer.yaw *= decay(.985);
    },
  };
  let velocity = 0;
  let lastX = 0, lastY = 0;
  let holdTimer = 0;
  let travelled = 0;

  canvas.addEventListener('pointerdown', event => {
    pointer.dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    travelled = 0;
    canvas.setPointerCapture(event.pointerId);
    clearTimeout(holdTimer);
    if (event.button === 0) holdTimer = window.setTimeout(() => {
      if (pointer.dragging && travelled < TAP_DISTANCE) pointer.holding = onHold();
    }, HOLD_MS);
  });
  canvas.addEventListener('pointermove', event => {
    if (!pointer.dragging || pointer.holding) return;
    const moved = event.clientX - lastX;
    velocity = moved * .006;
    pointer.yaw += velocity;
    travelled += Math.abs(moved) + Math.abs(event.clientY - lastY);
    lastX = event.clientX;
    lastY = event.clientY;
  });
  const release = () => {
    clearTimeout(holdTimer);
    pointer.dragging = pointer.holding = false;
  };
  canvas.addEventListener('pointerup', () => {
    if (pointer.dragging && !pointer.holding && travelled < TAP_DISTANCE) onTap();
    release();
  });
  canvas.addEventListener('pointercancel', release);
  // a held finger moves the lens instead of the page, and opens no menu
  canvas.addEventListener('touchmove', event => { if (pointer.holding) event.preventDefault(); }, { passive: false });
  canvas.addEventListener('contextmenu', event => { if (pointer.dragging) event.preventDefault(); });

  const detectCircles = createCircleDetector(onCircles);
  const aim = (event: PointerEvent) => {
    detectCircles(event);
    pointer.aim.set(event.clientX / viewWidth() * 2 - 1, 1 - event.clientY / viewHeight() * 2);
    pointer.touch = event.pointerType === 'touch';
    pointer.hovers = event.pointerType === 'mouse';
  };
  addEventListener('pointermove', aim, { passive: true });
  addEventListener('pointerdown', aim, { passive: true, capture: true }); // before the canvas sees it

  return pointer;
}

export type Pointer = ReturnType<typeof createPointer>;
