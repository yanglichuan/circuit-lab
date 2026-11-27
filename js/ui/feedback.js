const DEFAULT_DURATION_MS = 3600;
const CONFETTI_COLORS = ['#5ff6ff', '#ffd166', '#ff6b9a', '#7cff8a', '#b388ff', '#ffffff'];
const GRAVITY = 900;

/** 场景内消息气泡。 */
export class Toast {
  #element;
  #timer = null;

  constructor(element) {
    this.#element = element;
  }

  show(text, tone = 'info', durationMs = DEFAULT_DURATION_MS) {
    clearTimeout(this.#timer);
    this.#element.textContent = text;
    this.#element.dataset.tone = tone;
    this.#element.classList.remove('is-visible');
    void this.#element.offsetWidth;
    this.#element.classList.add('is-visible');
    this.#timer = setTimeout(() => this.#element.classList.remove('is-visible'), durationMs);
  }
}

/** 完成任务时的彩纸庆祝效果。 */
export class Confetti {
  #canvas;
  #context;
  #pieces = [];
  #isRunning = false;
  #lastTime = 0;

  constructor(canvas) {
    this.#canvas = canvas;
    this.#context = canvas.getContext('2d');
  }

  burst(count = 90) {
    this.#resize();
    const { width, height } = this.#canvas;
    for (let i = 0; i < count; i += 1) {
      this.#pieces.push({
        x: width / 2 + (Math.random() - 0.5) * width * 0.3,
        y: height * 0.55,
        vx: (Math.random() - 0.5) * 900,
        vy: -500 - Math.random() * 700,
        rotation: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 12,
        size: 6 + Math.random() * 8,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        life: 2.2 + Math.random(),
      });
    }
    if (!this.#isRunning) this.#start();
  }

  #resize() {
    const ratio = window.devicePixelRatio || 1;
    this.#canvas.width = this.#canvas.clientWidth * ratio;
    this.#canvas.height = this.#canvas.clientHeight * ratio;
  }

  #start() {
    this.#isRunning = true;
    this.#lastTime = performance.now();
    requestAnimationFrame((time) => this.#frame(time));
  }

  #frame(time) {
    const dt = Math.min(0.05, (time - this.#lastTime) / 1000);
    this.#lastTime = time;
    this.#context.clearRect(0, 0, this.#canvas.width, this.#canvas.height);
    this.#pieces = this.#pieces.filter((piece) => piece.life > 0);
    this.#pieces.forEach((piece) => this.#drawPiece(piece, dt));
    if (this.#pieces.length > 0) requestAnimationFrame((next) => this.#frame(next));
    else this.#isRunning = false;
  }

  #drawPiece(piece, dt) {
    piece.life -= dt;
    piece.vy += GRAVITY * dt;
    piece.x += piece.vx * dt;
    piece.y += piece.vy * dt;
    piece.rotation += piece.spin * dt;
    const context = this.#context;
    context.save();
    context.globalAlpha = Math.min(1, piece.life);
    context.translate(piece.x, piece.y);
    context.rotate(piece.rotation);
    context.fillStyle = piece.color;
    context.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2);
    context.restore();
  }
}
