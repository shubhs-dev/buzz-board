// The host's main screen: join bar, board, teams band and the result line.
import { $, esc, money } from '../util.js';
import { STATUS } from '../sync.js';
import { team, total, result, nextTurn } from '../game.js';
import { ctx, save } from './state.js';
import { broadcast } from './realtime.js';
import { open, openFinal, openTb } from './clue.js';
import { applyLook } from './settings.js';

const joinURL = () => location.origin + location.pathname + '?room=' + ctx.S.room;

export function drawJoin() {
  const { S, players, status } = ctx;
  const n = Object.values(players).length,
    ok = status === 'live' || status === 'local';
  $('join').innerHTML =
    `<span>Room code</span><span class="code">${esc(S.room)}</span><small>Join at ${esc(joinURL())}</small>
      <button type="button" class="sm" id="copyurl">Copy link</button><span class="pill${ok ? ' ok' : ''}">${esc(STATUS[status] || '')}${ok ? ' · ' + n + ' player' + (n === 1 ? '' : 's') : ''}</span>`;
  $('copyurl').onclick = () => {
    navigator.clipboard?.writeText(joinURL()).then(
      () => ($('copyurl').textContent = 'Copied'),
      () => {},
    );
  };
  document
    .querySelectorAll('[data-mode]')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === S.mode)));
}

export function drawBoard() {
  const { S, Q } = ctx;
  const n = Q.categories.length;
  $('board').style.gridTemplateColumns = `repeat(${n},minmax(0,1fr))`;
  const h = Q.categories.map((c) => `<div class="cat" role="columnheader">${esc(c.title)}</div>`).join('');
  let t = '';
  for (let r = 0; r < 5; r++)
    for (let c = 0; c < n; c++) {
      const k = c + '-' + r,
        u = S.used.includes(k),
        v = 100 * (r + 1);
      t += `<button type="button" class="tile${u ? ' used' : ''}" data-k="${k}" aria-label="${esc(Q.categories[c].title)} for ${v}${u ? ', played' : ''}">${u ? 'played' : v}</button>`;
    }
  $('board').innerHTML = h + t;
}

export function drawTeams() {
  const { S, Q, players } = ctx;
  if (!team(S, S.turn)) S.turn = S.teams[0].id;
  const who = (id) =>
    Object.values(players)
      .filter((p) => p.team === id)
      .map((p) => p.name);
  $('teams').style.setProperty('--n', S.teams.length);
  $('teams').innerHTML =
    S.teams
      .map((t) => {
        const s = total(S, Q, t.id),
          w = who(t.id);
        return `<div class="team${t.id === S.turn ? ' picking' : ''}">
      <input id="team-${t.id}" value="${esc(t.n)}" aria-label="Team name" maxlength="28">
      <button type="button" class="x" data-rm="${t.id}" aria-label="Remove ${esc(t.n)}"${S.teams.length < 2 ? ' hidden' : ''}>×</button>
      <div class="score${s < 0 ? ' neg' : ''}">${money(s)}</div>${t.id === S.turn ? '<span class="tag">Picks next</span>' : ''}
      <div class="who">${w.length ? esc(w.join(', ')) : 'No players yet'}</div></div>`;
      })
      .join('') + `<button type="button" class="addteam" id="addteam">+ Add team</button>`;
  $('turn').innerHTML =
    `<span><b>${esc(team(S, S.turn).n)}</b> picks next</span><button type="button" class="btn" id="skip">Pass to next team</button>`;
  const R = result(S, Q);
  $('winner').innerHTML = R.text
    ? esc(R.text) +
      (R.action ? `<button type="button" class="wbtn" id="${R.action.id}">${R.action.label}</button>` : '')
    : '';
  drawJoin();
}

export function render() {
  applyLook();
  drawBoard();
  drawTeams();
  $('msg').textContent = ctx.msg;
  save();
}

export function initBoard() {
  $('board').addEventListener('click', (e) => {
    const b = e.target.closest('.tile');
    if (b) {
      ctx.lastTile = b.dataset.k;
      open(b.dataset.k);
    }
  });

  document.addEventListener('click', (e) => {
    const { S } = ctx;
    if (e.target.closest('#skip')) {
      nextTurn(S);
      render();
    }
    if (e.target.closest('#fin')) return openFinal();
    if (e.target.closest('#tb')) return openTb();
    const md = e.target.closest('[data-mode]');
    if (md) {
      S.mode = md.dataset.mode;
      save();
      drawJoin();
      broadcast();
    }
  });

  $('teams').addEventListener('click', (e) => {
    const { S } = ctx;
    if (e.target.closest('#addteam')) {
      const id = S.nid++;
      S.teams.push({ id, n: 'Team ' + id });
      render();
      broadcast();
      const i = $('team-' + id);
      if (i) {
        i.focus();
        i.select();
      }
      return;
    }
    const x = e.target.closest('[data-rm]');
    if (x) {
      const id = +x.dataset.rm;
      if (S.turn === id) nextTurn(S);
      S.teams = S.teams.filter((t) => t.id !== id);
      for (const k in S.marks) delete S.marks[k][id];
      delete S.fin.w[id];
      delete S.fin.m[id];
      if (S.tbw === id) S.tbw = 0;
      render();
      broadcast();
    }
  });

  // Team names are saved as they are typed, and sent to players when the field is left
  $('teams').addEventListener('input', (e) => {
    const i = e.target.closest('input');
    if (!i) return;
    const t = ctx.S.teams.find((x) => 'team-' + x.id === i.id);
    if (t) {
      t.n = i.value.trim() || 'Team ' + t.id;
      save();
    }
  });
  $('teams').addEventListener('change', () => {
    render();
    broadcast();
  });
}
