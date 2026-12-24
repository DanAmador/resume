import type { Random } from '../math';
import { createAssembly, type Crow } from './assembly';
import { addBody } from './body';
import { addHead } from './head';
import { addLegs } from './legs';
import { addTail } from './tail';
import { addWings } from './wings';

/** Builds the whole crow in code: there is no model file. */
export function createCrow(random: Random): Crow {
  const { add, ...crow } = createAssembly(random);
  addBody(add);
  addWings(add);
  addTail(add);
  addHead(add);
  addLegs(add);
  return crow;
}
