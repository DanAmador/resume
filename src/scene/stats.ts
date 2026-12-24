import type { WebGPURenderer } from 'three/webgpu';
import { viewWidth } from '../dom';

/** `?stats` shows this in a corner, to read off a phone. */
export function createStats(renderer: WebGPURenderer) {
  const element = document.createElement('p');
  element.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:9;margin:0;padding:4px 8px;background:#131412;color:#fff;font:13px/1.4 monospace;white-space:pre';
  document.body.append(element);
  const backend = 'isWebGPUBackend' in renderer.backend ? 'WebGPU' : 'WebGL';
  const ready = Math.round(performance.now());
  let since = performance.now(), frames = 0, script = 0, longest = 0, last = since;
  return (took: number) => {
    const now = performance.now();
    longest = Math.max(longest, now - last);
    last = now;
    script += took;
    frames++;
    if (now - since < 1000) return;
    element.textContent = `${backend}  crow after ${ready} ms\n${Math.round(frames * 1000 / (now - since))} fps  longest ${Math.round(longest)} ms\n`
      + `script ${(script / frames).toFixed(1)} ms  ${renderer.getPixelRatio()}x of ${devicePixelRatio}x  ${viewWidth()} px`;
    since = now;
    frames = script = longest = 0;
  };
}
