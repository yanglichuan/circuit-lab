import { CircuitStatus } from '../circuit/circuitModel.js';

const LIGHT_THRESHOLD = 0.1;
const BRIGHT_THRESHOLD = 0.9;

/** 任务定义：isComplete 接收 { snapshot, action, flags }。 */
export const MISSIONS = Object.freeze([
  { id: 'light', icon: '💡', title: '点亮小灯泡', hint: '点一下 3D 场景里的开关，把闸刀合上。',
    isComplete: ({ snapshot }) => snapshot.brightness > LIGHT_THRESHOLD },
  { id: 'switchOff', icon: '🔌', title: '断开开关，让灯熄灭', hint: '再点一次开关，同时看看右边的电路图。',
    isComplete: ({ snapshot, action, flags }) => flags.hasLit && action.type === 'switch' && !snapshot.state.isSwitchClosed },
  { id: 'cutWire', icon: '✂️', title: '剪断一根导线', hint: '点击任意一根导线把它剪断，再点一次可以接好。',
    isComplete: ({ action }) => action.type === 'wire' && action.isBroken },
  { id: 'brighter', icon: '🔋', title: '让灯泡更亮', hint: '接好导线、合上开关，点击电池盒（或「+」）加到 3 节电池。',
    isComplete: ({ snapshot }) => snapshot.state.cellCount >= 3 && snapshot.brightness > BRIGHT_THRESHOLD },
  { id: 'burn', icon: '💥', title: '挑战：电压太高会怎样？', hint: '加到 4 节电池（6 V），超过灯泡额定电压 3.8 V……',
    isComplete: ({ action }) => action.type === 'burn' },
  { id: 'replace', icon: '✨', title: '换上新灯泡', hint: '点击烧坏的灯泡，换一个新的。',
    isComplete: ({ action }) => action.type === 'replace' },
  { id: 'short', icon: '⚡', title: '危险实验：短路', hint: '点工具栏「短路导线」，再合上开关，观察电流和电池。',
    isComplete: ({ snapshot }) => snapshot.status === CircuitStatus.SHORT },
]);

/**
 * 跟踪任务完成情况并渲染任务列表。
 */
export class MissionTracker {
  #completed = new Set();
  #flags = { hasLit: false };
  #elements;
  #onComplete;

  constructor({ listElement, progressBar, countElement }, onComplete) {
    this.#elements = { listElement, progressBar, countElement };
    this.#onComplete = onComplete;
    this.render();
  }

  get nextMission() {
    return MISSIONS.find((mission) => !this.#completed.has(mission.id)) ?? null;
  }

  get isAllComplete() {
    return this.#completed.size === MISSIONS.length;
  }

  evaluate(snapshot, action) {
    if (snapshot.brightness > LIGHT_THRESHOLD) this.#flags.hasLit = true;
    const context = { snapshot, action, flags: this.#flags };
    const newlyCompleted = MISSIONS.filter((mission) => !this.#completed.has(mission.id) && mission.isComplete(context));
    if (newlyCompleted.length === 0) return;
    newlyCompleted.forEach((mission) => this.#completed.add(mission.id));
    this.render();
    newlyCompleted.forEach((mission) => this.#onComplete(mission, this.isAllComplete));
  }

  render() {
    const { listElement, progressBar, countElement } = this.#elements;
    const next = this.nextMission;
    listElement.replaceChildren(...MISSIONS.map((mission) => this.#createItem(mission, mission === next)));
    progressBar.style.width = `${(this.#completed.size / MISSIONS.length) * 100}%`;
    countElement.textContent = `${this.#completed.size} / ${MISSIONS.length}`;
  }

  #createItem(mission, isCurrent) {
    const isDone = this.#completed.has(mission.id);
    const item = document.createElement('li');
    item.className = `mission${isDone ? ' is-done' : ''}${isCurrent ? ' is-current' : ''}`;
    const icon = document.createElement('span');
    icon.className = 'mission__icon';
    icon.textContent = isDone ? '⭐' : mission.icon;
    const body = document.createElement('div');
    body.className = 'mission__body';
    const title = document.createElement('div');
    title.className = 'mission__title';
    title.textContent = mission.title;
    body.append(title);
    if (isCurrent) {
      const hint = document.createElement('div');
      hint.className = 'mission__hint';
      hint.textContent = mission.hint;
      body.append(hint);
    }
    item.append(icon, body);
    return item;
  }
}
