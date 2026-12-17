// Game rules: the saved game (S), scoring, Wager tiles, the Final round and tiebreakers. Plain functions of the game
// and the quiz (Q), with no page access, so they can be tested on their own.
import { money } from './util.js';
import { tbList } from './quiz.js';

const ROOM_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const newRoom = () =>
  Array.from({ length: 5 }, () => ROOM_CHARS[Math.floor(Math.random() * ROOM_CHARS.length)]).join('');

const any = (a) => a[Math.floor(Math.random() * a.length)];

// Two Wager tiles: never on a 100 tile, and in different categories when there is more than one.
export function pickDDs(Q, first) {
  const n = Q.categories.length,
    cells = [];
  for (let c = 0; c < n; c++) for (let r = 1; r < 5; r++) cells.push(c + '-' + r);
  const a = first && cells.includes(first) ? first : any(cells),
    ac = a.split('-')[0];
  return [a, any(cells.filter((k) => k !== a && (n < 2 || k.split('-')[0] !== ac)))];
}

// A new game. keep carries settings over (timer, mode, room code).
export const fresh = (Q, names, keep) => {
  const teams = (names || ['Team 1', 'Team 2', 'Team 3']).map((n, i) => ({ id: i + 1, n }));
  return Object.assign(
    {
      teams,
      used: [],
      dds: pickDDs(Q),
      fin: { stage: -1, w: {}, m: {} },
      tbw: 0,
      tbi: 0,
      marks: {},
      wager: {},
      boost: {},
      ddTeam: {},
      cm: {},
      turn: teams[0].id,
      nid: teams.length + 1,
      secs: 30,
      mode: 'buzz',
      room: newRoom(),
      look: {},
    },
    keep || {},
  );
};

export const validS = (d) =>
  d &&
  Array.isArray(d.teams) &&
  d.teams.length &&
  Array.isArray(d.used) &&
  d.marks &&
  (Array.isArray(d.dds) || typeof d.dd === 'string') &&
  typeof d.room === 'string';

// Fill in what games saved by older versions lack.
export function upgrade(S, Q) {
  if (!Array.isArray(S.dds)) {
    S.dds = pickDDs(Q, S.dd); // games saved with one Wager tile get a second
    delete S.dd;
  }
  S.cm = S.cm || {};
  S.mode = S.mode || 'buzz';
  S.fin = S.fin || { stage: -1, w: {}, m: {} };
  S.boost = S.boost || {};
  S.tbw = S.tbw || 0;
  S.tbi = S.tbi || 0;
  if (!S.look || typeof S.look !== 'object') S.look = {}; // the host's title and colours
  return S;
}

// A tile key is "category-row", e.g. "2-3" is the 400 tile of the third category.
export const clue = (Q, k) => {
  const [c, r] = k.split('-').map(Number),
    x = Q.categories[c].clues[r];
  return { c, r, v: 100 * (r + 1), q: x.clue, a: x.response, num: !!x.number };
};

export const team = (S, id) => S.teams.find((t) => t.id === id);

export function nextTurn(S) {
  const i = S.teams.findIndex((t) => t.id === S.turn);
  S.turn = S.teams[(i + 1) % S.teams.length].id;
}

export const isDD = (S, k) => S.dds.includes(k);

// Wager tile: the team picks a raise before the clue; the tile pays (and costs) its value plus that percentage
export const BOOSTS = [0, 100, 200, 300, 400, 500];
export const boosted = (v, b) => v * (1 + b / 100);

export const val = (S, Q, k) => {
  const c = clue(Q, k);
  if (!isDD(S, k)) return c.v;
  if (S.boost[k] != null) return boosted(c.v, S.boost[k]);
  return S.wager[k] ?? c.v;
};

// Points team `id` got on tile k. Number clues in Everyone writes: an exact or closest answer scores, nobody loses.
export function pts(S, Q, k, id) {
  const m = (S.marks[k] || {})[id];
  if (!m) return 0;
  const c = clue(Q, k),
    v = val(S, Q, k);
  const numRule = c.num && (S.cm[k] || 'write') === 'write' && !isDD(S, k);
  if (m === 'r') return v;
  if (m === 'w' && !numRule) return -v;
  return 0;
}

export const boardTotal = (S, Q, id) => Object.keys(S.marks).reduce((s, k) => s + pts(S, Q, k, id), 0);

// Final round: right adds the wager, wrong takes it off
export const finalPts = (S, id) => {
  const m = S.fin.m[id],
    w = S.fin.w[id] || 0;
  return m === 'r' ? w : m === 'w' ? -w : 0;
};

export const total = (S, Q, id) => boardTotal(S, Q, id) + finalPts(S, id);

export const names = (a) =>
  a.length > 1
    ? a
        .slice(0, -1)
        .map((t) => t.n)
        .join(', ') +
      ' and ' +
      a[a.length - 1].n
    : (a[0] || { n: '' }).n;

export const tbClue = (S, Q) => tbList(Q)[S.tbi] || null;

// Where the game stands once the board is cleared: Final round, a tie to break, or a winner.
// text: what to show; action: a button to offer ({id, label}); over: the game is won; tied: the tied team ids.
export function result(S, Q) {
  if (S.used.length < Q.categories.length * 5) return { text: '' };
  if (Q.final && S.fin.stage < 2)
    return {
      text: S.fin.stage < 0 ? 'Board cleared. Time for the Final round.' : 'The Final round is under way.',
      action: { id: 'fin', label: S.fin.stage < 0 ? 'Start the Final round' : 'Back to the Final round' },
    };
  if (Q.final && S.teams.some((t) => !S.fin.m[t.id]))
    return {
      text: 'Mark every team in the Final round to see the winner.',
      action: { id: 'fin', label: 'Back to the Final round' },
    };
  const sc = S.teams.map((t) => ({ id: t.id, n: t.n, s: total(S, Q, t.id) })),
    top = Math.max(...sc.map((t) => t.s)),
    win = sc.filter((t) => t.s === top);
  if (win.length === 1) return { text: `${win[0].n} wins with ${money(top)}!`, over: true };
  const w = win.find((t) => t.id === S.tbw);
  if (w) return { text: `${w.n} wins the tiebreaker, on ${money(top)}!`, over: true };
  return {
    text: `It's a tie between ${names(win)} on ${money(top)}.`,
    action: { id: 'tb', label: 'Tiebreaker' },
    tied: win.map((t) => t.id),
  };
}
