import { output, toneMapping, uniform, vec4, workingToColorSpace } from 'three/tsl';
import {
  ACESFilmicToneMapping, Color, type MeshStandardMaterialParameters, MeshStandardNodeMaterial, type Node, SRGBColorSpace,
} from 'three/webgpu';

const EXPOSURE = 1.05;

// The renderer writes colours as they are, and each material converts its own. That way soft
// splats blend in sRGB, and flat colours such as the background skip tone mapping.

/** Canvas pixels per CSS pixel. quality.ts lowers it on slow devices. */
export const pixelRatio = uniform(1);

/** Linear colour to what the canvas expects. */
export const toSRGB = (color: Node<'vec3'>) => workingToColorSpace(vec4(color, 1), SRGBColorSpace).rgb;

/** `outputNode` for lit materials: tone mapping, then sRGB. */
export const screenOutput = vec4(toSRGB(toneMapping(ACESFilmicToneMapping, EXPOSURE, output.rgb).rgb), output.a);

/** A colour for clearing the canvas, already in sRGB. */
export const screenColor = (value: string) => new Color(value).convertLinearToSRGB();

/** A lit material that draws to the screen. */
export function standard(parameters: MeshStandardMaterialParameters) {
  const material = new MeshStandardNodeMaterial(parameters);
  material.outputNode = screenOutput;
  return material;
}
