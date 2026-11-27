import { BULB_RATED_VOLTAGE, CircuitStatus, OpenReason } from './circuitModel.js';

export const Tone = Object.freeze({
  INFO: 'info',
  SUCCESS: 'success',
  WARN: 'warn',
  DANGER: 'danger',
});

export const WIRE_NAMES = Object.freeze({
  wirePositive: '红色导线',
  wireMiddle: '黄色导线',
  wireNegative: '蓝色导线',
});

const OPEN_REASON_TEXT = Object.freeze({
  [OpenReason.SWITCH]: '开关断开',
  [OpenReason.WIRE]: '导线断开',
  [OpenReason.BULB]: '灯丝烧断',
});

export function describeOpenReason(reason) {
  return OPEN_REASON_TEXT[reason] ?? '';
}

function describeClosedSwitch(snapshot) {
  if (snapshot.isOverVoltage) {
    return { tone: Tone.DANGER, text: '😵 灯泡亮得刺眼！电压超过额定电压，灯丝快受不了了……' };
  }
  return { tone: Tone.SUCCESS, text: '💡 开关闭合，电路形成通路！电流从电源正极出发，经过灯泡，回到负极。' };
}

function describeSwitch(snapshot) {
  if (!snapshot.state.isSwitchClosed) {
    return { tone: Tone.INFO, text: '开关断开 → 电路断开（开路），电流立刻消失，灯泡熄灭。' };
  }
  if (snapshot.status === CircuitStatus.SHORT) {
    return { tone: Tone.DANGER, text: '⚡ 危险！电流绕过灯泡，直接从短路导线流过，电流非常大，电池会发烫！' };
  }
  if (snapshot.status === CircuitStatus.CLOSED) return describeClosedSwitch(snapshot);
  if (snapshot.openReason === OpenReason.WIRE) {
    return { tone: Tone.WARN, text: '🤔 开关合上了，灯却不亮……电路里是不是哪里断开了？' };
  }
  return { tone: Tone.WARN, text: '🤔 灯丝已经烧断，电路仍是断路。点击灯泡换个新的吧！' };
}

function describeWire(snapshot, action) {
  const name = WIRE_NAMES[action.wireId] ?? '导线';
  if (action.isBroken) {
    return { tone: Tone.WARN, text: `✂️ ${name}被剪断了！电流没有了通路——这也叫断路。` };
  }
  const suffix = snapshot.status === CircuitStatus.CLOSED ? '电流又流动起来！' : '';
  return { tone: Tone.SUCCESS, text: `🔧 ${name}接好了。${suffix}` };
}

function describeCells(snapshot) {
  const { cellCount } = snapshot.state;
  const base = `🔋 ${cellCount} 节干电池串联，电源电压 ${snapshot.sourceVoltage.toFixed(1)} V。`;
  if (snapshot.isOverVoltage) {
    const detail = `灯泡电压 ${snapshot.bulbVoltage.toFixed(1)} V 超过额定电压 ${BULB_RATED_VOLTAGE} V！`;
    return { tone: Tone.DANGER, text: `${base} ⚠️ ${detail}` };
  }
  const tail = snapshot.status === CircuitStatus.CLOSED ? ' 观察灯泡亮度的变化。' : '';
  return { tone: Tone.INFO, text: base + tail };
}

function describeShort(snapshot) {
  if (!snapshot.state.isShortWired) {
    return { tone: Tone.INFO, text: '已拆掉短路导线，电路恢复正常。' };
  }
  if (snapshot.status === CircuitStatus.SHORT) return describeSwitch(snapshot);
  return {
    tone: Tone.WARN,
    text: '接上了一根导线，把灯泡两端直接连起来。闭合开关看看（真实实验中千万别这样做！）',
  };
}

const ACTION_DESCRIBERS = Object.freeze({
  switch: describeSwitch,
  wire: describeWire,
  cells: describeCells,
  short: describeShort,
  burn: () => ({ tone: Tone.DANGER, text: '💥 啪！灯丝烧断了。灯丝断开后，电路变成了断路。点击灯泡更换。' }),
  replace: () => ({ tone: Tone.SUCCESS, text: '✨ 换上了新灯泡。记住：灯泡两端电压不要超过额定电压哦。' }),
});

/**
 * 把一次用户操作翻译成孩子能看懂的一句话。
 * @returns {{tone: string, text: string} | null}
 */
export function describeAction(snapshot, action) {
  const describer = ACTION_DESCRIBERS[action?.type];
  return describer ? describer(snapshot, action) : null;
}
