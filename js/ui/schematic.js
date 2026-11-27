import { CircuitStatus } from '../circuit/circuitModel.js';

const LEFT = 40;
const RIGHT = 280;
const TOP = 40;
const BOTTOM = 168;
const SWITCH_LEFT = 96;
const SWITCH_RIGHT = 140;
const BULB_Y = 104;
const BULB_R = 14;
const CELL_PITCH = 16;
const CENTER_X = 160;
const CARD_BACKGROUND = '#0b1726';

function layoutBattery(cellCount) {
  const width = cellCount * CELL_PITCH - 8;
  const left = CENTER_X - width / 2;
  const parts = [];
  for (let i = 0; i < cellCount; i += 1) {
    const x = left + i * CELL_PITCH;
    parts.push(`<line class="sch-cell" x1="${x}" y1="${TOP - 15}" x2="${x}" y2="${TOP + 15}"/>`);
    parts.push(`<line class="sch-cell sch-cell--short" x1="${x + 8}" y1="${TOP - 8}" x2="${x + 8}" y2="${TOP + 8}"/>`);
    if (i < cellCount - 1) parts.push(`<line class="sch-wire" x1="${x + 8}" y1="${TOP}" x2="${x + CELL_PITCH}" y2="${TOP}"/>`);
  }
  parts.push(`<text class="sch-sign" x="${left - 14}" y="${TOP - 12}">+</text>`);
  parts.push(`<text class="sch-sign" x="${left + width + 6}" y="${TOP - 12}">−</text>`);
  return { left, right: left + width, markup: parts.join('') };
}

function wirePaths(battery) {
  return {
    wirePositive: { d: `M ${battery.left} ${TOP} H ${LEFT} V ${BOTTOM} H ${SWITCH_LEFT}`, mid: [LEFT, (TOP + BOTTOM) / 2] },
    wireMiddle: { d: `M ${SWITCH_RIGHT} ${BOTTOM} H ${RIGHT} V ${BULB_Y + BULB_R}`, mid: [(SWITCH_RIGHT + RIGHT) / 2, BOTTOM] },
    wireNegative: { d: `M ${RIGHT} ${BULB_Y - BULB_R} V ${TOP} H ${battery.right}`, mid: [(RIGHT + battery.right) / 2, TOP] },
  };
}

function flowAttributes(current, isElectronMode) {
  const duration = Math.max(0.12, 1.4 / (0.4 + current * 4)).toFixed(2);
  const direction = isElectronMode ? ' sch-flow--reverse' : '';
  return { className: `sch-flow${isElectronMode ? ' sch-flow--electron' : ''}${direction}`, style: `animation-duration:${duration}s` };
}

function renderWire(path, { isBroken, isFlowing, flow }) {
  const parts = [`<path class="sch-wire${isFlowing ? ' is-live' : ''}" d="${path.d}"/>`];
  if (isFlowing) parts.push(`<path class="${flow.className}" style="${flow.style}" d="${path.d}"/>`);
  if (isBroken) {
    const [x, y] = path.mid;
    parts.push(`<rect x="${x - 7}" y="${y - 7}" width="14" height="14" fill="${CARD_BACKGROUND}"/>`);
    parts.push(`<path class="sch-break" d="M ${x - 6} ${y - 6} L ${x + 6} ${y + 6} M ${x + 6} ${y - 6} L ${x - 6} ${y + 6}"/>`);
  }
  return parts.join('');
}

function renderShortWire(isFlowing, flow) {
  const top = BULB_Y - BULB_R - 16;
  const bottom = BULB_Y + BULB_R + 16;
  const d = `M ${RIGHT} ${bottom} H ${RIGHT + 26} V ${top} H ${RIGHT}`;
  const flowPath = isFlowing ? `<path class="${flow.className} sch-flow--danger" style="${flow.style}" d="${d}"/>` : '';
  return `<path class="sch-wire sch-wire--short" d="${d}"/>${flowPath}`
    + `<circle class="sch-node" cx="${RIGHT}" cy="${top}" r="3"/><circle class="sch-node" cx="${RIGHT}" cy="${bottom}" r="3"/>`
    + `<text class="sch-label sch-label--danger" x="${RIGHT + 30}" y="${BULB_Y + 4}">短</text>`;
}

