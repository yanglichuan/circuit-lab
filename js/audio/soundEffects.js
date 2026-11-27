const MASTER_VOLUME = 0.5;
const BUZZ_VOLUME = 0.045;

/**
 * 程序化合成音效（Web Audio），零音频文件。首次用户交互后才创建 AudioContext。
 */
export class SoundEffects {
  #context = null;
  #master = null;
  #noiseBuffer = null;
  #buzz = null;
  #isMuted = false;

  get isMuted() { return this.#isMuted; }

  setMuted(isMuted) {
    this.#isMuted = isMuted;
    if (isMuted) this.#stopBuzz();
  }

  switchClick() {
    this.#playNoise({ duration: 0.04, gain: 0.35, filterType: 'highpass', frequency: 2500 });
    this.#playTone({ frequency: 190, endFrequency: 80, duration: 0.09, type: 'triangle', gain: 0.25 });
  }

  snip() {
    this.#playNoise({ duration: 0.05, gain: 0.4, filterType: 'highpass', frequency: 4000 });
    this.#playNoise({ duration: 0.04, gain: 0.3, filterType: 'highpass', frequency: 5000, delay: 0.07 });
  }

  spark() {
    this.#playNoise({ duration: 0.14, gain: 0.32, filterType: 'bandpass', frequency: 3200, q: 0.8 });
  }

  cellDrop() {
    this.#playTone({ frequency: 320, endFrequency: 180, duration: 0.08, type: 'triangle', gain: 0.22, delay: 0.12 });
    this.#playNoise({ duration: 0.05, gain: 0.2, filterType: 'bandpass', frequency: 1800, delay: 0.12 });
  }

  pop() {
    this.#playNoise({ duration: 0.3, gain: 0.7, filterType: 'lowpass', frequency: 1400 });
    this.#playTone({ frequency: 140, endFrequency: 40, duration: 0.25, type: 'sine', gain: 0.4 });
  }

  chime() {
    [660, 880, 1320].forEach((frequency, index) => {
      this.#playTone({ frequency, duration: 0.35, type: 'sine', gain: 0.16, delay: index * 0.09 });
    });
  }

  wrong() {
    this.#playTone({ frequency: 220, endFrequency: 160, duration: 0.22, type: 'square', gain: 0.08 });
  }

  setBuzz(isActive) {
    if (isActive && !this.#isMuted) this.#startBuzz();
    else this.#stopBuzz();
  }

  #getContext() {
    if (this.#isMuted) return null;
    if (!this.#context) {
      const AudioContextClass = window.AudioContext ?? window.webkitAudioContext;
      if (!AudioContextClass) return null;
      this.#context = new AudioContextClass();
      this.#master = this.#context.createGain();
      this.#master.gain.value = MASTER_VOLUME;
      this.#master.connect(this.#context.destination);
    }
    if (this.#context.state === 'suspended') {
      this.#context.resume().catch((error) => console.warn('[SoundEffects] 无法恢复音频', error));
    }
    return this.#context;
  }

  #getNoiseBuffer(context) {
    if (this.#noiseBuffer) return this.#noiseBuffer;
    const buffer = context.createBuffer(1, context.sampleRate, context.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < channel.length; i += 1) channel[i] = Math.random() * 2 - 1;
    this.#noiseBuffer = buffer;
    return buffer;
  }

  #playNoise({ duration, gain, filterType, frequency, q = 1, delay = 0 }) {
    const context = this.#getContext();
    if (!context) return;
    const start = context.currentTime + delay;
    const source = context.createBufferSource();
    source.buffer = this.#getNoiseBuffer(context);
    const filter = context.createBiquadFilter();
    Object.assign(filter, { type: filterType });
    filter.frequency.value = frequency;
    filter.Q.value = q;
    const amp = context.createGain();
    amp.gain.setValueAtTime(gain, start);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter).connect(amp).connect(this.#master);
    source.start(start);
    source.stop(start + duration + 0.02);
  }

  #playTone({ frequency, endFrequency = frequency, duration, type, gain, delay = 0 }) {
    const context = this.#getContext();
    if (!context) return;
    const start = context.currentTime + delay;
    const oscillator = context.createOscillator();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, start + duration);
    const amp = context.createGain();
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(gain, start + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    oscillator.connect(amp).connect(this.#master);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.02);
  }

  #startBuzz() {
    if (this.#buzz) return;
    const context = this.#getContext();
    if (!context) return;
    const oscillator = context.createOscillator();
    oscillator.type = 'sawtooth';
    oscillator.frequency.value = 100;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 700;
    const amp = context.createGain();
    amp.gain.setValueAtTime(0.0001, context.currentTime);
    amp.gain.exponentialRampToValueAtTime(BUZZ_VOLUME, context.currentTime + 0.15);
    oscillator.connect(filter).connect(amp).connect(this.#master);
    oscillator.start();
    this.#buzz = { oscillator, amp };
  }

  #stopBuzz() {
    if (!this.#buzz || !this.#context) return;
    const { oscillator, amp } = this.#buzz;
    const now = this.#context.currentTime;
    amp.gain.cancelScheduledValues(now);
    amp.gain.setValueAtTime(amp.gain.value, now);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + 0.15);
    oscillator.stop(now + 0.2);
    this.#buzz = null;
  }
}
