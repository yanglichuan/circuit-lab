import * as THREE from 'three';

const VERTEX_SHADER = /* glsl */ `
  attribute float alpha;
  attribute float size;
  varying float vAlpha;
  uniform float uPixelScale;
  void main() {
    vAlpha = alpha;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * uPixelScale / -mvPosition.z;
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    float distanceToCenter = length(gl_PointCoord - 0.5);
    if (distanceToCenter > 0.5) discard;
    float alpha = smoothstep(0.5, 0.0, distanceToCenter) * vAlpha;
    gl_FragColor = vec4(uColor, alpha);
  }
`;

/** 轻量 CPU 粒子系统（火花 / 烟雾）。 */
class ParticleSystem {
  #max;
  #cursor = 0;
  #config;
  #velocities;
  #life;
  #maxLife;
  #baseSize;
  #geometry = new THREE.BufferGeometry();
  #material;

  constructor({ maxCount, color, blending, gravity, drag, growth, maxAlpha }) {
    this.#max = maxCount;
    this.#config = { gravity, drag, growth, maxAlpha };
    this.#velocities = new Float32Array(maxCount * 3);
    this.#life = new Float32Array(maxCount);
    this.#maxLife = new Float32Array(maxCount).fill(1);
    this.#baseSize = new Float32Array(maxCount);
    this.#geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(maxCount * 3), 3));
    this.#geometry.setAttribute('alpha', new THREE.BufferAttribute(new Float32Array(maxCount), 1));
    this.#geometry.setAttribute('size', new THREE.BufferAttribute(new Float32Array(maxCount), 1));
    this.#material = new THREE.ShaderMaterial({
      uniforms: { uColor: { value: color }, uPixelScale: { value: 600 } },
      vertexShader: VERTEX_SHADER, fragmentShader: FRAGMENT_SHADER,
      transparent: true, depthWrite: false, blending,
    });
    this.points = new THREE.Points(this.#geometry, this.#material);
    this.points.frustumCulled = false;
  }

  setPixelScale(pixelScale) { this.#material.uniforms.uPixelScale.value = pixelScale; }

  emit(origin, count, { speed = 1, upward = 0, life = [0.4, 0.9], size = [0.05, 0.1] } = {}) {
    const positions = this.#geometry.attributes.position.array;
    for (let n = 0; n < count; n += 1) {
      const i = this.#cursor;
      this.#cursor = (this.#cursor + 1) % this.#max;
      positions.set([origin.x, origin.y, origin.z], i * 3);
      const direction = new THREE.Vector3().randomDirection().multiplyScalar(speed * (0.4 + Math.random() * 0.6));
      this.#velocities.set([direction.x, direction.y + upward, direction.z], i * 3);
      this.#maxLife[i] = THREE.MathUtils.randFloat(life[0], life[1]);
      this.#life[i] = this.#maxLife[i];
      this.#baseSize[i] = THREE.MathUtils.randFloat(size[0], size[1]);
    }
  }

  update(dt) {
    const { position, alpha, size } = this.#geometry.attributes;
    const { gravity, drag, growth, maxAlpha } = this.#config;
    const damping = Math.exp(-drag * dt);
    for (let i = 0; i < this.#max; i += 1) {
      if (this.#life[i] <= 0) { alpha.array[i] = 0; continue; }
      this.#life[i] -= dt;
      const ratio = Math.max(0, this.#life[i] / this.#maxLife[i]);
      this.#velocities[i * 3 + 1] -= gravity * dt;
      for (let axis = 0; axis < 3; axis += 1) {
        this.#velocities[i * 3 + axis] *= damping;
        position.array[i * 3 + axis] += this.#velocities[i * 3 + axis] * dt;
      }
      alpha.array[i] = ratio * maxAlpha;
      size.array[i] = this.#baseSize[i] * (1 + (1 - ratio) * growth);
    }
    position.needsUpdate = true;
    alpha.needsUpdate = true;
    size.needsUpdate = true;
  }
}

/** 场景特效：开关火花、灯丝烧断闪烟、电池过热冒烟。 */
export class Effects {
  #sparks = new ParticleSystem({
    maxCount: 240, color: new THREE.Color(1, 0.72, 0.32).multiplyScalar(4),
    blending: THREE.AdditiveBlending, gravity: 6, drag: 1.5, growth: 0, maxAlpha: 1,
  });

  #smoke = new ParticleSystem({
    maxCount: 160, color: new THREE.Color(0.62, 0.64, 0.68),
    blending: THREE.NormalBlending, gravity: -0.35, drag: 1.2, growth: 3.5, maxAlpha: 0.38,
  });

  constructor(scene) {
    scene.add(this.#sparks.points, this.#smoke.points);
  }

  setPixelScale(pixelScale) {
    this.#sparks.setPixelScale(pixelScale);
    this.#smoke.setPixelScale(pixelScale);
  }

  emitSparks(position, count = 26) {
    this.#sparks.emit(position, count, { speed: 2.6, upward: 1.2, life: [0.15, 0.45], size: [0.03, 0.06] });
  }

  emitSmoke(position, count = 10) {
    this.#smoke.emit(position, count, { speed: 0.25, upward: 0.4, life: [1.2, 2.4], size: [0.18, 0.3] });
  }

  update(dt) {
    this.#sparks.update(dt);
    this.#smoke.update(dt);
  }
}
