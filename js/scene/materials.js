import * as THREE from 'three';

const materialCache = new Map();

function memo(key, factory) {
  if (!materialCache.has(key)) materialCache.set(key, factory());
  return materialCache.get(key);
}

/** 共享 PBR 材质库。需要独立动画参数的材质请自行 new，不要修改这里返回的实例。 */
export const Materials = Object.freeze({
  brass: () => memo('brass', () => new THREE.MeshStandardMaterial({ color: 0xc9a24c, metalness: 1, roughness: 0.3 })),
  copper: () => memo('copper', () => new THREE.MeshStandardMaterial({ color: 0xdb8a5e, metalness: 1, roughness: 0.26 })),
  steel: () => memo('steel', () => new THREE.MeshStandardMaterial({ color: 0xc3c8cf, metalness: 1, roughness: 0.32 })),
  blackPlastic: () => memo('blackPlastic', () => new THREE.MeshPhysicalMaterial({
    color: 0x16191e, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.5,
  })),
  porcelain: () => memo('porcelain', () => new THREE.MeshPhysicalMaterial({
    color: 0xbdb9b0, roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.2,
  })),
  boardPlastic: () => memo('boardPlastic', () => new THREE.MeshPhysicalMaterial({
    color: 0x26323f, roughness: 0.55, clearcoat: 0.2,
  })),
});

export function plastic(color) {
  return memo(`plastic-${color}`, () => new THREE.MeshPhysicalMaterial({
    color, roughness: 0.36, clearcoat: 0.45, clearcoatRoughness: 0.3,
  }));
}
