// Themes, the accent colour and the game title.
//
// Each theme sets the CSS variables on :root. The accent (--sun) fills the buzzer, highlights and the picking team's
// tag; --sink (text on the accent), --hi (the accent as text or an outline on the page) and --edge (the buzzer's ring)
// are worked out from it so they stay readable whatever colour the host picks.

export const APP = 'Buzz Board';

export const THEMES = {
  ember: {
    label: 'Ember',
    dark: true,
    bg: '#231a24',
    stage: '#35283a',
    tile: '#f6eef2',
    tink: '#5a2348',
    used: '#2b2030',
    uink: '#a58fae',
    ink: '#ffffff',
    onink: '#231a24',
    accent: '#ff8a5c',
  },
  forest: {
    label: 'Forest',
    dark: true,
    bg: '#12261d',
    stage: '#1c3a2c',
    tile: '#eef6ee',
    tink: '#1d5a3c',
    used: '#173024',
    uink: '#8fb3a0',
    ink: '#ffffff',
    onink: '#12261d',
    accent: '#f2c14e',
  },
  graphite: {
    label: 'Graphite',
    dark: true,
    bg: '#1c1d20',
    stage: '#2b2d32',
    tile: '#f1f1ef',
    tink: '#2b2d32',
    used: '#232428',
    uink: '#9a9ca3',
    ink: '#ffffff',
    onink: '#1c1d20',
    accent: '#9be564',
  },
  daylight: {
    label: 'Daylight',
    dark: false,
    bg: '#faf7f2',
    stage: '#ebe4d8',
    tile: '#7a2e4d',
    tink: '#ffffff',
    used: '#ddd3c3',
    uink: '#625547',
    ink: '#2b2230',
    onink: '#ffffff',
    accent: '#a83e07',
  },
};

export const HEX = /^#[0-9a-f]{6}$/i;
export const isTheme = (n) => typeof n === 'string' && Object.hasOwn(THEMES, n);

// "#abc" or "#AABBCC" become "#aabbcc"; anything else is not a colour
export function hex(v) {
  if (typeof v !== 'string') return null;
  v = v.trim().toLowerCase();
  if (/^#[0-9a-f]{3}$/.test(v))
    v =
      '#' +
      v
        .slice(1)
        .split('')
        .map((c) => c + c)
        .join('');
  return HEX.test(v) ? v : null;
}

// A title from the quiz file, the host or the sync: one line, at most 80 characters
export const cleanTitle = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 80) : '');

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function lum(h) {
  const c = rgb(h).map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
// WCAG contrast ratio of two #rrggbb colours
export function contrast(a, b) {
  const x = lum(a),
    y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function mix(a, b, t) {
  const q = rgb(b);
  return (
    '#' +
    rgb(a)
      .map((v, i) =>
        Math.round(v + (q[i] - v) * t)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}
const better = (c, a, b) => (contrast(c, a) >= contrast(c, b) ? a : b);
// The least change towards white (dark themes) or black (Daylight) that reaches `min` against every background
function readable(c, bgs, min, to) {
  const ok = (x) => bgs.every((b) => contrast(x, b) >= min);
  if (ok(c)) return c;
  let lo = 0,
    hi = 1;
  for (let i = 0; i < 16; i++) {
    const m = (lo + hi) / 2;
    if (ok(mix(c, to, m))) hi = m;
    else lo = m;
  }
  return mix(c, to, hi);
}

// The CSS variables for a theme and accent. Unknown themes fall back to Ember, bad accents to the theme's own.
export function themeVars(name, accent) {
  if (!isTheme(name)) name = 'ember';
  const t = THEMES[name],
    a = hex(accent) || t.accent;
  let sink = better(a, t.dark ? t.bg : t.ink, t.dark ? t.ink : t.bg);
  if (contrast(a, sink) < 4.5) sink = better(a, '#000000', '#ffffff');
  const hi = readable(a, [t.bg, t.stage], 4.5, t.dark ? '#ffffff' : '#000000');
  const vars = {
    bg: t.bg,
    stage: t.stage,
    tile: t.tile,
    tink: t.tink,
    used: t.used,
    uink: t.uink,
    ink: t.ink,
    onink: t.onink,
    fg: rgb(t.ink).join(' '),
    sun: a,
    sink,
    hi,
    edge: contrast(a, t.bg) >= 3 ? a : hi,
  };
  return { name, accent: a, hi, scheme: t.dark ? 'dark' : 'light', vars };
}

// The look from a quiz file: "title" and "theme": {"name": "forest", "accent": "#f2c14e"}, both keys optional.
// Values that are not a known theme or a colour are ignored.
export function quizLook(Q) {
  const t = Q.theme && typeof Q.theme === 'object' ? Q.theme : {},
    n = typeof t.name === 'string' ? t.name.trim().toLowerCase() : '';
  return { title: cleanTitle(Q.title), name: isTheme(n) ? n : '', accent: hex(t.accent) || '' };
}

// The game's look. Settings made by the host (L) override the quiz file, which overrides the defaults. Picking a theme
// sets L.accent to null, which means the theme's own accent, until an accent is picked.
export function resolveLook(L, Q) {
  const q = quizLook(Q),
    name = isTheme(L.theme) ? L.theme : q.name || 'ember';
  const accent = ('accent' in L ? hex(L.accent) : q.accent) || THEMES[name].accent;
  return { title: cleanTitle(L.title) || q.title || APP, name, accent };
}

// Paints a look and remembers the colours for this screen, so index.html can paint them again before the next load.
// The host and player screens are cached apart, since one browser can show both.
export const CACHE = 'buzz-board-look';
export const SCREEN = 'buzz-board-screen'; // a player's own light or dark choice; never applies to the host
const GAME = 'buzz-board-game-look'; // the game's theme and accent as a player last received them

export function paint(name, accent) {
  const r = themeVars(name, accent),
    root = document.documentElement;
  for (const k in r.vars) root.style.setProperty('--' + k, r.vars[k]);
  root.style.colorScheme = r.scheme;
  root.dataset.theme = r.name;
  try {
    const all = JSON.parse(localStorage.getItem(CACHE)) || {};
    all[location.hash === '#host' ? 'host' : 'player'] = { vars: r.vars, scheme: r.scheme };
    localStorage.setItem(CACHE, JSON.stringify(all));
  } catch {}
  return r;
}

// A player's own light or dark screen, if they picked one; by default they get the game's theme.
export function ownScreen() {
  try {
    const v = localStorage.getItem(SCREEN);
    return isTheme(v) ? v : '';
  } catch {
    return '';
  }
}

// The game's look as this player last received it, to show before the host's first message arrives
export function lastGameLook() {
  try {
    const c = JSON.parse(localStorage.getItem(GAME)) || {};
    return { name: isTheme(c.name) ? c.name : 'ember', accent: hex(c.accent) || '' };
  } catch {
    return { name: 'ember', accent: '' };
  }
}

export function saveGameLook(name, accent) {
  try {
    localStorage.setItem(GAME, JSON.stringify({ name, accent }));
  } catch {}
}
