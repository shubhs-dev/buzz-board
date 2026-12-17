// Entry point: the host screen at #host, the player screen otherwise.
import { player } from './player.js';
import { host } from './host/index.js';

if (location.hash === '#host') host();
else player();
window.addEventListener('hashchange', () => location.reload());
