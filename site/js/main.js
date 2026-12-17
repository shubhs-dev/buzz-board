// Entry point: the host screen at #host, the player screen otherwise.
import { initThemeToggle } from './theme-toggle.js';
import { player } from './player.js';
import { host } from './host/index.js';

initThemeToggle();
if (location.hash === '#host') host();
else player();
window.addEventListener('hashchange', () => location.reload());
