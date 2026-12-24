export function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id} in index.html`);
  return element as T;
}

/** A phone, whichever way it is held. It gets fewer splats and stalks and a smaller shadow. */
export const isSmallScreen = Math.min(innerWidth, innerHeight) < 600;

let width = 0, height = 0;
/** Size of the canvas in CSS pixels. Kept, because reading it from the page every time is slow. */
export const viewWidth = () => width;
export const viewHeight = () => height;

/** Returns whether the size changed. It doesn't when a phone's toolbar slides away: see #gl in style.css. */
export function measureView(canvas: HTMLElement): boolean {
  const { clientWidth, clientHeight } = canvas;
  if (clientWidth === width && clientHeight === height) return false;
  width = clientWidth;
  height = clientHeight;
  return true;
}

export const prefersReducedMotion = matchMedia('(prefers-reduced-motion:reduce)').matches;
