import { type BufferGeometry, type Color, Group, Mesh, type MeshPhysicalNodeMaterial, type Vector3 } from 'three/webgpu';
import { type Random, vec } from '../math';
import { PAINTS } from './ink';
import { createMaterial, isSkin, type MaterialName } from './materials';

export const NECK = vec(.95, 1.62);

/** Render layer for the mechanism, so the x-ray lens can tint it separately. */
export const INSIDES_LAYER = 1;

/** A joint. Parts attached to it move with its group, which starts at `rest` in crow space. */
export interface Bone {
  group: Group;
  rest: Vector3;
}

/** A region of the anatomy, and a community in the graph. */
export type Community = 'head' | 'body' | 'skeleton' | 'drive' | 'leftWing' | 'rightWing' | 'tail' | 'legs';

export interface Part {
  community: Community;
  mesh: Mesh<BufferGeometry, MeshPhysicalNodeMaterial>;
  isSkin: boolean;
  /** Can be raised by the cursor or a ripple. */
  lifts: boolean;
  /** Is raised when the crow fluffs up. */
  fluffs: boolean;
  isJaw: boolean;
  /** Moves with a bone, so it is never hidden inside the body. */
  onBone: boolean;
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
  baseMetalness: number;
  baseIridescence: number;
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

export type AddPart = (geometry: BufferGeometry, material: MaterialName, explode: Vector3, options?: PartOptions) => void;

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
  const add: AddPart = (geometry, materialName, explode, { bone, fixed = false, isJaw = false, delay = 0 } = {}) => {
    geometry.computeBoundingBox();
    const center = geometry.boundingBox!.getCenter(vec(0, 0));
    geometry.setAttribute('rest', geometry.attributes.position.clone()); // where paint sticks
    geometry.translate(-center.x, -center.y, -center.z);

    const material = createMaterial(materialName);
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    const skin = isSkin(materialName);
    if (!skin) mesh.layers.set(INSIDES_LAYER);

    const home = center.clone();
    if (bone) home.sub(bone.rest);
    mesh.position.copy(home);
    (bone?.group ?? group).add(mesh);

    parts.push({
      community: current,
      mesh,
      isSkin: skin,
      lifts: skin && !fixed,
      fluffs: skin && !fixed && materialName !== 'beak',
      isJaw,
      onBone: !!bone,
      home,
      center,
      explode,
      outward: explode.clone().normalize(),
      delay,
      baseColor: material.color.clone(),
      baseMetalness: material.metalness,
      baseIridescence: material.iridescence,
      paint: PAINTS[parts.length % PAINTS.length],
      spinAxis: vec(random() - .5, random() - .5, random() - .5).normalize(),
      spin: random() * 2 - 1,
      lift: 0,
    });
  };

  return { group, parts, add, addBone, startCommunity: community => { current = community; } };
}
