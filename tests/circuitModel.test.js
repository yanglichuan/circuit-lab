import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeCircuit,
  createInitialState,
  CircuitModel,
  CircuitStatus,
  OpenReason,
  BULB_RESISTANCE,
} from '../js/circuit/circuitModel.js';
import { describeAction, Tone } from '../js/circuit/messages.js';

const closedState = (patch = {}) => ({ ...createInitialState(), isSwitchClosed: true, ...patch });

test('开关断开时为断路，电流为 0', () => {
  const result = analyzeCircuit(createInitialState());
  assert.equal(result.status, CircuitStatus.OPEN);
  assert.equal(result.openReason, OpenReason.SWITCH);
  assert.equal(result.current, 0);
  assert.equal(result.brightness, 0);
});

test('2 节电池通路满足 I = U / (R + r)', () => {
  const result = analyzeCircuit(closedState());
  const expected = 3 / (BULB_RESISTANCE + 1);
  assert.equal(result.status, CircuitStatus.CLOSED);
  assert.ok(Math.abs(result.current - expected) < 1e-9);
  assert.ok(result.brightness > 0.3 && result.brightness < 1);
  assert.equal(result.isOverVoltage, false);
});

test('电池越多灯越亮，4 节电池超过烧毁电压', () => {
  const brightness = [1, 2, 3].map((cellCount) => analyzeCircuit(closedState({ cellCount })).brightness);
  assert.ok(brightness[0] < brightness[1] && brightness[1] < brightness[2]);
  assert.equal(analyzeCircuit(closedState({ cellCount: 4 })).isOverVoltage, true);
});

test('导线断开为断路', () => {
  const result = analyzeCircuit(closedState({ brokenWires: ['wireMiddle'] }));
  assert.equal(result.status, CircuitStatus.OPEN);
  assert.equal(result.openReason, OpenReason.WIRE);
});

test('灯丝烧断为断路，断口两端电压等于电源电压', () => {
  const result = analyzeCircuit(closedState({ isBulbBurnt: true }));
  assert.equal(result.openReason, OpenReason.BULB);
  assert.equal(result.bulbVoltage, result.sourceVoltage);
});

test('短路时灯泡几乎不亮，电流极大', () => {
  const result = analyzeCircuit(closedState({ isShortWired: true }));
  assert.equal(result.status, CircuitStatus.SHORT);
  assert.ok(result.current > 2);
  assert.ok(result.brightness < 0.001);
});

test('灯丝烧断 + 短路导线仍是短路', () => {
  const result = analyzeCircuit(closedState({ isShortWired: true, isBulbBurnt: true }));
  assert.equal(result.status, CircuitStatus.SHORT);
  assert.equal(result.bulbCurrent, 0);
});

test('CircuitModel 通知订阅者并携带 action', () => {
  const model = new CircuitModel();
  const events = [];
  const unsubscribe = model.subscribe((snapshot, action) => events.push([snapshot.status, action]));
  model.toggleSwitch();
  model.toggleWire('wirePositive');
  unsubscribe();
  model.toggleSwitch();
  assert.equal(events.length, 2);
  assert.deepEqual(events[0], [CircuitStatus.CLOSED, { type: 'switch' }]);
  assert.deepEqual(events[1][1], { type: 'wire', wireId: 'wirePositive', isBroken: true });
});

test('CircuitModel 校验非法输入', () => {
  const model = new CircuitModel();
  assert.throws(() => model.setCellCount(0), RangeError);
  assert.throws(() => model.setCellCount(2.5), RangeError);
  assert.throws(() => model.toggleWire('nope'), RangeError);
  assert.throws(() => model.subscribe(null), TypeError);
});

test('burnBulb / replaceBulb 幂等', () => {
  const model = new CircuitModel();
  let count = 0;
  model.subscribe(() => { count += 1; });
  model.replaceBulb();
  model.burnBulb();
  model.burnBulb();
  model.replaceBulb();
  assert.equal(count, 2);
});

test('describeAction 给出儿童友好提示', () => {
  const closed = analyzeCircuit(closedState());
  assert.equal(describeAction(closed, { type: 'switch' }).tone, Tone.SUCCESS);
  const short = analyzeCircuit(closedState({ isShortWired: true }));
  assert.equal(describeAction(short, { type: 'short' }).tone, Tone.DANGER);
  assert.equal(describeAction(closed, { type: 'unknown' }), null);
});
