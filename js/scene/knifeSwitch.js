import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Materials } from './materials.js';
import { createBindingPost, createMesh } from './parts.js';

const BASE = Object.freeze({ width: 2.3, height: 0.22, depth: 0.95 });
const HINGE_X = -0.55;
const CLIP_X = 0.74;
const PIVOT_HEIGHT = BASE.height + 0.22;
const BLADE_LENGTH = 1.45;
const OPEN_ANGLE = 1.1;
const SPRING_STIFFNESS = 170;
const SPRING_DAMPING = 17;
const CONTACT_ANGLE = 0.02;
const CONTACT_BOUNCE = 0.25;
const POST_COLOR = 0x2b2f36;

function createBase() {
  const base = createMesh(new RoundedBoxGeometry(BASE.width, BASE.height, BASE.depth, 4, 0.06), Materials.porcelain());
  base.position.y = BASE.height / 2;
  return base;
}

function createStrip(fromX, toX) {
  const strip = createMesh(new THREE.BoxGeometry(Math.abs(toX - fromX), 0.014, 0.13), Materials.copper());
  strip.position.set((fromX + toX) / 2, BASE.height + 0.007, 0);
  return strip;
}

function createPlatePair(x, width, height, gap) {
  const group = new THREE.Group();
  [-1, 1].forEach((side) => {
    const plate = createMesh(new THREE.BoxGeometry(width, height, 0.035), Materials.copper());
    plate.position.set(x, BASE.height + height / 2, side * gap);
    group.add(plate);
  });
  return group;
}

function createHingePin() {
  const pin = createMesh(new THREE.CylinderGeometry(0.026, 0.026, 0.2, 16), Materials.steel());
  pin.rotation.x = Math.PI / 2;
  pin.position.set(HINGE_X, PIVOT_HEIGHT, 0);
  return pin;
}

function createBladeAssembly() {
  const pivot = new THREE.Group();
  pivot.position.set(HINGE_X, PIVOT_HEIGHT, 0);
  const blade = createMesh(new THREE.BoxGeometry(BLADE_LENGTH, 0.15, 0.045), Materials.copper());
  blade.position.x = BLADE_LENGTH / 2;
  const block = createMesh(new THREE.BoxGeometry(0.13, 0.1, 0.13), Materials.blackPlastic());
  block.position.set(BLADE_LENGTH - 0.03, 0.12, 0);
  const handle = createMesh(new THREE.CylinderGeometry(0.055, 0.07, 0.42, 24), Materials.blackPlastic());
  handle.position.set(BLADE_LENGTH - 0.03, 0.38, 0);
  const knob = createMesh(new THREE.SphereGeometry(0.075, 24, 16), Materials.blackPlastic());
  knob.position.set(BLADE_LENGTH - 0.03, 0.6, 0);
  pivot.add(blade, block, handle, knob);
  return pivot;
}

/**
 * 单刀闸刀开关（瓷底座）。闸刀采用弹簧阻尼动画，合上瞬间会触发 onContact（用于火花）。
 */
export class KnifeSwitch {
  /** @type {(() => void) | null} */
  onContact = null;
  #angle = OPEN_ANGLE;
  #velocity = 0;
  #targetAngle = OPEN_ANGLE;
  #pivot = createBladeAssembly();
  #leftPost = createBindingPost(POST_COLOR);
  #rightPost = createBindingPost(POST_COLOR);

  constructor() {
    this.group = new THREE.Group();
    this.group.userData.kind = 'switch';
    this.#leftPost.group.position.set(-0.96, BASE.height, 0);
    this.#rightPost.group.position.set(0.99, BASE.height, 0);
    this.group.add(
      createBase(),
      createStrip(-0.96, HINGE_X),
      createStrip(CLIP_X, 0.99),
      createPlatePair(HINGE_X, 0.24, 0.34, 0.06),
      createPlatePair(CLIP_X, 0.22, 0.3, 0.05),
      createHingePin(),
      this.#pivot,
      this.#leftPost.group,
      this.#rightPost.group,
    );
    this.#pivot.rotation.z = this.#angle;
  }

  get leftAnchor() { return this.#leftPost.anchor; }

  get rightAnchor() { return this.#rightPost.anchor; }

  setClosed(isClosed) {
    this.#targetAngle = isClosed ? 0 : OPEN_ANGLE;
  }

  update(dt) {
    const previous = this.#angle;
    const acceleration = (this.#targetAngle - this.#angle) * SPRING_STIFFNESS - this.#velocity * SPRING_DAMPING;
    this.#velocity += acceleration * dt;
    this.#angle += this.#velocity * dt;
    if (this.#angle < 0) {
      this.#angle = 0;
      this.#velocity = -this.#velocity * CONTACT_BOUNCE;
    }
    if (previous > CONTACT_ANGLE && this.#angle <= CONTACT_ANGLE) this.onContact?.();
    this.#pivot.rotation.z = this.#angle;
  }

  getContactWorldPosition() {
    return this.group.localToWorld(new THREE.Vector3(CLIP_X, PIVOT_HEIGHT + 0.08, 0));
  }
}
