import * as THREE from 'three';
import { CircuitStatus, MAX_CELLS, MIN_CELLS } from './circuit/circuitModel.js';
import { describeAction, Tone } from './circuit/messages.js';
import { Stage } from './scene/stage.js';
import { CircuitScene } from './scene/circuitScene.js';
import { Picker } from './scene/interaction.js';
import { renderSchematic } from './ui/schematic.js';
import { renderReadouts, renderStatus, renderTheory } from './ui/panels.js';
import { MissionTracker } from './ui/missions.js';
import { renderQuiz } from './ui/quiz.js';
import { Toast, Confetti } from './ui/feedback.js';

const BURN_DELAY_MS = 1100;
const HEAT_RISE_PER_SECOND = 0.16;
const HEAT_DECAY_PER_SECOND = 0.1;
const CLICK_TOLERANCE_PX = 6;
const MAX_FRAME_SECONDS = 0.05;
const MISSION_TOAST_DELAY_MS = 1400;

/**
 * 应用控制器：把电路模型、3D 场景、UI 面板和输入事件串联起来。
 */
export class CircuitLabApp {
  #dom;
  #model;
  #sfx;
  #stage;
  #scene;
  #picker;
  #toast;
  #confetti;
  #missions;
  #clock = new THREE.Clock();
  #snapshot;
  #isElectronMode = false;
  #batteryHeat = 0;
  #hasWarnedOverheat = false;
  #burnTimer = null;
  #pointerDown = null;
  #hovered = null;
  #pendingHover = null;

