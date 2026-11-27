import * as THREE from 'three';
import { BULB_RATED_CURRENT, BULB_RATED_VOLTAGE, CircuitStatus } from '../circuit/circuitModel.js';
import { BatteryPack } from './battery.js';
import { KnifeSwitch } from './knifeSwitch.js';
import { BulbAssembly } from './bulb.js';
import { Wire } from './wire.js';
import { Effects } from './effects.js';
import { createSceneLabel } from './interaction.js';

const SMOKE_HEAT_THRESHOLD = 0.6;
const SMOKE_INTERVAL_SECONDS = 0.18;

/**
 * 组装整套实验器材，并把电路快照映射为 3D 视觉状态。
 */
export class CircuitScene {
  /** @type {(() => void) | null} 闸刀接触瞬间回调 */
  onSwitchContact = null;
  #smokeTimer = 0;
  #batteryHeat = 0;

  constructor(stage) {
    this.stage = stage;
    this.battery = new BatteryPack();
    this.knifeSwitch = new KnifeSwitch();
    this.bulb = new BulbAssembly();
    this.effects = new Effects(stage.scene);
    this.#placeComponents();
    this.wires = this.#createWires();
    this.shortWire = this.#createShortWire();
    this.labels = this.#createLabels();
    this.knifeSwitch.onContact = () => this.onSwitchContact?.();
  }

  get pickables() {
    return [this.battery.group, this.knifeSwitch.group, this.bulb.group, this.shortWire.group,
      ...this.wires.map((wire) => wire.group)];
  }

  applySnapshot(snapshot) {
    const { state } = snapshot;
    this.battery.setCellCount(state.cellCount);
    this.knifeSwitch.setClosed(state.isSwitchClosed);
    this.bulb.setTargetBrightness(snapshot.brightness);
    this.bulb.setBurnt(state.isBulbBurnt);
    this.bulb.setOverdriven(snapshot.isOverVoltage);
    this.wires.forEach((wire) => {
      wire.setBroken(state.brokenWires.includes(wire.id));
      wire.setCurrent(snapshot.current);
    });
    this.shortWire.setVisible(state.isShortWired);
    this.shortWire.setCurrent(snapshot.status === CircuitStatus.SHORT ? snapshot.current - snapshot.bulbCurrent : 0);
    this.#updateLabels(snapshot);
  }

  update(dt, { isElectronMode, batteryHeat }) {
    this.#batteryHeat = batteryHeat;
    this.battery.setHeat(batteryHeat);
    this.battery.update(dt);
    this.knifeSwitch.update(dt);
    this.bulb.update(dt);
    this.wires.forEach((wire) => wire.update(dt, isElectronMode));
    this.shortWire.update(dt, isElectronMode);
    this.#emitHeatSmoke(dt);
    this.effects.setPixelScale(this.stage.pixelScale);
    this.effects.update(dt);
    this.labels.battery.setVariant(batteryHeat > SMOKE_HEAT_THRESHOLD ? 'danger' : 'default');
  }

  playSwitchSpark() {
    this.effects.emitSparks(this.knifeSwitch.getContactWorldPosition());
  }

  playBurnEffect() {
    const position = this.bulb.getGlassWorldPosition();
    this.effects.emitSparks(position, 40);
    this.effects.emitSmoke(position, 18);
  }

  #placeComponents() {
    this.battery.group.position.set(-0.6, 0, -1.9);
    this.knifeSwitch.group.position.set(-1.5, 0, 1.9);
    this.bulb.group.position.set(3.1, 0, 0.3);
    this.bulb.group.rotation.y = -0.25;
    this.stage.scene.add(this.battery.group, this.knifeSwitch.group, this.bulb.group);
  }

  #createWires() {
    const wires = [
      new Wire({ id: 'wirePositive', color: 0xd8342c, startAnchor: this.battery.positiveAnchor,
        endAnchor: this.knifeSwitch.leftAnchor, bulge: new THREE.Vector3(-0.8, 0, 0) }),
      new Wire({ id: 'wireMiddle', color: 0xe8b923, startAnchor: this.knifeSwitch.rightAnchor,
        endAnchor: this.bulb.leftAnchor, bulge: new THREE.Vector3(0, 0, 0.8) }),
      new Wire({ id: 'wireNegative', color: 0x2f6fde, startAnchor: this.bulb.rightAnchor,
        endAnchor: this.battery.negativeAnchor, bulge: new THREE.Vector3(0.9, 0, -0.5) }),
    ];
    wires.forEach((wire) => this.stage.scene.add(wire.group));
    return wires;
  }

  #createShortWire() {
    const wire = new Wire({
      id: 'shortWire', kind: 'shortWire', color: 0x3ccf6e, startAnchor: this.bulb.leftAnchor,
      endAnchor: this.bulb.rightAnchor, bulge: new THREE.Vector3(0, 0, 0.9), restHeight: 0.5,
    });
    wire.setVisible(false);
    this.stage.scene.add(wire.group);
    return wire;
  }

  #createLabels() {
    const labels = {
      battery: createSceneLabel('电源 · 干电池'),
      knifeSwitch: createSceneLabel('开关'),
      bulb: createSceneLabel(`小灯泡 ${BULB_RATED_VOLTAGE}V ${BULB_RATED_CURRENT}A`),
    };
    labels.battery.object.position.set(0, 1.0, 0);
    labels.knifeSwitch.object.position.set(0, 1.55, 0);
    labels.bulb.object.position.set(0, 1.75, 0);
    this.battery.group.add(labels.battery.object);
    this.knifeSwitch.group.add(labels.knifeSwitch.object);
    this.bulb.group.add(labels.bulb.object);
    return labels;
  }

  #updateLabels(snapshot) {
    const { state } = snapshot;
    this.labels.battery.setSubtitle(`${state.cellCount} 节 · ${snapshot.sourceVoltage.toFixed(1)} V · 点击加电池`);
    this.labels.knifeSwitch.setSubtitle(state.isSwitchClosed ? '已闭合 · 点击断开' : '已断开 · 点击闭合');
    this.labels.knifeSwitch.setVariant(state.isSwitchClosed ? 'active' : 'default');
    this.labels.bulb.setSubtitle(this.#describeBulb(snapshot));
    this.labels.bulb.setVariant(this.#bulbVariant(snapshot));
  }

  #describeBulb(snapshot) {
    if (snapshot.state.isBulbBurnt) return '灯丝烧断 · 点击更换';
    if (snapshot.isOverVoltage) return '电压过高！';
    if (snapshot.brightness > 0.02) return `发光 · ${snapshot.bulbVoltage.toFixed(2)} V`;
    return snapshot.status === CircuitStatus.SHORT ? '被短路 · 不亮' : '熄灭';
  }

  #bulbVariant(snapshot) {
    if (snapshot.state.isBulbBurnt || snapshot.isOverVoltage) return 'danger';
    return snapshot.brightness > 0.02 ? 'active' : 'default';
  }

  #emitHeatSmoke(dt) {
    if (this.#batteryHeat < SMOKE_HEAT_THRESHOLD) return;
    this.#smokeTimer -= dt;
    if (this.#smokeTimer > 0) return;
    this.#smokeTimer = SMOKE_INTERVAL_SECONDS;
    const origin = this.battery.group.localToWorld(new THREE.Vector3((Math.random() - 0.5) * 2, 0.55, 0));
    this.effects.emitSmoke(origin, 2);
  }
}
