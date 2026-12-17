// The host's side of the sync: the state sent to players, and hellos and buzzes from them.
import { money } from '../util.js';
import { connect } from '../sync.js';
import { clue, team, val, result } from '../game.js';
import { ctx } from './state.js';
import { drawJoin, drawTeams } from './board.js';
import { drawBuzz, startTimer, ANSWER_SECS } from './clue.js';
import { look } from './settings.js';

// Everything players are told. Clue text, responses, wagers and scores are not in it.
export function hostState() {
  const { S, Q, B, cur } = ctx;
  const c = B.clue ? clue(Q, B.clue) : null,
    dd = cur && cur.dd && cur.stage < 2 ? S.ddTeam[cur.k] : 0,
    R = result(S, Q),
    kind = cur && cur.kind,
    L = look();
  return {
    k: 'state',
    room: S.room,
    rev: ++ctx.rev,
    title: L.title,
    theme: L.name,
    accent: L.accent,
    mode: kind || (cur && cur.dd ? 'dd' : S.mode),
    teams: S.teams.map((t) => ({ id: t.id, n: t.n })),
    stage: cur ? cur.stage : 0,
    tb: kind === 'tb' ? cur.teams : [],
    banner: R.over ? R.text : '',
    clue: B.clue,
    dd,
    boost: dd && S.boost[cur.k] != null ? S.boost[cur.k] : null,
    worth: dd && S.boost[cur.k] != null ? val(S, Q, cur.k) : 0,
    label: c ? Q.categories[c.c].title + ' · ' + money(c.v) : kind === 'final' ? 'Category: ' + Q.final.category : '',
    armed: B.armed,
    locked: B.locked,
    first: B.first ? { name: B.first.name, team: B.first.team } : null,
  };
}

export const broadcast = () => {
  if (ctx.T) ctx.T.send(hostState());
};

function onMsg(m) {
  const { S, B, players } = ctx;
  if (!m || typeof m.pid !== 'string' || m.pid.length > 64) return;
  if (m.k === 'hello' || m.k === 'buzz') {
    players[m.pid] = { name: String(m.name || 'Player').slice(0, 28), team: +m.team || 0, seen: Date.now() };
  }
  if (m.k === 'hello') {
    drawTeams();
    broadcast();
  }
  if (m.k === 'buzz') {
    const tid = +m.team;
    if (S.mode !== 'buzz' || !B.armed || B.first || m.clue !== B.clue || !team(S, tid) || B.locked.includes(tid))
      return;
    B.first = { pid: m.pid, name: players[m.pid].name, team: tid };
    B.armed = false;
    beep();
    broadcast();
    drawBuzz();
    startTimer(ANSWER_SECS, true);
  }
}

function beep() {
  try {
    const a = (ctx.actx = ctx.actx || new AudioContext()),
      o = a.createOscillator(),
      g = a.createGain();
    o.type = 'square';
    o.frequency.value = 660;
    g.gain.setValueAtTime(0.12, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.35);
    o.connect(g).connect(a.destination);
    o.start();
    o.stop(a.currentTime + 0.35);
  } catch {}
}

export function startRealtime() {
  if (ctx.T) ctx.T.close();
  ctx.players = {};
  ctx.T = connect(ctx.S.room, onMsg, (s) => {
    ctx.status = s;
    drawJoin();
    if (s === 'live' || s === 'local') ctx.T.send(Object.assign(hostState(), { ask: true }));
  });
}

export function startResending() {
  // Resend the state now and then for anyone who missed it, and forget players not heard from for a while.
  setInterval(() => {
    broadcast();
    const n = Date.now();
    let gone = false;
    for (const p in ctx.players)
      if (n - ctx.players[p].seen > 65000) {
        delete ctx.players[p];
        gone = true;
      }
    if (gone) drawTeams();
  }, 10000);
}
