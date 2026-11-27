import { CircuitModel } from './circuit/circuitModel.js';
import { SoundEffects } from './audio/soundEffects.js';
import { collectDom } from './ui/dom.js';
import { CircuitLabApp } from './app.js';

function showFatalError(error) {
  const viewport = document.querySelector('#viewport');
  if (!viewport) return;
  const message = document.createElement('div');
  message.className = 'fatal';
  message.textContent = `实验加载失败：${error.message}。请使用支持 WebGL 的现代浏览器（Chrome / Edge / Safari）并通过本地服务器打开。`;
  viewport.append(message);
}

function bootstrap() {
  try {
    const app = new CircuitLabApp({ dom: collectDom(document), model: new CircuitModel(), sfx: new SoundEffects() });
    app.start();
    window.circuitLab = app;
  } catch (error) {
    console.error('[CircuitLab] 启动失败', error);
    showFatalError(error);
  }
}

bootstrap();
