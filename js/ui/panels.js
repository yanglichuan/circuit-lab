import {
  BULB_RESISTANCE, CircuitStatus, SHORT_WIRE_RESISTANCE,
} from '../circuit/circuitModel.js';
import { describeOpenReason } from '../circuit/messages.js';

const STATUS_TEXT = Object.freeze({
  [CircuitStatus.CLOSED]: () => '通路 · 电流正在流动',
  [CircuitStatus.SHORT]: () => '短路 · 电流过大！',
  [CircuitStatus.OPEN]: (snapshot) => `断路 · ${describeOpenReason(snapshot.openReason)}`,
});

const CONCEPT_BY_STATUS = Object.freeze({
  [CircuitStatus.CLOSED]: 'closed',
  [CircuitStatus.OPEN]: 'open',
  [CircuitStatus.SHORT]: 'short',
});

export function renderReadouts(elements, snapshot) {
  elements.source.textContent = snapshot.sourceVoltage.toFixed(1);
  elements.current.textContent = snapshot.current.toFixed(2);
  elements.bulbVoltage.textContent = snapshot.bulbVoltage.toFixed(2);
  elements.power.textContent = snapshot.bulbPower.toFixed(2);
  elements.currentCard.classList.toggle('is-danger', snapshot.status === CircuitStatus.SHORT);
  elements.bulbVoltageCard.classList.toggle('is-danger', snapshot.isOverVoltage);
}

export function renderStatus(elements, snapshot) {
  const text = STATUS_TEXT[snapshot.status](snapshot);
  elements.statusPill.dataset.status = snapshot.status;
  elements.statusText.textContent = text;
  elements.schematicStatus.textContent = text;
  elements.schematicStatus.dataset.status = snapshot.status;
}

function buildFormula(snapshot) {
  const u = snapshot.sourceVoltage.toFixed(1);
  const r = snapshot.internalResistance.toFixed(1);
  const i = snapshot.current.toFixed(2);
  if (snapshot.status === CircuitStatus.OPEN) {
    return `电路断开（${describeOpenReason(snapshot.openReason)}），没有电流：I = 0 A`;
  }
  if (snapshot.status === CircuitStatus.SHORT) {
    return `I = U ÷ (R导线 + r) ≈ ${u} V ÷ (${SHORT_WIRE_RESISTANCE} Ω + ${r} Ω) ≈ ${i} A ⚠️ 是正常的十几倍！`;
  }
  return `I = U ÷ (R灯 + r) = ${u} V ÷ (${BULB_RESISTANCE.toFixed(1)} Ω + ${r} Ω) = ${i} A`;
}

export function renderTheory(elements, snapshot) {
  const activeConcept = CONCEPT_BY_STATUS[snapshot.status];
  elements.conceptCards.forEach((card) => {
    card.classList.toggle('is-active', card.dataset.concept === activeConcept);
  });
  elements.formula.textContent = buildFormula(snapshot);
}
