import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { findTaggedAncestor, isChainVisible } from './parts.js';

/**
 * 悬浮在 3D 元件上方的 HTML 标签（只用 textContent 写入，避免 XSS）。
 */
export function createSceneLabel(title) {
  const element = document.createElement('div');
  element.className = 'scene-label';
  const titleElement = document.createElement('span');
  titleElement.className = 'scene-label__title';
  titleElement.textContent = title;
  const subtitleElement = document.createElement('span');
  subtitleElement.className = 'scene-label__sub';
  element.append(titleElement, subtitleElement);
  const object = new CSS2DObject(element);
  object.center.set(0.5, 1);
  return {
    object,
    setSubtitle: (text) => { subtitleElement.textContent = text; },
    setVariant: (variant) => { element.dataset.variant = variant; },
    setHovered: (isHovered) => { element.classList.toggle('is-hovered', isHovered); },
  };
}

/** 屏幕坐标 → 可交互 3D 元件。 */
export class Picker {
  #raycaster = new THREE.Raycaster();
  #pointer = new THREE.Vector2();

  constructor(camera, domElement) {
    this.camera = camera;
    this.domElement = domElement;
  }

  /** @returns {THREE.Object3D | null} 带 userData.kind 的组件根节点 */
  pick(clientX, clientY, objects) {
    const rect = this.domElement.getBoundingClientRect();
    this.#pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.#raycaster.setFromCamera(this.#pointer, this.camera);
    const hits = this.#raycaster.intersectObjects(objects, true);
    for (const hit of hits) {
      if (!isChainVisible(hit.object.parent)) continue;
      const target = findTaggedAncestor(hit.object);
      if (target) return target;
    }
    return null;
  }
}
