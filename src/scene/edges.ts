import { BufferAttribute, BufferGeometry, LineBasicNodeMaterial, LineSegments, Vector3 } from 'three/webgpu';
import type { Part } from '../crow/assembly';
import { screenOutput } from '../screenOutput';

/** Graph edges: each part joins its two nearest earlier parts in the assembled bird. */
export function createEdges(parts: Part[]) {
  const pairs = parts.flatMap((part, i) =>
    parts.slice(0, i)
      .map((other, j) => ({ j, distance: other.center.distanceToSquared(part.center) }))
      .sort((a, b) => a.distance - b.distance)
      .slice(0, 2)
      .map(({ j }) => [i, j]));

  const positions = new Float32Array(pairs.length * 6);
  const attribute = new BufferAttribute(positions, 3);
  const geometry = new BufferGeometry().setAttribute('position', attribute);
  const material = new LineBasicNodeMaterial({ color: '#131412', transparent: true, opacity: 0 });
  material.outputNode = screenOutput;
  const lines = new LineSegments(geometry, material);
  lines.frustumCulled = false;

  const worldPositions = parts.map(() => new Vector3());

  return {
    lines,
    /** `amount` is 0 to 1. */
    update(amount: number) {
      lines.visible = amount > .01;
      material.opacity = amount * .5;
      if (!lines.visible) return;
      parts.forEach((part, i) => part.mesh.getWorldPosition(worldPositions[i]));
      pairs.forEach(([a, b], i) => {
        worldPositions[a].toArray(positions, i * 6);
        worldPositions[b].toArray(positions, i * 6 + 3);
      });
      attribute.needsUpdate = true;
    },
  };
}
