import * as THREE from 'three';
import { Materials } from './materials.js';
import { createMesh, disposeGeometries } from './parts.js';

const WIRE_RADIUS = 0.042;
const HIT_RADIUS = 0.16;
const GAP_START = 0.46;
const GAP_END = 0.54;
const BEAD_SPACING = 0.34;
const BASE_FLOW_SPEED = 0.6;
const FLOW_SPEED_PER_AMP = 2.4;
const MAX_FLOW_SPEED = 9;
const CURRENT_COLOR = new THREE.Color(0x5ff6ff).multiplyScalar(2.2);
const ELECTRON_COLOR = new THREE.Color(0x9eb8ff).multiplyScalar(3.2);
const UP = new THREE.Vector3(0, 1, 0);

function buildWirePath(start, end, { bulge, restHeight }) {
  const direction = new THREE.Vector3(end.x - start.x, 0, end.z - start.z).normalize();
  const offset = bulge.clone().multiplyScalar(0.8);
  const p1 = start.clone().addScaledVector(direction, 0.18).setY(start.y + 0.06);
  const p2 = start.clone().lerp(end, 0.3).add(offset).setY(restHeight);
  const p3 = start.clone().lerp(end, 0.7).add(offset).setY(restHeight);
  const p4 = end.clone().addScaledVector(direction, -0.18).setY(end.y + 0.06);
  return new THREE.CatmullRomCurve3([start, p1, p2, p3, p4, end], false, 'centripetal');
}

function sampleSubCurve(curve, fromT, toT, samples = 40) {
  const points = [];
  for (let i = 0; i <= samples; i += 1) points.push(curve.getPointAt(fromT + (i / samples) * (toT - fromT)));
  return new THREE.CatmullRomCurve3(points);
}

function orientAlong(object, position, tangent) {
  object.position.copy(position);
  object.quaternion.setFromUnitVectors(UP, tangent.clone().normalize());
}

/**
 * 一根带绝缘皮的导线。可被剪断（中间出现缺口与裸露铜芯），有电流时显示流动的光点。
 */
export class Wire {
  #options;
  #material;
  #beadMaterial = new THREE.MeshBasicMaterial({ color: CURRENT_COLOR, toneMapped: false });
  #hitMaterial = new THREE.MeshBasicMaterial({ visible: false });
  #isBroken = false;
  #needsRebuild = true;
  #positionKey = '';
  #current = 0;
  #phase = 0;
  #curve = null;
  #beads = null;

  /**
   * @param {{id: string, kind?: string, color: number, startAnchor: THREE.Object3D, endAnchor: THREE.Object3D,
   *   bulge?: THREE.Vector3, restHeight?: number}} options
   */
  constructor(options) {
    this.#options = { kind: 'wire', bulge: new THREE.Vector3(), restHeight: WIRE_RADIUS, ...options };
    this.#material = new THREE.MeshPhysicalMaterial({
      color: options.color, roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.25,
    });
    this.group = new THREE.Group();
    this.group.userData = { kind: this.#options.kind, wireId: options.id };
  }

  get id() { return this.#options.id; }

  setBroken(isBroken) {
    if (isBroken === this.#isBroken) return;
    this.#isBroken = isBroken;
    this.#needsRebuild = true;
  }

  setCurrent(current) { this.#current = current; }

  setVisible(isVisible) { this.group.visible = isVisible; }

  update(dt, isElectronMode) {
    if (!this.group.visible) return;
    this.#syncGeometry();
    this.#updateBeads(dt, isElectronMode);
  }

  #syncGeometry() {
    const start = this.#options.startAnchor.getWorldPosition(new THREE.Vector3());
    const end = this.#options.endAnchor.getWorldPosition(new THREE.Vector3());
    const key = [start, end].map((v) => v.toArray().map((n) => n.toFixed(3)).join(',')).join('|');
    if (key === this.#positionKey && !this.#needsRebuild) return;
    this.#positionKey = key;
    this.#needsRebuild = false;
    this.#rebuild(start, end);
  }

  #rebuild(start, end) {
    disposeGeometries(this.group);
    this.group.clear();
    this.#curve = buildWirePath(start, end, this.#options);
    const segments = this.#isBroken ? [[0, GAP_START], [GAP_END, 1]] : [[0, 1]];
    segments.forEach(([from, to]) => this.#addTube(sampleSubCurve(this.#curve, from, to), to - from));
    if (this.#isBroken) this.#addCopperTips();
    this.#addEndFittings();
    this.#addBeads();
  }

  #addTube(curve, span) {
    const segments = Math.max(24, Math.round(span * 140));
    this.group.add(createMesh(new THREE.TubeGeometry(curve, segments, WIRE_RADIUS, 12), this.#material));
    const hit = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.round(segments / 3), HIT_RADIUS, 6), this.#hitMaterial);
    this.group.add(hit);
  }

  #addCopperTips() {
    [[GAP_START, 1], [GAP_END, -1]].forEach(([t, sign]) => {
      const tangent = this.#curve.getTangentAt(t).multiplyScalar(sign);
      const position = this.#curve.getPointAt(t).addScaledVector(tangent, 0.035);
      const tip = createMesh(new THREE.CylinderGeometry(0.024, 0.024, 0.07, 10), Materials.copper());
      orientAlong(tip, position, tangent);
      this.group.add(tip);
    });
  }

  #addEndFittings() {
    [0, 1].forEach((t) => {
      const lug = createMesh(new THREE.TorusGeometry(0.055, 0.016, 8, 20), Materials.brass());
      lug.rotation.x = Math.PI / 2;
      lug.position.copy(this.#curve.getPointAt(t));
      const sleeveT = t === 0 ? 0.045 : 0.955;
      const sleeve = createMesh(new THREE.CylinderGeometry(0.06, 0.06, 0.16, 14), this.#material);
      orientAlong(sleeve, this.#curve.getPointAt(sleeveT), this.#curve.getTangentAt(sleeveT));
      this.group.add(lug, sleeve);
    });
  }

  #addBeads() {
    const count = Math.max(4, Math.floor(this.#curve.getLength() / BEAD_SPACING));
    this.#beads = new THREE.InstancedMesh(new THREE.SphereGeometry(0.058, 12, 8), this.#beadMaterial, count);
    this.#beads.frustumCulled = false;
    this.group.add(this.#beads);
  }

  #updateBeads(dt, isElectronMode) {
    const isFlowing = this.#current > 0 && !this.#isBroken;
    this.#beads.visible = isFlowing;
    if (!isFlowing) return;
    const speed = Math.min(MAX_FLOW_SPEED, BASE_FLOW_SPEED + this.#current * FLOW_SPEED_PER_AMP);
    this.#phase += (dt * speed * (isElectronMode ? -1 : 1)) / this.#curve.getLength();
    this.#beadMaterial.color.copy(isElectronMode ? ELECTRON_COLOR : CURRENT_COLOR);
    const scale = 0.85 + Math.min(this.#current, 3) * 0.12;
    const matrix = new THREE.Matrix4();
    const scaleVector = new THREE.Vector3(scale, scale, scale);
    const identity = new THREE.Quaternion();
    for (let i = 0; i < this.#beads.count; i += 1) {
      const u = (((i / this.#beads.count + this.#phase) % 1) + 1) % 1;
      matrix.compose(this.#curve.getPointAt(u), identity, scaleVector);
      this.#beads.setMatrixAt(i, matrix);
    }
    this.#beads.instanceMatrix.needsUpdate = true;
  }
}
