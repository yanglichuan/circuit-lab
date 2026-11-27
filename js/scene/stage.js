import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';

const DEFAULT_CAMERA_POSITION = new THREE.Vector3(1.6, 7.2, 10.2);
const DEFAULT_TARGET = new THREE.Vector3(0.5, 0.3, 0.2);
const CAMERA_FOV = 38;
const VIEW_TWEEN_SECONDS = 0.9;
const BACKGROUND = 0x070d18;
const MAT_SIZE = Object.freeze({ width: 13, depth: 8.4, thickness: 0.06 });

function createMatTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = Math.round(2048 * (MAT_SIZE.depth / MAT_SIZE.width));
  const context = canvas.getContext('2d');
  context.fillStyle = '#0f2537';
  context.fillRect(0, 0, canvas.width, canvas.height);
  const cell = canvas.width / (MAT_SIZE.width * 5);
  for (let i = 0; i * cell <= canvas.width; i += 1) drawGridLine(context, i, cell, canvas, true);
  for (let i = 0; i * cell <= canvas.height; i += 1) drawGridLine(context, i, cell, canvas, false);
  context.strokeStyle = 'rgba(95,246,255,0.35)';
  context.lineWidth = 6;
  context.strokeRect(24, 24, canvas.width - 48, canvas.height - 48);
  context.fillStyle = 'rgba(160,230,255,0.28)';
  context.font = '600 34px "PingFang SC", system-ui, sans-serif';
  context.fillText('CIRCUIT LAB · 电学实验垫 · 注意用电安全', 480, canvas.height - 56);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function drawGridLine(context, index, cell, canvas, isVertical) {
  const isMajor = index % 5 === 0;
  context.strokeStyle = isMajor ? 'rgba(95,246,255,0.16)' : 'rgba(95,246,255,0.06)';
  context.lineWidth = isMajor ? 2.5 : 1.2;
  context.beginPath();
  const offset = index * cell;
  if (isVertical) { context.moveTo(offset, 0); context.lineTo(offset, canvas.height); }
  else { context.moveTo(0, offset); context.lineTo(canvas.width, offset); }
  context.stroke();
}

/**
 * three.js 舞台：渲染器、相机、轨道控制、灯光、实验台与后期（描边 + 辉光）。
 */
export class Stage {
  #viewTween = null;

  constructor(container) {
    this.container = container;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(BACKGROUND);
    this.scene.fog = new THREE.Fog(BACKGROUND, 20, 48);
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 120);
    this.camera.position.copy(DEFAULT_CAMERA_POSITION);
    this.renderer = this.#createRenderer();
    this.labelRenderer = this.#createLabelRenderer();
    this.controls = this.#createControls();
    this.#setupEnvironment();
    this.#setupLights();
    this.#setupTable();
    this.#setupComposer();
    this.resize();
    new ResizeObserver(() => this.resize()).observe(container);
  }

  get pixelScale() {
    const height = this.renderer.domElement.height;
    return height / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
  }

  setHighlighted(objects) {
    this.outlinePass.selectedObjects = objects;
  }

  resetView() {
    this.#viewTween = {
      elapsed: 0,
      fromPosition: this.camera.position.clone(),
      fromTarget: this.controls.target.clone(),
    };
  }

  resize() {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.labelRenderer.setSize(width, height);
  }

  render(dt) {
    this.#updateViewTween(dt);
    this.controls.update();
    this.composer.render();
    this.labelRenderer.render(this.scene, this.camera);
  }

  #createRenderer() {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.domElement.classList.add('webgl-canvas');
    this.container.appendChild(renderer.domElement);
    return renderer;
  }

  #createLabelRenderer() {
    const labelRenderer = new CSS2DRenderer();
    labelRenderer.domElement.classList.add('label-layer');
    this.container.appendChild(labelRenderer.domElement);
    return labelRenderer;
  }

  #createControls() {
    const controls = new OrbitControls(this.camera, this.renderer.domElement);
    controls.target.copy(DEFAULT_TARGET);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 4.5;
    controls.maxDistance = 20;
    controls.maxPolarAngle = THREE.MathUtils.degToRad(80);
    controls.screenSpacePanning = false;
    return controls;
  }

  #setupEnvironment() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.42;
    pmrem.dispose();
  }

  #setupLights() {
    const hemisphere = new THREE.HemisphereLight(0xbfd8ff, 0x0b1020, 0.4);
    const key = new THREE.DirectionalLight(0xfff4e6, 2.1);
    key.position.set(5, 10, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    Object.assign(key.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8, near: 1, far: 30 });
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    const rim = new THREE.DirectionalLight(0x5ff6ff, 0.7);
    rim.position.set(-6, 4, -6);
    this.scene.add(hemisphere, key, rim);
  }

  #setupTable() {
    const mat = new THREE.Mesh(
      new THREE.BoxGeometry(MAT_SIZE.width, MAT_SIZE.thickness, MAT_SIZE.depth),
      new THREE.MeshStandardMaterial({ map: createMatTexture(), roughness: 0.88, metalness: 0 }),
    );
    mat.position.y = -MAT_SIZE.thickness / 2;
    mat.receiveShadow = true;
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(120, 120),
      new THREE.MeshStandardMaterial({ color: BACKGROUND, roughness: 1 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -MAT_SIZE.thickness - 0.002;
    floor.receiveShadow = true;
    const grid = new THREE.GridHelper(120, 120, 0x17344d, 0x0e2234);
    grid.position.y = -MAT_SIZE.thickness;
    this.scene.add(floor, grid, mat);
  }

  #setupComposer() {
    const size = new THREE.Vector2(1, 1);
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.outlinePass = new OutlinePass(size, this.scene, this.camera);
    Object.assign(this.outlinePass, { edgeStrength: 4, edgeGlow: 0.5, edgeThickness: 1.6, pulsePeriod: 2.4 });
    this.outlinePass.visibleEdgeColor.set(0x5ff6ff);
    this.outlinePass.hiddenEdgeColor.set(0x1b5f73);
    this.composer.addPass(this.outlinePass);
    this.composer.addPass(new UnrealBloomPass(size, 0.75, 0.5, 1.0));
    this.composer.addPass(new OutputPass());
  }

  #updateViewTween(dt) {
    if (!this.#viewTween) return;
    const tween = this.#viewTween;
    tween.elapsed += dt;
    const t = Math.min(1, tween.elapsed / VIEW_TWEEN_SECONDS);
    const eased = 1 - (1 - t) ** 3;
    this.camera.position.lerpVectors(tween.fromPosition, DEFAULT_CAMERA_POSITION, eased);
    this.controls.target.lerpVectors(tween.fromTarget, DEFAULT_TARGET, eased);
    if (t >= 1) this.#viewTween = null;
  }
}
