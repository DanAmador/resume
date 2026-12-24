import { Vector2 } from 'three';
import { viewWidth } from '../dom';

const TAP_DISTANCE = 6;

/** Cursor position, and dragging the canvas to turn the crow. */
export function createPointer(canvas: HTMLElement, onTap: () => void) {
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

  const aim = (event: PointerEvent) => {
    pointer.aim.set(event.clientX / viewWidth() * 2 - 1, 1 - event.clientY / innerHeight * 2);
    pointer.hovers = event.pointerType === 'mouse';
  };
  addEventListener('pointermove', aim, { passive: true });
  addEventListener('pointerdown', aim, { passive: true, capture: true }); // before the canvas sees it

  return pointer;
}

export type Pointer = ReturnType<typeof createPointer>;
