import {
  BoxGeometry, type BufferGeometry, CylinderGeometry, ExtrudeGeometry, Group, InstancedMesh, LatheGeometry, type Material, Matrix4,
  Mesh, MeshBasicNodeMaterial, type MeshStandardNodeMaterial, Shape, TorusGeometry, Vector2,
} from 'three/webgpu';
import type { Pose } from '../chapters';
import { flatInk, spilledInk } from '../crow/ink';
import { range } from '../math';
import { standard } from '../screenOutput';

/** Just under the crow's feet. Everything below is measured from here. */
export const STAND_TOP = -1.24;

const DECK_RADIUS = 1.16;
const TOOTH_DEPTH = .055;
const RING = { radius: 1, teeth: 60 };
const PINION = { radius: RING.radius * 10 / RING.teeth, teeth: 10 }; // same tooth size, so they mesh
const GEAR_Y = -.2;

/** Where the pinion sits: toward the viewer, a little to the right. A whole number of ring teeth. */
const PINION_ANGLE = -10 * Math.PI * 2 / RING.teeth;
/** Puts a gap of the pinion, not a tooth, against the ring's tooth. */
const PINION_PHASE = PINION_ANGLE + Math.PI - Math.PI / PINION.teeth;

const MATERIALS = {
  stone: standard({ color: '#b9bab4', roughness: .8 }),
  iron: standard({ color: '#1b1d20', metalness: .75, roughness: .42 }),
  steel: standard({ color: '#a9adb0', metalness: 1, roughness: .28 }),
  brass: standard({ color: '#c1924a', metalness: 1, roughness: .3 }),
  ink: standard({ color: '#2a2c2a', roughness: .7 }),
  hot: standard({ color: '#e4481f', roughness: .45 }),
};

/** The same materials in ink. Made when first needed, because their shaders are slow to build. */
const inked = new Map<Material, Material>();
function inInk(material: Material): Material {
  let ink = inked.get(material);
  if (!ink) {
    const { stone, iron, ink: marks } = MATERIALS;
    const flat = new MeshBasicNodeMaterial();
    flat.outputNode = material === stone ? spilledInk(.5, .93) : material === iron ? flatInk(.07, .5)
      : material === marks ? flatInk(.07, .07) : flatInk(.07, .93);
    inked.set(material, ink = flat);
  }
  return ink;
}

function solid(geometry: BufferGeometry, material: MeshStandardNodeMaterial) {
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A solid of revolution. Rows are [radius, y], from the bottom up. */
const turned = (rows: [number, number][]) => new LatheGeometry(rows.map(([r, y]) => new Vector2(r, y)), 128);

/** A flat gear lying in the xz plane, with a tooth centred on angle 0. */
function flatGear({ radius, teeth }: { radius: number; teeth: number }, height: number) {
  const shape = new Shape();
  const inner = radius - TOOTH_DEPTH / 2, outer = radius + TOOTH_DEPTH / 2;
  const corners: [number, number][] = [[-.3, inner], [-.14, outer], [.14, outer], [.3, inner]];
  for (const tooth of range(teeth)) corners.forEach(([offset, r], i) => {
    const angle = (tooth + offset) / teeth * Math.PI * 2;
    shape[tooth || i ? 'lineTo' : 'moveTo'](Math.cos(angle) * r, Math.sin(angle) * r);
  });
  return new ExtrudeGeometry(shape, { depth: height, bevelEnabled: false })
    .translate(0, 0, -height / 2)
    .rotateX(-Math.PI / 2);
}

/** Degree marks around the deck, like a machinist's rotary table. */
function createMarks() {
  const marks = new InstancedMesh(new BoxGeometry(1, .004, .009), MATERIALS.ink, RING.teeth);
  const matrix = new Matrix4();
  for (const i of range(RING.teeth)) {
    const length = i % 5 ? .045 : .095;
    matrix.makeRotationY(i / RING.teeth * Math.PI * 2)
      .multiply(new Matrix4().makeTranslation(DECK_RADIUS - .05 - length / 2, .001, 0))
      .multiply(new Matrix4().makeScale(length, 1, 1));
    marks.setMatrixAt(i, matrix);
  }
  marks.receiveShadow = true;
  return marks;
}

/**
 * What the crow stands on until the exploded view and the landscape: a turntable
 * that turns when the crow is dragged, driven by a small gear on a base that stays put.
 */
export function createStand() {
  const group = new Group();

  const table = new Group();
  const deck = solid(turned([
    [0, -.13], [DECK_RADIUS - .03, -.13], [DECK_RADIUS, -.1], [DECK_RADIUS, -.02], [DECK_RADIUS - .02, 0], [0, 0],
  ]), MATERIALS.stone);
  const inlay = solid(new TorusGeometry(DECK_RADIUS - .2, .012, 8, 128).rotateX(Math.PI / 2).scale(1, .4, 1), MATERIALS.brass);
  const ring = solid(flatGear(RING, .08), MATERIALS.brass);
  ring.position.y = GEAR_Y;
  table.add(deck, inlay, createMarks(), ring);

  const base = solid(turned([
    [0, -.4], [1.44, -.4], [1.46, -.38], [1.46, -.33], [1.42, -.29], [1.36, -.27], [0, -.27],
  ]), MATERIALS.iron);

  deck.userData.outlined = base.userData.outlined = true; // in ink

  const pinion = new Group();
  const distance = RING.radius + PINION.radius;
  pinion.position.set(Math.cos(PINION_ANGLE) * distance, GEAR_Y, -Math.sin(PINION_ANGLE) * distance);
  const axle = solid(new CylinderGeometry(.045, .045, .15, 24), MATERIALS.iron);
  pinion.add(solid(flatGear(PINION, .08), MATERIALS.steel), axle);
  const dot = solid(new CylinderGeometry(.018, .018, .012, 16), MATERIALS.hot); // shows that it spins
  dot.position.set(PINION.radius * .6, .042, 0);
  pinion.add(dot);

  group.add(table, base, pinion);

  const meshes: { mesh: Mesh; plain: Material }[] = [];
  group.traverse(o => { if (o instanceof Mesh) meshes.push({ mesh: o, plain: o.material }); });
  let isInked = false;

  return {
    group,
    /** Meshes nobody sees, to build the ink shaders with. */
    inkProbes: () => meshes.map(({ mesh, plain }) => {
      const probe = mesh.clone();
      probe.material = inInk(plain);
      return probe;
    }),
    setInk(on: boolean) {
      if (on === isInked) return;
      isInked = on;
      for (const { mesh, plain } of meshes) mesh.material = on ? inInk(plain) : plain;
    },
    update({ open, splat, alien }: Pose, turn: number) {
      group.position.y = STAND_TOP - open * 9 - (splat + alien) * 7;
      group.visible = open < .6 && splat + alien < .7;
      table.rotation.y = turn;
      pinion.rotation.y = PINION_PHASE - turn * RING.teeth / PINION.teeth;
    },
  };
}
