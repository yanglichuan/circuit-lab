import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Materials } from './materials.js';
import { createBindingPost, createMesh, createSymbolPlane, disposeGeometries } from './parts.js';

const MODULE_LENGTH = 1.25;
const HOLDER_WIDTH = 0.66;
const HOLDER_HEIGHT = 0.36;
const WALL = 0.05;
const CELL_RADIUS = 0.22;
const CELL_LENGTH = 0.92;
const CELL_CENTER_Y = 0.06 + CELL_RADIUS + 0.01;
const CELL_OFFSET_X = -0.04;
const TAB_GAP = 0.3;
const DROP_HEIGHT = 1.6;
const DROP_RATE = 9;
const POSITIVE_COLOR = 0xd8312f;
const NEGATIVE_COLOR = 0x1d1f24;

/** 单节干电池标签贴图：沿电池轴向绘制（画布 y 轴 = 电池轴向，顶部为正极）。 */
function createCellLabelTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const context = canvas.getContext('2d');
  const body = context.createLinearGradient(0, 0, 512, 0);
  body.addColorStop(0, '#0d4a35');
  body.addColorStop(0.5, '#1b8a5a');
  body.addColorStop(1, '#0d4a35');
  context.fillStyle = body;
  context.fillRect(0, 0, 512, 512);
  context.fillStyle = '#d9a821';
  context.fillRect(0, 0, 512, 78);
  context.fillStyle = '#101214';
  context.fillRect(0, 440, 512, 72);
  drawCellText(context);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function drawCellText(context) {
  context.save();
  context.translate(256, 256);
  context.rotate(Math.PI / 2);
  context.textAlign = 'center';
  context.fillStyle = '#ffffff';
  context.font = 'bold 92px system-ui, sans-serif';
  context.fillText('1.5V', 0, 30);
  context.font = 'bold 38px "PingFang SC", system-ui, sans-serif';
  context.fillStyle = '#f5e7b0';
  context.fillText('干电池 · LAB CELL', 0, -60);
  context.font = 'bold 70px system-ui, sans-serif';
  context.fillStyle = '#ffffff';
  context.fillText('+', -170, 26);
  context.restore();
}

function createHolderTray() {
  const tray = new THREE.Group();
  const material = Materials.blackPlastic();
  const innerLength = MODULE_LENGTH - 0.04;
  const bottom = createMesh(new THREE.BoxGeometry(innerLength, 0.06, HOLDER_WIDTH), material);
  bottom.position.y = 0.03;
  tray.add(bottom);
  [-1, 1].forEach((side) => {
    const wall = createMesh(new THREE.BoxGeometry(innerLength, HOLDER_HEIGHT, WALL), material);
    wall.position.set(0, HOLDER_HEIGHT / 2, side * (HOLDER_WIDTH / 2 - WALL / 2));
    const end = createMesh(new THREE.BoxGeometry(0.06, HOLDER_HEIGHT, HOLDER_WIDTH), material);
    end.position.set(side * (innerLength / 2 - 0.03), HOLDER_HEIGHT / 2, 0);
    tray.add(wall, end);
  });
  return tray;
}

function createCell(cellMaterial) {
  const cell = new THREE.Group();
  const capMaterial = Materials.steel();
  const body = createMesh(
    new THREE.CylinderGeometry(CELL_RADIUS, CELL_RADIUS, CELL_LENGTH, 48),
    [cellMaterial, capMaterial, capMaterial],
  );
  body.rotation.z = Math.PI / 2;
  const nub = createMesh(new THREE.CylinderGeometry(0.075, 0.075, 0.06, 24), capMaterial);
  nub.rotation.z = Math.PI / 2;
  nub.position.x = -CELL_LENGTH / 2 - 0.03;
  cell.add(body, nub);
  cell.position.set(CELL_OFFSET_X, CELL_CENTER_Y, 0);
  return cell;
}

