import { isNarrow } from './scene/stage';

const SIDE = 900; // pixels

/** Cuts the crow out of the canvas, where #poster in style.css puts it, and has the dev server save it. */
export async function savePoster(canvas: HTMLCanvasElement, draw: () => void) {
  const image = document.getElementById('poster')!;
  image.hidden = false;
  const box = image.getBoundingClientRect();
  image.hidden = true;
  const scale = canvas.width / canvas.clientWidth;
  const copy = document.createElement('canvas');
  copy.width = copy.height = SIDE;
  draw(); // the canvas can only be read in the same turn
  copy.getContext('2d')!.drawImage(canvas, box.left * scale, box.top * scale, box.width * scale, box.height * scale, 0, 0, SIDE, SIDE);
  const blob = await new Promise<Blob | null>(resolve => copy.toBlob(resolve, 'image/webp', .86));
  await fetch(`/save-poster/${isNarrow() ? 'narrow' : 'wide'}`, { method: 'POST', body: blob });
  document.title = `poster ${blob?.type} ${blob?.size}`;
}
