import { Color, DoubleSide, MeshPhysicalMaterial, type MeshPhysicalMaterialParameters } from 'three';

const physical = (color: string, metalness: number, roughness: number, extra: MeshPhysicalMaterialParameters = {}) =>
  new MeshPhysicalMaterial({ color, metalness, roughness, side: DoubleSide, ...extra });

const MATERIALS = {
  shell: physical('#101216', .55, .34, {
    clearcoat: 1, clearcoatRoughness: .18, iridescence: .6, iridescenceIOR: 1.8, iridescenceThicknessRange: [345, 345],
  }),
  feather: physical('#14161c', .7, .36, {
    clearcoat: .6, clearcoatRoughness: .25, iridescence: .9, iridescenceIOR: 1.9, iridescenceThicknessRange: [330, 330],
  }),
  beak: physical('#1b1c1e', .8, .28),
  steel: physical('#a9adb0', 1, .26),
  brass: physical('#c1924a', 1, .27),
  copper: physical('#c8683d', 1, .3),
  glass: physical('#050506', .1, .04, { clearcoat: 1 }),
  hot: physical('#e4481f', .1, .4),
};

export type MaterialName = keyof typeof MATERIALS;

/** The outside of the bird. Everything else is mechanism. */
export const isSkin = (name: MaterialName) => name === 'shell' || name === 'feather' || name === 'beak';

export const PAINTS = ['#e0263f', '#2f6fe0', '#f0b323', '#6fae2f'].map(c => new Color(c));

/**
 * A world x position, shared by every crow material and the splat shader.
 * Mesh to the left of it is cut away, and splats show there instead.
 */
export const sweep = { value: -9 };

/** A separate copy per part, because each part fades to its own paint colour. */
export function createMaterial(name: MaterialName): MeshPhysicalMaterial {
  const material = MATERIALS[name].clone();
  material.onBeforeCompile = shader => {
    shader.uniforms.uSweep = sweep;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSweepPosition;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vSweepPosition = (modelMatrix * vec4(transformed, 1.)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vSweepPosition;
        uniform float uSweep;`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float fromSweep = vSweepPosition.x - uSweep
          - .12 * sin(vSweepPosition.y * 9. + vSweepPosition.z * 7.)
          - .07 * sin(vSweepPosition.y * 23.);
        if (fromSweep < 0.) discard;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1., .62, .2) * 1.6 * (1. - smoothstep(0., .09, fromSweep));`);
  };
  return material;
}
