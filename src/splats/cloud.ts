import { Color, type ColorRepresentation, type Vector3 } from 'three/webgpu';

/** `part` for splats that stand still in the world instead of following a crow part. */
export const NO_PART = -1;

/** One Gaussian: a flat ellipse. Positions and directions are in its part's space. */
export interface Splat {
  position: Vector3;
  normal: Vector3;
  /** Direction of the first of its two sizes. */
  tangent: Vector3;
  sizeU: number;
  sizeV: number;
  color: Color;
  part: number;
  /** One of SIDES. */
  sides: number;
  /** Per-splat random number, used to stagger the animation. */
  random: number;
}

export const color = (value: ColorRepresentation) => new Color(value);
