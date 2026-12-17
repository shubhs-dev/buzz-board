// Host: the game's title and colours, and the "Title and colours" panel that changes them.
// What the host sets here (S.look) overrides the quiz file's title and theme, which override the defaults.
import { $, esc } from '../util.js';
import { APP, THEMES, isTheme, hex, cleanTitle, paint, quizLook, resolveLook } from '../look.js';
import { ctx, save } from './state.js';
import { broadcast } from './realtime.js';

export const look = () => resolveLook(ctx.S.look, ctx.Q);

// Paints the game's look on the host screen and shows its title
export function applyLook() {
  const L = look(),
    r = paint(L.name, L.accent);
  document.title = L.title;
  $('title').textContent = L.title;
  return r;
}

export const SETTINGS = `<section class="settings" id="settings" aria-labelledby="set-h" hidden>
    <h2 id="set-h">Title and colours</h2>
    <div class="sgrid">
      <label class="sfield" for="set-title">Title<input id="set-title" type="text" maxlength="80" autocomplete="off"></label>
      <fieldset class="sfield"><legend>Theme</legend><div class="themes">${Object.entries(THEMES)
        .map(
          ([k, t]) =>
            `<label class="th"><input type="radio" name="set-theme" value="${k}">${t.label}<span class="sw" aria-hidden="true"><i style="background:${t.bg}"></i><i style="background:${t.tile}"></i><i style="background:${t.accent}"></i></span></label>`,
        )
        .join('')}</div></fieldset>
      <div class="sfield"><label for="set-accent">Accent: the buzzer, highlights and the picking team</label>
        <div class="acc"><input id="set-accent" type="color"><button type="button" class="sm" id="set-themeacc">Use the theme's accent</button></div>
        <small id="set-adj" aria-live="polite"></small></div>
    </div>
    <div class="sfoot"><button type="button" class="btn" id="set-quiz">Use the quiz file's settings</button><button type="button" class="btn" id="set-done">Done</button>
      <p class="src" id="set-src"></p></div>
  </section>`;

// Where each setting comes from, for the line at the bottom of the panel
const from = (own, quiz) => (own ? 'set here' : quiz ? 'from the quiz file' : 'default');
function sources(O, q, L) {
  const accent =
    'accent' in O
      ? hex(O.accent)
        ? 'set here'
        : "the theme's own"
      : q.accent
        ? 'from the quiz file'
        : "the theme's own";
  return `Title: ${from(cleanTitle(O.title), q.title)}. Theme: ${THEMES[L.name].label}, ${from(isTheme(O.theme), q.name)}. Accent: ${accent}.`;
}

export function drawSettings(withTitle) {
  const L = look(),
    q = quizLook(ctx.Q),
    O = ctx.S.look,
    r = applyLook();
  if (withTitle) $('set-title').value = cleanTitle(O.title);
  $('set-title').placeholder = q.title || APP;
  document.querySelectorAll('[name="set-theme"]').forEach((b) => (b.checked = b.value === L.name));
  if ($('set-accent').value !== L.accent) $('set-accent').value = L.accent;
  $('set-adj').innerHTML =
    r.hi !== r.accent
      ? `Where the accent is text or an outline on the page it shows as <code>${esc(r.hi)}</code>, so it stays readable.`
      : '';
  $('set-src').textContent = sources(O, q, L);
  $('set-quiz').disabled = !Object.keys(O).length;
}

function toggleSettings(open) {
  $('settings').hidden = !open;
  $('setbtn').setAttribute('aria-expanded', String(open));
  if (open) {
    drawSettings(true);
    $('set-title').focus();
  } else $('setbtn').focus();
}

const L = () => ctx.S.look;

export function initSettings() {
  // Typing and dragging the colour picker send to players a moment after the last change; other changes go at once.
  let lookT = 0;
  function lookChanged(now) {
    save();
    drawSettings(false);
    clearTimeout(lookT);
    if (now) broadcast();
    else lookT = setTimeout(broadcast, 250);
  }
  $('setbtn').addEventListener('click', () => toggleSettings($('settings').hidden));
  $('set-done').addEventListener('click', () => toggleSettings(false));
  $('settings').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      toggleSettings(false);
    }
  });
  $('set-title').addEventListener('input', (e) => {
    if (cleanTitle(e.target.value)) L().title = e.target.value;
    else delete L().title;
    lookChanged(false);
  });
  $('settings').addEventListener('change', (e) => {
    if (e.target.name === 'set-theme' && isTheme(e.target.value)) {
      L().theme = e.target.value;
      L().accent = null; // the new theme's own accent
      lookChanged(true);
    } else if (e.target.id === 'set-accent') {
      L().accent = hex(e.target.value);
      lookChanged(true);
    }
  });
  $('set-accent').addEventListener('input', (e) => {
    L().accent = hex(e.target.value);
    lookChanged(false);
  });
  $('set-themeacc').addEventListener('click', () => {
    L().accent = null;
    lookChanged(true);
  });
  $('set-quiz').addEventListener('click', () => {
    ctx.S.look = {};
    drawSettings(true);
    lookChanged(true);
    $('set-title').focus();
  });
}