function createSpring() {
  const points = [];
  const startX = CELL_OFFSET_X + CELL_LENGTH / 2;
  const endX = MODULE_LENGTH / 2 - 0.07;
  const turns = 6;
  for (let i = 0; i <= 120; i += 1) {
    const t = i / 120;
    const angle = t * turns * Math.PI * 2;
    points.push(new THREE.Vector3(startX + (endX - startX) * t, Math.cos(angle) * 0.12, Math.sin(angle) * 0.12));
  }
  const spring = createMesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 240, 0.012, 6), Materials.steel());
  spring.position.y = CELL_CENTER_Y;
  return spring;
}

function createCellModule(cellMaterial) {
  const module = new THREE.Group();
  const plate = createMesh(new THREE.BoxGeometry(0.02, 0.24, 0.24), Materials.steel());
  plate.position.set(-MODULE_LENGTH / 2 + 0.075, CELL_CENTER_Y, 0);
  module.add(createHolderTray(), createCell(cellMaterial), createSpring(), plate);
  return module;
}

function createPostTab(post, symbol, symbolColor) {
  const tab = new THREE.Group();
  const block = createMesh(new RoundedBoxGeometry(0.44, 0.2, 0.56, 3, 0.05), Materials.blackPlastic());
  block.position.y = 0.1;
  post.group.position.y = 0.2;
  const sign = createSymbolPlane(symbol, symbolColor, 0.18);
  sign.position.set(0, 0.1, 0.281);
  tab.add(block, post.group, sign);
  return tab;
}

/**
 * 可拼接的单节电池盒组（串联）。正极接线柱在最左端，负极在最右端。
 */
export class BatteryPack {
  #modules = [];
  #cellMaterial;
  #positive = createBindingPost(POSITIVE_COLOR);
  #negative = createBindingPost(NEGATIVE_COLOR);
  #positiveTab;
  #negativeTab;

  constructor() {
    this.group = new THREE.Group();
    this.group.userData.kind = 'battery';
    this.#cellMaterial = new THREE.MeshStandardMaterial({
      map: createCellLabelTexture(), metalness: 0.15, roughness: 0.34, emissive: 0x000000,
    });
    this.#positiveTab = createPostTab(this.#positive, '+', '#ff5a4f');
    this.#negativeTab = createPostTab(this.#negative, '−', '#d7dde6');
    this.group.add(this.#positiveTab, this.#negativeTab);
  }

  get positiveAnchor() { return this.#positive.anchor; }

  get negativeAnchor() { return this.#negative.anchor; }

  setCellCount(count) {
    while (this.#modules.length < count) this.#addModule();
    while (this.#modules.length > count) this.#removeModule();
    this.#layout();
  }

  /** @param {number} heat 0~1，短路发热程度 */
  setHeat(heat) {
    this.#cellMaterial.emissive.setRGB(heat * 0.75, heat * 0.12, 0);
  }

  update(dt) {
    const blend = Math.min(1, dt * DROP_RATE);
    this.#modules.forEach((module) => {
      module.position.y -= module.position.y * blend;
      if (module.position.y < 0.001) module.position.y = 0;
    });
  }

  #addModule() {
    const module = createCellModule(this.#cellMaterial);
    module.position.y = DROP_HEIGHT;
    this.#modules.push(module);
    this.group.add(module);
  }

  #removeModule() {
    const module = this.#modules.pop();
    this.group.remove(module);
    disposeGeometries(module);
  }

  #layout() {
    const totalLength = this.#modules.length * MODULE_LENGTH;
    const startX = -totalLength / 2 + MODULE_LENGTH / 2;
    this.#modules.forEach((module, index) => { module.position.x = startX + index * MODULE_LENGTH; });
    this.#positiveTab.position.x = -totalLength / 2 - TAB_GAP;
    this.#negativeTab.position.x = totalLength / 2 + TAB_GAP;
  }
}
