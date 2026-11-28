import { UI } from './ui/ui.js';
import { Game } from './game/game.js';

const ui = new UI();
const game = new Game(ui);

window.__DAYLINE_APP__ = { ui, game };

ui.setLoaderProgress(0, '正在唤醒日光');

game.init((percent, status) => {
  ui.setLoaderProgress(percent, status);
}).catch((error) => {
  console.error('[DAYLINE] boot failed', error);
  const loader = document.getElementById('loader');
  if (loader) {
    const status = document.getElementById('loading-status');
    const meta = loader.querySelector('.loader__meta');
    if (status) status.textContent = '这条线暂时没有接上。';
    if (meta) {
      meta.innerHTML = '<span>请刷新页面重试 / PLEASE REFRESH</span><span>—</span>';
    }
    loader.classList.add('is-error');
  }
});
