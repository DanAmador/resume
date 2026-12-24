import type { Random } from '../math';
import { createAssembly, type Crow, INSIDES_LAYER, type Part, SHADOW_LAYER } from './assembly';
import { createBatch } from './batch';
import { addBody } from './body';
import { addHead } from './head';
import { addLegs } from './legs';
import { addTail } from './tail';
import { crowMaterial, outlineMaterial } from './materials';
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
  const batch = createBatch(parts, group);
  const skin = batch.draw(crowMaterial('plain'), part => part.isSkin);
  const insides = batch.draw(crowMaterial('plain'), part => !part.isSkin);
  insides.layers.set(INSIDES_LAYER);
  const solids = [skin, insides];
  for (const mesh of solids) mesh.receiveShadow = true;
  // only the sun sees this one, so changing the crow's look needs no new shadow shader
  const outside = (part: Part) => part.isSkin || part.onBone;
  const caster = batch.draw(crowMaterial('plain'), outside);
  caster.castShadow = true;
  caster.layers.set(SHADOW_LAYER);
  const addOutline = async () => batch.draw(outlineMaterial(), outside, await batch.addSwell(outside));
  return { group, head: head.group, eyelids: eyelids.map(lid => lid.group), legs, parts, solids, addOutline };
}
