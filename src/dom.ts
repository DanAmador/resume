export function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing #${id} in index.html`);
  return element as T;
}

/** Width of the page without the scrollbar, which innerWidth would include. */
export const viewWidth = () => document.documentElement.clientWidth;

export const prefersReducedMotion = matchMedia('(prefers-reduced-motion:reduce)').matches;
