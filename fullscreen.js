import { isTouchDevice } from './touch.js';

// On phones the browser's address bar takes room away from the game. Browsers only allow
// full screen after a tap, so it begins with the taps that lead to a game. iPhones do not
// offer it to web pages at all, only to those opened from the home screen.

const KEY = 'curve-fieber-fullscreen';
const STARTS = '#create-room, #join-room, #open-local, #invite-online, #play-button, #start-online';

export function setUpFullscreen(ui) {
  const root = document.documentElement;
  const enter = root.requestFullscreen || root.webkitRequestFullscreen;
  const possible = !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !!enter;
  const opened = navigator.standalone || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;
  if (!isTouchDevice() || (opened && !document.fullscreenElement)) return;

  if (!possible) {
    // The hint only helps where the page itself can go to the home screen.
    if (/iPhone|iPod/.test(navigator.userAgent) && window.top === window) document.querySelector('#fullscreen-hint').classList.remove('hidden');
    return;
  }

  let on = true;
  try { on = localStorage.getItem(KEY) !== 'off'; } catch { /* private mode */ }
  const active = () => document.fullscreenElement || document.webkitFullscreenElement;
  const start = () => {
    if (!on || active()) return;
    try { enter.call(root, { navigationUI: 'hide' })?.catch?.(() => {}); } catch { /* goes on without */ }
  };
  const row = document.querySelector('#fullscreen-row');
  const button = document.querySelector('#fullscreen-switch');
  const show = () => {
    ui.showOption(button, on);
    button.setAttribute('aria-checked', on);
  };
  row.classList.remove('hidden');
  show();
  button.addEventListener('click', () => {
    on = !on;
    try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* private mode */ }
    show();
    if (on) start();
    else if (active()) (document.exitFullscreen || document.webkitExitFullscreen).call(document)?.catch?.(() => {});
  });
  document.addEventListener('click', event => { if (event.target.closest?.(STARTS)) start(); }, true);
}
