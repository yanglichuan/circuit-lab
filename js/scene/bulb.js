import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Materials } from './materials.js';
import { createBindingPost, createMesh, createRadialTexture } from './parts.js';

const BASE_HEIGHT = 0.2;
const SOCKET_HEIGHT = 0.22;
const BULB_ORIGIN_Y = 0.5;
const COIL_Y = 0.46;
const COIL_HALF_WIDTH = 0.075;
const COIL_RADIUS = 0.02;
const COIL_TURNS = 11;
const COIL_SEGMENTS = [[0, 0.42], [0.42, 0.58], [0.58, 1]];
const FLASH_DURATION = 0.22;
const FLASH_BRIGHTNESS = 3.2;
const LIGHT_INTENSITY_SCALE = 3.2;
const POST_COLOR = 0x2b2f36;
const GLASS_OPACITY = 0.3;
const BURNT_GLASS_OPACITY = 0.55;
const DIM_FILAMENT = new THREE.Color(0xff5a14);
const HOT_FILAMENT = new THREE.Color(0xfff0d0);

function createBasePlate() {
  const plate = createMesh(new RoundedBoxGeometry(1.5, BASE_HEIGHT, 1.05, 3, 0.06), Materials.boardPlastic());
  plate.position.y = BASE_HEIGHT / 2;
  return plate;
}

function createSocket() {
  const socket = new THREE.Group();
  const body = createMesh(new THREE.CylinderGeometry(0.2, 0.24, SOCKET_HEIGHT, 32), Materials.blackPlastic());
  body.position.y = BASE_HEIGHT + SOCKET_HEIGHT / 2;
  const ring = createMesh(new THREE.TorusGeometry(0.17, 0.025, 10, 32), Materials.brass());
  ring.rotation.x = Math.PI / 2;
  ring.position.y = BASE_HEIGHT + SOCKET_HEIGHT;
  socket.add(body, ring);
  [-1, 1].forEach((side) => {
    const strip = createMesh(new THREE.BoxGeometry(0.34, 0.012, 0.1), Materials.copper());
    strip.position.set(side * 0.36, BASE_HEIGHT + 0.006, 0.18);
    strip.rotation.y = side * 0.5;
    socket.add(strip);
  });
  return socket;
}

function createScrewBase() {
  const points = [new THREE.Vector2(0, -0.25), new THREE.Vector2(0.045, -0.245), new THREE.Vector2(0.09, -0.225)];
  for (let i = 0; i <= 40; i += 1) {
    const y = -0.22 + (i / 40) * 0.24;
    points.push(new THREE.Vector2(0.118 + 0.012 * Math.sin((i / 40) * Math.PI * 10), y));
  }
  return createMesh(new THREE.LatheGeometry(points, 40), Materials.brass());
}

function createGlassProfile() {
  const points = [
    new THREE.Vector2(0.115, 0), new THREE.Vector2(0.12, 0.06),
    new THREE.Vector2(0.14, 0.13), new THREE.Vector2(0.16, 0.19),
  ];
  const center = 0.46;
  const radius = 0.3;
  const startAngle = -0.96;
  for (let i = 0; i <= 20; i += 1) {
    const angle = startAngle + (i / 20) * (Math.PI / 2 - startAngle);
    points.push(new THREE.Vector2(Math.max(Math.cos(angle) * radius, 0.0001), center + Math.sin(angle) * radius));
  }
  return points;
}

function createGlassMaterial() {
  return new THREE.MeshPhysicalMaterial({
    color: 0xeaf6ff, metalness: 0, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05,
    envMapIntensity: 2.2, transparent: true, opacity: GLASS_OPACITY, depthWrite: false,
    emissive: 0xffc27a, emissiveIntensity: 0, side: THREE.DoubleSide,
  });
}

function createCoilGeometry(fromT, toT) {
  const points = [];
  const samples = Math.max(8, Math.round((toT - fromT) * 160));
  for (let i = 0; i <= samples; i += 1) {
    const t = fromT + (i / samples) * (toT - fromT);
    const angle = t * COIL_TURNS * Math.PI * 2;
    points.push(new THREE.Vector3(
      -COIL_HALF_WIDTH + 2 * COIL_HALF_WIDTH * t,
      COIL_Y + Math.cos(angle) * COIL_RADIUS,
      Math.sin(angle) * COIL_RADIUS,
    ));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), samples * 2, 0.006, 6);
}

function createSupports(glassMaterial) {
  const group = new THREE.Group();
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.07, 0.16, 20), glassMaterial);
  stem.position.y = 0.08;
  group.add(stem);
  [-1, 1].forEach((side) => {
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, COIL_Y - 0.05, 6), Materials.steel());
    wire.position.set(side * COIL_HALF_WIDTH, 0.05 + (COIL_Y - 0.05) / 2, 0);
    group.add(wire);
  });
  return group;
}

