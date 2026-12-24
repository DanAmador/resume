import type { Random } from '../math';
import { createAssembly, type Crow } from './assembly';
import { addBody } from './body';
import { addHead } from './head';
import { addLegs } from './legs';
import { addTail } from './tail';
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
  return { group, head: head.group, eyelids: eyelids.map(lid => lid.group), legs, parts };
}