  constructor({ dom, model, sfx }) {
    this.#dom = dom;
    this.#model = model;
    this.#sfx = sfx;
    this.#stage = new Stage(dom.viewport);
    this.#scene = new CircuitScene(this.#stage);
    this.#picker = new Picker(this.#stage.camera, this.#stage.renderer.domElement);
    this.#toast = new Toast(dom.toast);
    this.#confetti = new Confetti(dom.confetti);
    this.#missions = new MissionTracker({
      listElement: dom.missionList, progressBar: dom.missionProgress, countElement: dom.missionCount,
    }, (mission, isAllComplete) => this.#celebrateMission(mission, isAllComplete));
  }

  start() {
    this.#model.subscribe((snapshot, action) => this.#onModelChange(snapshot, action));
    this.#scene.onSwitchContact = () => this.#onSwitchContact();
    this.#bindPointer();
    this.#bindToolbar();
    this.#bindKeyboard();
    this.#bindTabs();
    renderQuiz(this.#dom.quiz, {
      onAnswer: (isCorrect) => (isCorrect ? this.#sfx.chime() : this.#sfx.wrong()),
      onAllCorrect: () => this.#celebrateQuiz(),
    });
    this.#onModelChange(this.#model.snapshot, { type: 'init' });
    this.#stage.renderer.setAnimationLoop(() => this.#tick());
  }

  #tick() {
    const dt = Math.min(this.#clock.getDelta(), MAX_FRAME_SECONDS);
    this.#updateBatteryHeat(dt);
    this.#applyPendingHover();
    this.#scene.update(dt, { isElectronMode: this.#isElectronMode, batteryHeat: this.#batteryHeat });
    this.#stage.render(dt);
  }

  // ---------- 模型变化 ----------
  #onModelChange(snapshot, action) {
    this.#snapshot = snapshot;
    this.#scene.applySnapshot(snapshot);
    this.#renderPanels(snapshot);
    this.#playActionSound(snapshot, action);
    const message = describeAction(snapshot, action);
    if (message) this.#toast.show(message.text, message.tone);
    if (action.type === 'burn') this.#scene.playBurnEffect();
    this.#scheduleBurn(snapshot);
    this.#sfx.setBuzz(snapshot.status === CircuitStatus.SHORT);
    if (action.type !== 'init') this.#missions.evaluate(snapshot, action);
    this.#updateHint();
  }

  #renderPanels(snapshot) {
    const { state } = snapshot;
    renderReadouts(this.#dom.readouts, snapshot);
    renderStatus(this.#dom, snapshot);
    renderTheory(this.#dom, snapshot);
    renderSchematic(this.#dom.schematic, snapshot, { isElectronMode: this.#isElectronMode });
    const { toolbar } = this.#dom;
    toolbar.cellCount.textContent = `${state.cellCount} 节`;
    toolbar.cellMinus.disabled = state.cellCount <= MIN_CELLS;
    toolbar.cellPlus.disabled = state.cellCount >= MAX_CELLS;
    toolbar.shortWire.setAttribute('aria-pressed', String(state.isShortWired));
  }

  #playActionSound(snapshot, action) {
    const sounds = {
      switch: () => this.#sfx.switchClick(),
      wire: () => (action.isBroken ? this.#sfx.snip() : this.#sfx.switchClick()),
      cells: () => this.#sfx.cellDrop(),
      short: () => this.#sfx.switchClick(),
      burn: () => this.#sfx.pop(),
      replace: () => this.#sfx.cellDrop(),
    };
    sounds[action.type]?.();
  }

  #scheduleBurn(snapshot) {
    if (!snapshot.isOverVoltage) {
      clearTimeout(this.#burnTimer);
      this.#burnTimer = null;
      return;
    }
    if (this.#burnTimer) return;
    this.#burnTimer = setTimeout(() => {
      this.#burnTimer = null;
      this.#model.burnBulb();
    }, BURN_DELAY_MS);
  }

  #onSwitchContact() {
    if (!this.#snapshot || this.#snapshot.current <= 0) return;
    this.#scene.playSwitchSpark();
    this.#sfx.spark();
  }

  #updateBatteryHeat(dt) {
    const isShort = this.#snapshot?.status === CircuitStatus.SHORT;
    const delta = (isShort ? HEAT_RISE_PER_SECOND : -HEAT_DECAY_PER_SECOND) * dt;
    this.#batteryHeat = THREE.MathUtils.clamp(this.#batteryHeat + delta, 0, 1);
    if (isShort && this.#batteryHeat >= 1 && !this.#hasWarnedOverheat) {
      this.#hasWarnedOverheat = true;
      this.#toast.show('🔥 电池严重过热、冒烟了！真实短路会损坏电源甚至引发火灾——快断开开关！', Tone.DANGER, 5000);
    }
    if (this.#batteryHeat === 0) this.#hasWarnedOverheat = false;
  }

  // ---------- 任务 & 庆祝 ----------
  #celebrateMission(mission, isAllComplete) {
    setTimeout(() => {
      this.#sfx.chime();
      this.#confetti.burst(isAllComplete ? 220 : 80);
      const text = isAllComplete
        ? '🏆 太棒了！7 个实验任务全部完成！去「测验」挑战一下吧！'
        : `⭐ 任务完成：${mission.title}`;
      this.#toast.show(text, Tone.SUCCESS);
    }, MISSION_TOAST_DELAY_MS);
  }

  #celebrateQuiz() {
    this.#confetti.burst(240);
    this.#toast.show('🎓 全部答对！你已经是「电路小达人」啦！', Tone.SUCCESS, 5000);
  }

  #updateHint() {
    const next = this.#missions.nextMission;
    this.#dom.hintBubble.textContent = next ? `${next.icon} ${next.hint}` : '🎉 全部完成！去右侧「测验」挑战吧';
  }

  // ---------- 交互 ----------
  #handleComponentClick(target) {
    const { kind, wireId } = target.userData;
    const handlers = {
      switch: () => this.#model.toggleSwitch(),
      wire: () => this.#model.toggleWire(wireId),
      shortWire: () => this.#model.toggleShortWire(),
      battery: () => this.#cycleCells(),
      bulb: () => this.#onBulbClick(),
    };
    handlers[kind]?.();
  }

  #cycleCells() {
    const { cellCount } = this.#snapshot.state;
    this.#model.setCellCount(cellCount >= MAX_CELLS ? MIN_CELLS : cellCount + 1);
  }

  #changeCells(delta) {
    const next = this.#snapshot.state.cellCount + delta;
    if (next >= MIN_CELLS && next <= MAX_CELLS) this.#model.setCellCount(next);
  }

  #onBulbClick() {
    if (this.#snapshot.state.isBulbBurnt) {
      this.#model.replaceBulb();
      return;
    }
    this.#toast.show('这是小灯泡：额定电压 3.8 V、额定电流 0.3 A。电压越接近额定电压，它越亮。', Tone.INFO);
  }

  #bindPointer() {
    const canvas = this.#stage.renderer.domElement;
    canvas.addEventListener('pointerdown', (event) => { this.#pointerDown = { x: event.clientX, y: event.clientY }; });
    canvas.addEventListener('pointerup', (event) => this.#onPointerUp(event));
    canvas.addEventListener('pointermove', (event) => { this.#pendingHover = { x: event.clientX, y: event.clientY }; });
    canvas.addEventListener('pointerleave', () => { this.#pendingHover = null; this.#setHovered(null); });
  }

  #onPointerUp(event) {
    if (!this.#pointerDown || event.button !== 0) return;
    const distance = Math.hypot(event.clientX - this.#pointerDown.x, event.clientY - this.#pointerDown.y);
    this.#pointerDown = null;
    if (distance > CLICK_TOLERANCE_PX) return;
    const target = this.#picker.pick(event.clientX, event.clientY, this.#scene.pickables);
    if (target) this.#safely(() => this.#handleComponentClick(target));
  }

  #applyPendingHover() {
    if (!this.#pendingHover) return;
    const { x, y } = this.#pendingHover;
    this.#pendingHover = null;
    this.#setHovered(this.#picker.pick(x, y, this.#scene.pickables));
  }

  #setHovered(target) {
    if (target === this.#hovered) return;
    this.#hovered = target;
    this.#stage.setHighlighted(target ? [target] : []);
    this.#stage.renderer.domElement.style.cursor = target ? 'pointer' : 'grab';
    const labelByKind = { battery: 'battery', switch: 'knifeSwitch', bulb: 'bulb' };
    Object.entries(this.#scene.labels).forEach(([key, label]) => {
      label.setHovered(labelByKind[target?.userData.kind] === key);
    });
  }

  #bindToolbar() {
    const { toolbar } = this.#dom;
    toolbar.cellMinus.addEventListener('click', () => this.#safely(() => this.#changeCells(-1)));
    toolbar.cellPlus.addEventListener('click', () => this.#safely(() => this.#changeCells(1)));
    toolbar.shortWire.addEventListener('click', () => this.#model.toggleShortWire());
    toolbar.electron.addEventListener('click', () => this.#toggleElectronMode());
    toolbar.resetView.addEventListener('click', () => this.#stage.resetView());
    toolbar.sound.addEventListener('click', () => this.#toggleSound());
    toolbar.fullscreen.addEventListener('click', () => this.#toggleFullscreen());
  }

  #toggleElectronMode() {
    this.#isElectronMode = !this.#isElectronMode;
    const button = this.#dom.toolbar.electron;
    button.setAttribute('aria-pressed', String(this.#isElectronMode));
    button.textContent = this.#isElectronMode ? '显示：电子移动' : '显示：电流方向';
    renderSchematic(this.#dom.schematic, this.#snapshot, { isElectronMode: this.#isElectronMode });
    this.#toast.show(this.#isElectronMode
      ? '🔵 现在显示的是自由电子：它们从电源负极出发，流向正极（和电流方向相反）。'
      : '🔷 现在显示的是电流方向：从电源正极出发，经过用电器回到负极。', Tone.INFO);
  }

  #toggleSound() {
    this.#sfx.setMuted(!this.#sfx.isMuted);
    const button = this.#dom.toolbar.sound;
    button.setAttribute('aria-pressed', String(!this.#sfx.isMuted));
    button.textContent = this.#sfx.isMuted ? '🔇' : '🔊';
    if (!this.#sfx.isMuted) this.#sfx.setBuzz(this.#snapshot.status === CircuitStatus.SHORT);
  }

  #toggleFullscreen() {
    const request = document.fullscreenElement
      ? document.exitFullscreen()
      : this.#dom.workbench.requestFullscreen();
    request?.catch((error) => console.warn('[CircuitLab] 全屏切换失败', error));
  }

  #bindKeyboard() {
    const keyActions = {
      Space: () => this.#model.toggleSwitch(),
      KeyE: () => this.#toggleElectronMode(),
      KeyR: () => this.#stage.resetView(),
      KeyM: () => this.#toggleSound(),
    };
    window.addEventListener('keydown', (event) => {
      if (event.repeat || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      if (event.code === 'Space' && event.target instanceof HTMLButtonElement) return;
      const digit = Number.parseInt(event.key, 10);
      if (digit >= MIN_CELLS && digit <= MAX_CELLS) { this.#model.setCellCount(digit); return; }
      const action = keyActions[event.code];
      if (!action) return;
      event.preventDefault();
      action();
    });
  }

  #bindTabs() {
    this.#dom.tabs.forEach((tab) => tab.addEventListener('click', () => {
      this.#dom.tabs.forEach((item) => item.classList.toggle('is-active', item === tab));
      this.#dom.tabPanels.forEach((panel) => { panel.hidden = panel.dataset.panel !== tab.dataset.tab; });
    }));
  }

  #safely(action) {
    try {
      action();
    } catch (error) {
      console.error('[CircuitLab] 操作失败', error);
      this.#toast.show(`操作失败：${error.message}`, Tone.DANGER);
    }
  }
}