function createHalo() {
  const material = new THREE.SpriteMaterial({
    map: createRadialTexture('rgba(255,214,150,1)', 'rgba(255,170,80,0)'),
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false, transparent: true, opacity: 0,
  });
  const halo = new THREE.Sprite(material);
  halo.position.y = COIL_Y;
  halo.renderOrder = 10;
  return halo;
}

/**
 * 小灯泡 + 灯座。亮度带有灯丝热惯性；过压时闪烁，烧断时闪光后熄灭且灯丝断开。
 */
export class BulbAssembly {
  #targetBrightness = 0;
  #brightness = 0;
  #isBurnt = false;
  #isOverdriven = false;
  #flashTime = 0;
  #time = 0;
  #bulb = new THREE.Group();
  #glassMaterial = createGlassMaterial();
  #filamentMaterial = new THREE.MeshStandardMaterial({ color: 0x2a2018, emissive: 0xffb46b, emissiveIntensity: 0, roughness: 0.6 });
  #coilBreak;
  #light = new THREE.PointLight(0xffc27a, 0, 0, 1.6);
  #halo = createHalo();
  #leftPost = createBindingPost(POST_COLOR);
  #rightPost = createBindingPost(POST_COLOR);

  constructor() {
    this.group = new THREE.Group();
    this.group.userData.kind = 'bulb';
    this.#leftPost.group.position.set(-0.55, BASE_HEIGHT, 0.28);
    this.#rightPost.group.position.set(0.55, BASE_HEIGHT, 0.28);
    this.group.add(createBasePlate(), createSocket(), this.#leftPost.group, this.#rightPost.group, this.#bulb);
    this.#buildBulb();
  }

  get leftAnchor() { return this.#leftPost.anchor; }

  get rightAnchor() { return this.#rightPost.anchor; }

  setTargetBrightness(value) { this.#targetBrightness = Math.max(0, value); }

  setOverdriven(isOverdriven) { this.#isOverdriven = isOverdriven; }

  setBurnt(isBurnt) {
    if (isBurnt === this.#isBurnt) return;
    this.#isBurnt = isBurnt;
    this.#coilBreak.visible = !isBurnt;
    if (isBurnt) this.#flashTime = FLASH_DURATION;
    else this.#bulb.scale.setScalar(0.6);
    this.#glassMaterial.color.set(isBurnt ? 0x6f6458 : 0xeaf6ff);
    this.#glassMaterial.opacity = isBurnt ? BURNT_GLASS_OPACITY : GLASS_OPACITY;
    this.#glassMaterial.roughness = isBurnt ? 0.3 : 0.05;
  }

  getGlassWorldPosition() {
    return this.#bulb.localToWorld(new THREE.Vector3(0, COIL_Y, 0));
  }

  update(dt) {
    this.#time += dt;
    const scale = this.#bulb.scale.x + (1 - this.#bulb.scale.x) * Math.min(1, dt * 8);
    this.#bulb.scale.setScalar(scale);
    this.#applyBrightness(this.#computeBrightness(dt));
  }

  #buildBulb() {
    this.#bulb.position.y = BULB_ORIGIN_Y;
    const glass = new THREE.Mesh(new THREE.LatheGeometry(createGlassProfile(), 56), this.#glassMaterial);
    this.#bulb.add(createScrewBase(), glass, createSupports(this.#glassMaterial), this.#light, this.#halo);
    const coils = COIL_SEGMENTS.map(([from, to]) => new THREE.Mesh(createCoilGeometry(from, to), this.#filamentMaterial));
    this.#coilBreak = coils[1];
    this.#light.position.y = COIL_Y;
    this.#bulb.add(...coils);
  }

  #computeBrightness(dt) {
    if (this.#flashTime > 0) {
      this.#flashTime -= dt;
      if (this.#flashTime <= 0) this.#brightness = 0;
      return FLASH_BRIGHTNESS;
    }
    const flicker = this.#isOverdriven
      ? 1 + 0.22 * Math.sin(this.#time * 37) * Math.sin(this.#time * 13.7)
      : 1;
    const target = this.#isBurnt ? 0 : this.#targetBrightness * flicker;
    const rate = target > this.#brightness ? 9 : 5;
    this.#brightness += (target - this.#brightness) * Math.min(1, dt * rate);
    return this.#brightness;
  }

  #applyBrightness(brightness) {
    const glow = Math.min(brightness, 1);
    this.#filamentMaterial.emissive.copy(DIM_FILAMENT).lerp(HOT_FILAMENT, glow);
    this.#filamentMaterial.emissiveIntensity = brightness * 9 + brightness * brightness * 4;
    this.#light.intensity = brightness * LIGHT_INTENSITY_SCALE;
    this.#glassMaterial.emissiveIntensity = brightness * 0.35;
    this.#halo.material.opacity = Math.min(1, brightness) * 0.85;
    this.#halo.scale.setScalar(0.35 + brightness * 1.1);
  }
}
