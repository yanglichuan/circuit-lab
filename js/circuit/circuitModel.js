/**
 * 电路物理模型（纯逻辑，无 DOM / three.js 依赖，可在 Node 中单元测试）。
 *
 * 电路拓扑：电源(+) → 红导线 → 开关 → 黄导线 → 小灯泡 → 蓝导线 → 电源(-)
 * 可选：一根“短路导线”并联在灯泡两端。
 * 计算采用闭合电路欧姆定律 I = U / (R外 + r内)。
 */

export const CELL_VOLTAGE = 1.5;
export const CELL_INTERNAL_RESISTANCE = 0.5;
export const MIN_CELLS = 1;
export const MAX_CELLS = 4;
export const DEFAULT_CELLS = 2;

export const BULB_RATED_VOLTAGE = 3.8;
export const BULB_RATED_CURRENT = 0.3;
export const BULB_RESISTANCE = BULB_RATED_VOLTAGE / BULB_RATED_CURRENT;
export const BULB_RATED_POWER = BULB_RATED_VOLTAGE * BULB_RATED_CURRENT;
export const BULB_BURNOUT_VOLTAGE = 5.0;
export const MAX_BRIGHTNESS = 1.8;

export const SHORT_WIRE_RESISTANCE = 0.02;

export const WIRE_IDS = Object.freeze(['wirePositive', 'wireMiddle', 'wireNegative']);

export const CircuitStatus = Object.freeze({
  CLOSED: 'closed',
  OPEN: 'open',
  SHORT: 'short',
});

export const OpenReason = Object.freeze({
  SWITCH: 'switch',
  WIRE: 'wire',
  BULB: 'bulb',
});

/** @returns {CircuitState} */
export function createInitialState() {
  return {
    cellCount: DEFAULT_CELLS,
    isSwitchClosed: false,
    brokenWires: [],
    isBulbBurnt: false,
    isShortWired: false,
  };
}

function cloneState(state) {
  return { ...state, brokenWires: [...state.brokenWires] };
}

function findOpenReason(state) {
  if (!state.isSwitchClosed) return OpenReason.SWITCH;
  if (state.brokenWires.length > 0) return OpenReason.WIRE;
  if (state.isBulbBurnt && !state.isShortWired) return OpenReason.BULB;
  return null;
}

function computeLoadResistance(state) {
  const bulbResistance = state.isBulbBurnt ? Infinity : BULB_RESISTANCE;
  if (!state.isShortWired) return bulbResistance;
  if (!Number.isFinite(bulbResistance)) return SHORT_WIRE_RESISTANCE;
  return (bulbResistance * SHORT_WIRE_RESISTANCE) / (bulbResistance + SHORT_WIRE_RESISTANCE);
}

function buildOpenResult(base, state, openReason) {
  const isBulbGap = openReason === OpenReason.BULB;
  return {
    ...base,
    status: CircuitStatus.OPEN,
    current: 0,
    // 灯丝断开时，电源电压全部加在断口两端（电压表会读到电源电压）
    bulbVoltage: isBulbGap ? base.sourceVoltage : 0,
    bulbCurrent: 0,
    bulbPower: 0,
    brightness: 0,
    isOverVoltage: false,
    internalResistance: state.cellCount * CELL_INTERNAL_RESISTANCE,
  };
}

/**
 * 根据电路状态计算电学量。纯函数。
 * @param {CircuitState} state
 */
export function analyzeCircuit(state) {
  const sourceVoltage = state.cellCount * CELL_VOLTAGE;
  const openReason = findOpenReason(state);
  const base = { state: cloneState(state), sourceVoltage, openReason };
  if (openReason) return buildOpenResult(base, state, openReason);

  const internalResistance = state.cellCount * CELL_INTERNAL_RESISTANCE;
  const loadResistance = computeLoadResistance(state);
  const current = sourceVoltage / (internalResistance + loadResistance);
  const bulbVoltage = current * loadResistance;
  const bulbCurrent = state.isBulbBurnt ? 0 : bulbVoltage / BULB_RESISTANCE;
  const bulbPower = bulbVoltage * bulbCurrent;

  return {
    ...base,
    status: state.isShortWired ? CircuitStatus.SHORT : CircuitStatus.CLOSED,
    current,
    bulbVoltage,
    bulbCurrent,
    bulbPower,
    brightness: Math.min(bulbPower / BULB_RATED_POWER, MAX_BRIGHTNESS),
    isOverVoltage: !state.isBulbBurnt && bulbVoltage > BULB_BURNOUT_VOLTAGE,
    internalResistance,
  };
}

/**
 * 可订阅的电路状态容器。所有修改都会以 (snapshot, action) 通知订阅者。
 */
export class CircuitModel {
  #state;
  #listeners = new Set();

  constructor(initialState = createInitialState()) {
    this.#state = cloneState(initialState);
  }

  get snapshot() {
    return analyzeCircuit(this.#state);
  }

  /** @returns {() => void} 取消订阅函数 */
  subscribe(listener) {
    if (typeof listener !== 'function') throw new TypeError('listener 必须是函数');
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  toggleSwitch() {
    this.#update({ isSwitchClosed: !this.#state.isSwitchClosed }, { type: 'switch' });
  }

  setCellCount(count) {
    if (!Number.isInteger(count) || count < MIN_CELLS || count > MAX_CELLS) {
      throw new RangeError(`电池节数必须是 ${MIN_CELLS}~${MAX_CELLS} 的整数，收到：${count}`);
    }
    if (count === this.#state.cellCount) return;
    this.#update({ cellCount: count }, { type: 'cells' });
  }

  toggleWire(wireId) {
    if (!WIRE_IDS.includes(wireId)) throw new RangeError(`未知导线：${wireId}`);
    const isBroken = !this.#state.brokenWires.includes(wireId);
    const brokenWires = isBroken
      ? [...this.#state.brokenWires, wireId]
      : this.#state.brokenWires.filter((id) => id !== wireId);
    this.#update({ brokenWires }, { type: 'wire', wireId, isBroken });
  }

  toggleShortWire() {
    this.#update({ isShortWired: !this.#state.isShortWired }, { type: 'short' });
  }

  burnBulb() {
    if (this.#state.isBulbBurnt) return;
    this.#update({ isBulbBurnt: true }, { type: 'burn' });
  }

  replaceBulb() {
    if (!this.#state.isBulbBurnt) return;
    this.#update({ isBulbBurnt: false }, { type: 'replace' });
  }

  #update(patch, action) {
    this.#state = { ...this.#state, ...patch };
    const snapshot = this.snapshot;
    this.#listeners.forEach((listener) => listener(snapshot, action));
  }
}

/**
 * @typedef {Object} CircuitState
 * @property {number} cellCount
 * @property {boolean} isSwitchClosed
 * @property {string[]} brokenWires
 * @property {boolean} isBulbBurnt
 * @property {boolean} isShortWired
 */
