function requireElement(root, selector) {
  const element = root.querySelector(selector);
  if (!element) throw new Error(`页面缺少必要元素：${selector}`);
  return element;
}

/** 收集应用需要的全部 DOM 节点，缺失时立即报错，便于定位。 */
export function collectDom(root = document) {
  const get = (selector) => requireElement(root, selector);
  return {
    workbench: get('#workbench'),
    viewport: get('#viewport'),
    statusPill: get('#statusPill'),
    statusText: get('#statusText'),
    hintBubble: get('#hintBubble'),
    toast: get('#toast'),
    confetti: get('#confetti'),
    readouts: {
      source: get('#roSource'),
      current: get('#roCurrent'),
      bulbVoltage: get('#roBulbVoltage'),
      power: get('#roPower'),
      currentCard: get('#roCurrentCard'),
      bulbVoltageCard: get('#roBulbVoltageCard'),
    },
    toolbar: {
      cellMinus: get('#btnCellMinus'),
      cellPlus: get('#btnCellPlus'),
      cellCount: get('#cellCount'),
      shortWire: get('#btnShort'),
      electron: get('#btnElectron'),
      resetView: get('#btnResetView'),
      sound: get('#btnSound'),
      fullscreen: get('#btnFullscreen'),
    },
    schematic: get('#schematic'),
    schematicStatus: get('#schematicStatus'),
    tabs: [...root.querySelectorAll('.tab')],
    tabPanels: [...root.querySelectorAll('.tab-body')],
    missionCount: get('#missionCount'),
    missionList: get('#missionList'),
    missionProgress: get('#missionProgress'),
    conceptCards: [...root.querySelectorAll('.concept[data-concept]')],
    formula: get('#formula'),
    quiz: get('#quiz'),
  };
}