function renderSwitch(isClosed) {
  const endX = isClosed ? SWITCH_RIGHT : SWITCH_RIGHT - 6;
  const endY = isClosed ? BOTTOM : BOTTOM - 24;
  return `<line class="sch-switch${isClosed ? ' is-live' : ''}" x1="${SWITCH_LEFT}" y1="${BOTTOM}" x2="${endX}" y2="${endY}"/>`
    + `<circle class="sch-node" cx="${SWITCH_LEFT}" cy="${BOTTOM}" r="3.5"/>`
    + `<circle class="sch-node" cx="${SWITCH_RIGHT}" cy="${BOTTOM}" r="3.5"/>`
    + `<text class="sch-label" x="${(SWITCH_LEFT + SWITCH_RIGHT) / 2 - 4}" y="${BOTTOM + 20}">S</text>`;
}

function renderBulb(snapshot) {
  const glow = Math.min(1, snapshot.brightness);
  const isBurnt = snapshot.state.isBulbBurnt;
  const r = BULB_R * 0.7;
  const cross = isBurnt
    ? `M ${RIGHT - r} ${BULB_Y - r} L ${RIGHT - 2} ${BULB_Y - 2} M ${RIGHT + 2} ${BULB_Y + 2} L ${RIGHT + r} ${BULB_Y + r} M ${RIGHT + r} ${BULB_Y - r} L ${RIGHT - r} ${BULB_Y + r}`
    : `M ${RIGHT - r} ${BULB_Y - r} L ${RIGHT + r} ${BULB_Y + r} M ${RIGHT + r} ${BULB_Y - r} L ${RIGHT - r} ${BULB_Y + r}`;
  return `<circle cx="${RIGHT}" cy="${BULB_Y}" r="${BULB_R + 14}" fill="url(#bulbGlow)" opacity="${glow.toFixed(2)}"/>`
    + `<circle class="sch-bulb${isBurnt ? ' is-burnt' : ''}" cx="${RIGHT}" cy="${BULB_Y}" r="${BULB_R}" fill="rgba(255,200,90,${(glow * 0.85).toFixed(2)})"/>`
    + `<path class="sch-bulb-cross${isBurnt ? ' is-burnt' : ''}" d="${cross}"/>`
    + `<text class="sch-label" x="${RIGHT - 30}" y="${BULB_Y + 5}">L</text>`;
}

const DEFS = `<defs><radialGradient id="bulbGlow"><stop offset="0%" stop-color="#ffd27a" stop-opacity="0.9"/>`
  + `<stop offset="100%" stop-color="#ffb347" stop-opacity="0"/></radialGradient></defs>`;

/**
 * 根据电路快照重绘标准电路图（所有插值均为内部数值，无用户输入）。
 */
export function renderSchematic(svg, snapshot, { isElectronMode }) {
  const { state } = snapshot;
  const battery = layoutBattery(state.cellCount);
  const flow = flowAttributes(snapshot.current, isElectronMode);
  const isFlowing = snapshot.current > 0;
  const wires = Object.entries(wirePaths(battery)).map(([id, path]) => renderWire(path, {
    isBroken: state.brokenWires.includes(id), isFlowing, flow,
  }));
  const shortWire = state.isShortWired ? renderShortWire(snapshot.status === CircuitStatus.SHORT, flow) : '';
  const currentText = `I = ${snapshot.current.toFixed(2)} A`;
  svg.innerHTML = DEFS + wires.join('') + shortWire + battery.markup + renderSwitch(state.isSwitchClosed)
    + renderBulb(snapshot)
    + `<text class="sch-label" x="${CENTER_X - 14}" y="${TOP - 22}">电源</text>`
    + `<text class="sch-current${snapshot.status === CircuitStatus.SHORT ? ' is-danger' : ''}" x="${CENTER_X + 30}" y="${BOTTOM - 16}">${currentText}</text>`;
}
