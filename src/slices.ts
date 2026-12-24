// Long work on the main thread freezes the page. Loops that call this now and then let frames through.

const SLICE_MS = 5;
let started = 0;
let enabled = true;

/** For ?still, which needs everything at once. */
export const runInOneGo = () => { enabled = false; };

/** Waits for the next free moment once this slice has used up its time. */
export async function breathe(): Promise<void> {
  if (!enabled || performance.now() - started < SLICE_MS) return;
  await new Promise(resolve => setTimeout(resolve, 0));
  started = performance.now();
}
