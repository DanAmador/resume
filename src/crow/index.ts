import type { Random } from '../math';
import { createAssembly, type Crow, INSIDES_LAYER } from './assembly';
import { createBatch, sharedMaterial } from './batch';
import { addBody } from './body';
import { addHead } from './head';
import { addLegs } from './legs';
import { addTail } from './tail';
import { isSkin, MATERIAL_NAMES } from './materials';
import { addWings } from './wings';

/** Builds the whole crow in code: there is no model file. */
export function createCrow(random: Random): Crow {
  const assembly = createAssembly(random);
  const { group, parts, add, startCommunity } = assembly;
  addBody(assembly);
  addWings(assembly);
  startCommunity('tail');
  addTail(add);
  startCommunity('head');
  const { bone: head, eyelids } = addHead(assembly);
  startCommunity('legs');
  const legs = addLegs(assembly);
  const { meshes, outline } = createBatch(parts, group);
  const solids = [...meshes.values()];
  for (const mesh of solids) mesh.castShadow = mesh.receiveShadow = true;
  for (const name of MATERIAL_NAMES) if (!isSkin(name)) meshes.get(sharedMaterial(name))?.layers.set(INSIDES_LAYER);
  return { group, head: head.group, eyelids: eyelids.map(lid => lid.group), legs, parts, solids, outline: outline! };
}
