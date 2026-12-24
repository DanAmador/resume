import { type BufferGeometry, type Color, Group, Mesh, type MeshPhysicalMaterial, type Vector3 } from 'three';
import { type Random, vec } from '../math';
import { createMaterial, isSkin, type MaterialName, PAINTS } from './materials';

export const NECK = vec(.95, 1.62);

/** Render layer for the mechanism, so the x-ray lens can tint it separately. */
export const INSIDES_LAYER = 1;

export interface Part {
  mesh: Mesh<BufferGeometry, MeshPhysicalMaterial>;
  isSkin: boolean;
  isJaw: boolean;
  /** Resting position inside its parent (the crow or the head). */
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
  onHead?: boolean;
  isJaw?: boolean;
  delay?: number;
}

export type AddPart = (geometry: BufferGeometry, material: MaterialName, explode: Vector3, options?: PartOptions) => void;

export interface Crow {
  group: Group;
  head: Group;
  parts: Part[];
}

export function createAssembly(random: Random): Crow & { add: AddPart } {
  const group = new Group();
  const head = new Group();
  head.position.copy(NECK);
  group.add(head);
  const parts: Part[] = [];

  /** Geometry arrives in crow space and is re-centred, so the part can shrink and spin about itself. */
  const add: AddPart = (geometry, materialName, explode, { onHead = false, isJaw = false, delay = 0 } = {}) => {
    geometry.computeBoundingBox();
    const center = geometry.boundingBox!.getCenter(vec(0, 0));
    geometry.translate(-center.x, -center.y, -center.z);

    const material = createMaterial(materialName);
    const mesh = new Mesh(geometry, material);
    mesh.castShadow = mesh.receiveShadow = true;
    const skin = isSkin(materialName);
    if (!skin) mesh.layers.set(INSIDES_LAYER);

    const home = center.clone();
    if (onHead) home.sub(NECK);
    mesh.position.copy(home);
    (onHead ? head : group).add(mesh);

    parts.push({
      mesh,
      isSkin: skin,
      isJaw,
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

  return { group, head, parts, add };
}
