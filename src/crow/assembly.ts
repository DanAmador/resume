import { type BufferGeometry, type Color, Group, type Mesh, type Vector3 } from 'three/webgpu';
import { type Random, vec } from '../math';
import { createHolder } from './batch';
import { PAINTS } from './ink';
import type { Piece } from './partTable';
import { isSkin, type SurfaceName, SURFACES } from './surfaces';

export const NECK = vec(.95, 1.62);

/** Render layer for the mechanism, so the x-ray lens can tint it separately. */
export const INSIDES_LAYER = 1;
/** Render layer for what only casts a shadow. */
export const SHADOW_LAYER = 2;

/** A joint. Parts attached to it move with its group, which starts at `rest` in crow space. */
export interface Bone {
  group: Group;
  rest: Vector3;
}

/** A region of the anatomy, and a community in the graph. */
export type Community = 'head' | 'body' | 'skeleton' | 'drive' | 'leftWing' | 'rightWing' | 'tail' | 'legs';

export interface Part extends Piece {
  /** Moves with a bone, so it is never hidden inside the body. */
  onBone: boolean;
  community: Community;
  /** Can be raised by the cursor or a ripple. */
  lifts: boolean;
  /** Is raised when the crow fluffs up. */
  fluffs: boolean;
  isJaw: boolean;
  /** Resting position inside its parent (the crow or a bone). */
  home: Vector3;
  /** Resting position in crow space. */
  center: Vector3;
  /** Where it travels in the exploded view, and the same as a unit vector. */
  explode: Vector3;
  outward: Vector3;
  /** 0 leaves first; higher values leave later. */
  delay: number;
  baseColor: Color;
  paint: Color;
  spinAxis: Vector3;
  spin: number;
  /** How far the cursor or a click has raised it. Eased each frame. */
  lift: number;
}

export interface PartOptions {
  bone?: Bone;
  /** Skin that never lifts off, like the toes. */
  fixed?: boolean;
  isJaw?: boolean;
  delay?: number;
}

export type AddPart = (geometry: BufferGeometry, surface: SurfaceName, explode: Vector3, options?: PartOptions) => void;

export interface Leg {
  /** Where the joints are at rest. */
  hip: Vector3;
  knee: Vector3;
  ankle: Vector3;
  foot: Vector3;
  /** Each bone starts at one joint and ends at the next. The last one carries the toes. */
  thighBone: Bone;
  shinBone: Bone;
  shankBone: Bone;
  footBone: Bone;
}

export interface Crow {
  group: Group;
  head: Group;
  /** Unrotated they cover the eyes. Half a turn about x tucks them behind. */
  eyelids: Group[];
  legs: Leg[];
  parts: Part[];
  /** What draws the parts: the skin, and what is under it. */
  solids: Mesh[];
  /** Adds the black shell around every part, for the ink look. */
  addOutline: () => Promise<Mesh>;
}

export interface Assembly {
  group: Group;
  parts: Part[];
  add: AddPart;
  /** `rest` is in crow space, also when the bone hangs off another one. */
  addBone: (rest: Vector3, parent?: Bone) => Bone;
  /** Parts added from here on belong to it. */
  startCommunity: (community: Community) => void;
}

export function createAssembly(random: Random): Assembly {
  const group = new Group();
  const parts: Part[] = [];
  let current: Community = 'body';

  const addBone = (rest: Vector3, parent?: Bone): Bone => {
    const bone = new Group();
    bone.position.copy(rest);
    if (parent) bone.position.sub(parent.rest);
    (parent?.group ?? group).add(bone);
    return { group: bone, rest };
  };

  /** Geometry arrives in crow space and is re-centred, so the part can shrink and spin about itself. */
  const add: AddPart = (geometry, surface, explode, { bone, fixed = false, isJaw = false, delay = 0 } = {}) => {
    geometry.computeBoundingBox();
    const center = geometry.boundingBox!.getCenter(vec(0, 0));
    geometry.setAttribute('rest', geometry.attributes.position.clone()); // where paint sticks
    geometry.translate(-center.x, -center.y, -center.z);

    const mesh = createHolder(geometry);
    const baseColor = SURFACES[surface].color;
    const skin = isSkin(surface);

    const home = center.clone();
    if (bone) home.sub(bone.rest);
    mesh.position.copy(home);
    (bone?.group ?? group).add(mesh);

    parts.push({
      community: current,
      mesh,
      surface,
      onBone: !!bone,
      color: baseColor.clone(),
      isSkin: skin,
      lifts: skin && !fixed,
      fluffs: skin && !fixed && surface !== 'beak',
      isJaw,
      home,
      center,
      explode,
      outward: explode.clone().normalize(),
      delay,
      baseColor,
      paint: PAINTS[parts.length % PAINTS.length],
      spinAxis: vec(random() - .5, random() - .5, random() - .5).normalize(),
      spin: random() * 2 - 1,
      lift: 0,
    });
  };

  return { group, parts, add, addBone, startCommunity: community => { current = community; } };
}
