import * as THREE from 'three';
import { Materials, plastic } from './materials.js';

/** 创建带阴影的网格。 */
export function createMesh(geometry, material, { castShadow = true, receiveShadow = true } = {}) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

/**
 * 实验室常见的接线柱：六角螺母 + 黄铜螺杆 + 塑料旋帽。
 * @returns {{group: THREE.Group, anchor: THREE.Object3D}} anchor 为导线接入点
 */
export function createBindingPost(capColor) {
  const group = new THREE.Group();
  const nut = createMesh(new THREE.CylinderGeometry(0.1, 0.1, 0.06, 6), Materials.brass());
  nut.position.y = 0.03;
  const rod = createMesh(new THREE.CylinderGeometry(0.03, 0.03, 0.24, 16), Materials.brass());
  rod.position.y = 0.15;
  const cap = createMesh(new THREE.CylinderGeometry(0.1, 0.112, 0.15, 28), plastic(capColor));
  cap.position.y = 0.27;
  const capTop = createMesh(new THREE.CylinderGeometry(0.07, 0.1, 0.035, 28), plastic(capColor));
  capTop.position.y = 0.362;
  const anchor = new THREE.Object3D();
  anchor.position.y = 0.13;
  group.add(nut, rod, cap, capTop, anchor);
  return { group, anchor };
}

/** 释放对象树中的几何体（材质为共享实例，不在此释放）。 */
export function disposeGeometries(root) {
  root.traverse((node) => node.geometry?.dispose());
}

/** 径向渐变贴图，用于光晕/粒子。 */
export function createRadialTexture(innerColor = 'rgba(255,255,255,1)', outerColor = 'rgba(255,255,255,0)') {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d');
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, innerColor);
  gradient.addColorStop(1, outerColor);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** 在小平面上绘制符号（如 “+” “−”）。 */
export function createSymbolPlane(symbol, color, size = 0.16) {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const context = canvas.getContext('2d');
  context.fillStyle = color;
  context.font = 'bold 110px system-ui, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(symbol, 64, 70);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false });
  return new THREE.Mesh(new THREE.PlaneGeometry(size, size), material);
}

/** 自下而上遍历，找到带 userData.kind 的组件根节点。 */
export function findTaggedAncestor(object) {
  let node = object;
  while (node) {
    if (node.userData?.kind) return node;
    node = node.parent;
  }
  return null;
}

/** 判断对象及其所有父节点是否可见。 */
export function isChainVisible(object) {
  let node = object;
  while (node) {
    if (!node.visible) return false;
    node = node.parent;
  }
  return true;
}
