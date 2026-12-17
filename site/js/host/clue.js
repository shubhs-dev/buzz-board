// The host's clue screen: a tile's clue, a Wager tile, the Final round and tiebreakers, with the timer, buzzers and
// marking. ctx.cur says what is open:
//   a tile:      {k, c, r, v, q, a, num, dd, fresh, stage, winner}; stage 0 = choosing a Wager raise, 1 = clue, 2 = response
//   Final round: {kind: 'final', stage}; stage 0 = wagers, 1 = clue, 2 = response and marks
//   tiebreaker:  {kind: 'tb', stage, teams}; stage 1 = clue, 2 = who was closest
import { $, esc, money } from '../util.js';
import { tbList } from '../quiz.js';
import {
  clue,
  team,
  isDD,
  BOOSTS,
  boosted,
  val,
  pts,
  boardTotal,
  finalPts,
  names,
  tbClue,
  result,
  nextTurn,
} from '../game.js';
import { ctx, save, noBuzz } from './state.js';
import { broadcast } from './realtime.js';
import { drawTeams, render } from './board.js';

/* opening and closing */

export function open(k) {
  const { S, Q } = ctx;
  const c = clue(Q, k),
    used = S.used.includes(k),
    dd = isDD(S, k);
  ctx.cur = { k, ...c, dd, fresh: !used, stage: used ? 2 : dd ? 0 : 1, winner: 0 };
  if (dd && !used) S.ddTeam[k] = S.turn;
  ctx.B = { clue: used ? null : k, armed: !used && !dd && S.mode === 'buzz', locked: [], first: null };
  stopTimer();
  ctx.tm.left = S.secs;
  ctx.tm.ran = false;
  ctx.tm.ans = false;
  showOv();
  drawOv();
  broadcast();
}

function showOv() {
  $('ov').classList.add('on');
  document.body.style.overflow = 'hidden';
}

function hideOv() {
  $('ov').classList.remove('on');
  document.body.style.overflow = '';
}

function resetClock() {
  stopTimer();
  ctx.tm.left = ctx.S.secs;
  ctx.tm.ran = false;
  ctx.tm.ans = false;
}

export function openFinal() {
  const { S, Q } = ctx;
  if (!Q.final) return;
  if (S.fin.stage < 0) S.fin.stage = 0;
  ctx.cur = { kind: 'final', stage: S.fin.stage };
  ctx.B = noBuzz();
  resetClock();
  showOv();
  save();
  drawOv();
  broadcast();
}

export function openTb() {
  const { S, Q } = ctx;
  const R = result(S, Q);
  if (!R.tied) return;
  ctx.cur = { kind: 'tb', stage: tbClue(S, Q) ? 1 : 2, teams: R.tied };
  ctx.B = noBuzz();
  resetClock();
  showOv();
  drawOv();
  broadcast();
}

function close() {
  const { S, cur } = ctx;
  if (cur && cur.kind) {
    stopTimer();
    hideOv();
    ctx.cur = null;
    ctx.B = noBuzz();
    broadcast();
    render();
    return;
  }
  stopTimer();
  // After a tile has been played, whoever got it right picks next; otherwise the turn moves on.
  if (cur && cur.fresh && S.used.includes(cur.k)) {
    if (cur.winner && team(S, cur.winner)) S.turn = cur.winner;
    else nextTurn(S);
  }
  hideOv();
  ctx.cur = null;
  ctx.B = noBuzz();
  broadcast();
  render();
  const b = ctx.lastTile && document.querySelector(`.tile[data-k="${ctx.lastTile}"]`);
  if (b) b.focus();
}

/* timer */

// A clue that is open for buzzing (not a Wager tile or an Everyone writes clue)
const buzzClue = () => !!(ctx.cur && ctx.B.clue && ctx.S.mode === 'buzz');

function timerHTML() {
  const { tm } = ctx;
  if (buzzClue() && !tm.ans) return '<div class="timer" id="timer" hidden></div>';
  const done = tm.ran && tm.left <= 0;
  return `<div class="timer${done ? ' done' : ''}" id="timer" aria-live="polite"><span class="tnum">${done ? 'Time!' : tm.left + 's'}</span>${tm.ans ? '<span class="tlab">to answer</span>' : ''}
      <button type="button" class="sm go" id="tgo">${tm.id || tm.ans ? 'Restart' : 'Start timer'}</button>
      ${tm.ans ? '' : '<button type="button" class="sm" id="tdown" aria-label="Ten seconds less">−10</button><button type="button" class="sm" id="tup" aria-label="Ten seconds more">+10</button>'}</div>`;
}

const drawTimer = () => {
  const el = $('timer');
  if (el) el.outerHTML = timerHTML();
};

// The answer clock starts on each buzz; the normal timer (S.secs) is started by hand.
export const ANSWER_SECS = 10;

export function startTimer(secs, ans) {
  const { tm } = ctx;
  stopTimer();
  tm.ans = !!ans;
  tm.left = secs || ctx.S.secs;
  tm.ran = true;
  tm.id = setInterval(() => {
    tm.left--;
    if (tm.left <= 0) {
      tm.left = 0;
      clearInterval(tm.id);
      tm.id = 0;
    }
    drawTimer();
  }, 1000);
  drawTimer();
}

function stopTimer() {
  const { tm } = ctx;
  if (tm.id) {
    clearInterval(tm.id);
    tm.id = 0;
  }
}

const restartTimer = () => {
  if (ctx.tm.ans) startTimer(ANSWER_SECS, true);
  else if (!buzzClue()) startTimer();
};

function resetTimer() {
  const { tm } = ctx;
  stopTimer();
  tm.ans = false;
  tm.left = ctx.S.secs;
  tm.ran = false;
  drawTimer();
}

/* drawing */

function finalHTML() {
  const { S, Q, cur } = ctx;
  const F = Q.final,
    st = cur.stage;
  let h = `<div class="ovtop"><span>Final round · <b>${esc(F.category)}</b></span><button type="button" class="btn" id="back">Back to board</button></div><div class="mid"><div class="dd">Final round</div>`;
  if (st === 0) {
    h += `<p id="qtext">The category is ${esc(F.category)}</p>
      <p class="rule">Each team writes a secret wager: from 0 up to its score. Teams on 0 or less wager 0. Type the wagers in, then show the clue.${F.number ? ' This one has a number for an answer: the closest team wins its wager, and every other team loses theirs.' : ''}</p>
      <div class="arow">${S.teams
        .map((t) => {
          const s = boardTotal(S, Q, t.id),
            mx = Math.max(s, 0);
          return `<div class="aw"><span>${esc(t.n)}</span><em>${money(s)}</em>
        <label class="fw" for="fw-${t.id}">Wager <input id="fw-${t.id}" type="number" inputmode="numeric" min="0" max="${mx}" step="100" value="${Math.min(S.fin.w[t.id] ?? 0, mx)}"${mx ? '' : ' disabled'}><small>up to ${money(mx)}</small></label></div>`;
        })
        .join('')}</div>
      <p class="werr" id="werr" role="alert"></p>
      <button type="button" class="big" id="go">Show the clue</button>`;
  } else {
    h += `<p id="qtext">${esc(F.clue)}</p>`;
    if (st === 1)
      h += `<div class="row">${timerHTML()}</div><button type="button" class="big" id="go">Show the response</button>`;
    else h += `<div class="resp">${esc(F.response)}</div><div class="award" id="award"></div>`;
  }
  return (
    h +
    `</div><div class="ovfoot"><span class="hint">${st === 1 ? 'T starts the timer. ' : ''}Space or Enter moves on. Esc goes back to the board.</span></div>`
  );
}

function drawFinalAward() {
  const { S, Q } = ctx;
  const el = $('award');
  if (!el) return;
  el.innerHTML = `<h3>Mark each team</h3>${Q.final.number ? '<p class="rule">Number answer: mark the closest team Right and every other team Wrong. A tie for closest is Right for both.</p>' : ''}<div class="arow">${S.teams
    .map((t) => {
      const w = S.fin.w[t.id] || 0,
        m = S.fin.m[t.id],
        p = finalPts(S, t.id);
      return `<div class="aw"><span>${esc(t.n)} · wagered ${money(w)}</span><em>${m ? (p > 0 ? '+' : '') + money(p) : ''}</em>
      <div class="mks"><button type="button" class="mk r" data-fm="r" data-t="${t.id}" aria-pressed="${m === 'r'}">Right +${w}</button><button type="button" class="mk w" data-fm="w" data-t="${t.id}" aria-pressed="${m === 'w'}">Wrong −${w}</button></div></div>`;
    })
    .join('')}</div>`;
}

function tbHTML() {
  const { S, Q, cur } = ctx;
  const c = tbClue(S, Q),
    tied = cur.teams.map((id) => team(S, id)).filter(Boolean),
    nm = esc(names(tied));
  let h = `<div class="ovtop"><span>Tiebreaker</span><button type="button" class="btn" id="back">Back to board</button></div><div class="mid"><div class="dd">Tiebreaker</div>`;
  if (c)
    h += `<p id="qtext">${esc(c.clue)}</p><p class="rule">Only ${nm} answer. Each team writes a number; the closest wins. Scores don't change.</p>`;
  else
    h += `<p id="qtext">Ask a tiebreaker of your own: a number question, closest answer wins.</p><p class="rule">Only ${nm} answer. ${tbList(Q).length ? 'That was the last tiebreaker in the quiz file.' : 'The quiz file has no tiebreaker clues.'}</p>`;
  if (cur.stage === 1)
    h += `<div class="row">${timerHTML()}</div><button type="button" class="big" id="go">Show the response</button>`;
  else {
    if (c) h += `<div class="resp">${esc(c.response)}</div>`;
    h += `<div class="award"><h3>Who was closest?</h3><div class="mks">${tied.map((t) => `<button type="button" class="mk" data-tbw="${t.id}" aria-pressed="${S.tbw === t.id}">${esc(t.n)}</button>`).join('')}</div></div>`;
    if (c)
      h += `<button type="button" class="btn" id="tbnext" style="align-self:flex-start">Still tied: next tiebreaker</button>`;
  }
  return (
    h +
    `</div><div class="ovfoot"><span class="hint">${cur.stage === 1 ? 'T starts the timer. ' : ''}Esc goes back to the board.</span></div>`
  );
}

// A tile's clue screen
function tileHTML() {
  const { S, Q, B, cur } = ctx;
  const cat = Q.categories[cur.c];
  let h = `<div class="ovtop"><span>${esc(cat.title)} · <b>${money(cur.v)}</b></span><button type="button" class="btn" id="back">Back to board</button></div><div class="mid">`;
  if (cur.dd)
    h += `<div class="dd">Wager tile${cur.stage > 0 && S.boost[cur.k] != null ? ' · +' + S.boost[cur.k] + '%' : ''}</div>`;
  if (cur.stage === 0) {
    const tid = S.ddTeam[cur.k];
    const b = S.boost[cur.k];
    h += `<p id="qtext">Wager tile! Only the team that picked this tile answers. They choose how far to raise it before seeing the clue.</p>
      <div class="form"><label for="ddteam">Team <select id="ddteam">${S.teams.map((t) => `<option value="${t.id}"${t.id === tid ? ' selected' : ''}>${esc(t.n)}</option>`).join('')}</select></label></div>
      <div class="boosts" role="group" aria-label="Raise">${BOOSTS.map((x) => `<button type="button" data-boost="${x}" aria-pressed="${b === x}">+${x}%</button>`).join('')}</div>
      <p class="worth" id="worth">${b == null ? `Pick a raise: the ${money(cur.v)} tile pays more, and a wrong answer costs the same.` : `Right: +${money(boosted(cur.v, b))}. Wrong: −${money(boosted(cur.v, b))}.`}</p>
      <p class="werr" id="werr" role="alert"></p>
      <button type="button" class="big" id="go">Show the clue</button>`;
  } else {
    h += `<p id="qtext">${esc(cur.q)}</p>`;
    if (cur.stage === 1) {
      h += `<div class="row">${timerHTML()}</div>`;
      if (B.clue && S.mode === 'buzz') h += `<div class="bz" id="bz"></div>`;
      h += `<button type="button" class="big" id="go">Show the response</button>`;
    } else h += `<div class="resp">${esc(cur.a)}</div><div class="award" id="award"></div>`;
  }
  h += `</div><div class="ovfoot"><span class="hint">${cur.stage === 1 ? (buzzClue() ? 'A buzz starts a 10-second answer clock; T restarts it. ' : 'T starts the timer. ') : ''}Space or Enter moves on. Esc goes back to the board.</span></div>`;
  return h;
}

function drawOv() {
  const { cur } = ctx;
  if (cur.kind) {
    $('ovin').innerHTML = cur.kind === 'final' ? finalHTML() : tbHTML();
    if (cur.kind === 'final' && cur.stage === 2) drawFinalAward();
    const f = document.querySelector('#ovin input:not(:disabled)') || $('go') || $('back');
    if (f) {
      f.focus();
      if (f.select) f.select();
    }
    return;
  }
  $('ovin').innerHTML = tileHTML();
  if (cur.stage === 2) drawAward();
  drawBuzz();
  const f = $('go') || $('back');
  if (f) f.focus();
}

export function drawBuzz() {
  const { S, B, cur } = ctx;
  const el = $('bz');
  if (!el || !cur) return;
  const v = cur.v;
  if (B.first) {
    el.innerHTML = `<div class="first"><b>${esc((team(S, B.first.team) || { n: '?' }).n)}</b><small>${esc(B.first.name)} buzzed first</small></div>
      <div class="mks" style="flex:1"><button type="button" class="mk solid" data-bz="r">Right +${v}</button><button type="button" class="mk" data-bz="w">Wrong −${v}</button><button type="button" class="mk" data-bz="x">Didn't answer (no change)</button></div>`;
  } else {
    const lk = B.locked.map((id) => (team(S, id) || { n: '?' }).n);
    el.innerHTML = `<span class="state">${B.armed ? 'Buzzers are open' : 'Buzzers are closed'}</span>${lk.length ? `<small>Locked out: ${esc(lk.join(', '))}</small>` : ''}
      <button type="button" class="btn" id="bztoggle">${B.armed ? 'Close buzzers' : 'Reopen buzzers'}</button>`;
  }
}

// Marks for a tile's response: every team, or only the Wager tile's team
function drawAward() {
  const { S, Q, cur } = ctx;
  const el = $('award');
  if (!el) return;
  const k = cur.k,
    dd = isDD(S, k),
    v = val(S, Q, k),
    mk = S.marks[k] || {};
  const numRule = cur.num && !dd && (S.cm[k] || 'write') === 'write';
  const rows = dd ? S.teams.filter((t) => t.id === S.ddTeam[k]) : S.teams;
  const opts = numRule
    ? [
        ['r', 'Exact or closest +' + v],
        ['n', 'No points'],
      ]
    : [
        ['r', 'Right +' + v],
        ['w', 'Wrong −' + v],
        ['n', 'No answer'],
      ];
  const head = dd
    ? S.boost[k] != null
      ? `Wager tile: ${esc((rows[0] || { n: '' }).n)} raised by ${S.boost[k]}%, worth ${money(v)}`
      : `Wager tile: ${esc((rows[0] || { n: '' }).n)} wagered ${money(v)}`
    : S.cm[k] === 'buzz'
      ? 'Marks for this clue (change any if needed)'
      : 'Mark each team';
  el.innerHTML = `<h3>${head}</h3>${numRule ? '<p class="rule">Number clue: an exact answer scores. If nobody is exact, mark the closest team. Nobody loses points.</p>' : ''}
    <div class="arow">${rows
      .map((t) => {
        const p = pts(S, Q, k, t.id);
        return `<div class="aw"><span>${esc(t.n)}</span><em>${mk[t.id] ? (p > 0 ? '+' : '') + money(p) : ''}</em>
      <div class="mks">${opts.map(([m, l]) => `<button type="button" class="mk ${m}" data-t="${t.id}" data-m="${m}" aria-pressed="${mk[t.id] === m}">${l}</button>`).join('')}</div></div>`;
      })
      .join('')}</div>`;
}

/* moving on and marking */

// Space, Enter or the big button: the next stage of whatever is open
function advance() {
  const { S, B, cur } = ctx;
  if (!cur) return;
  if (cur.kind === 'final') {
    if (cur.stage === 0) {
      const w = {};
      for (const t of S.teams) {
        const mx = Math.max(boardTotal(S, ctx.Q, t.id), 0),
          inp = $('fw-' + t.id),
          v = Number(inp.value);
        if (!Number.isInteger(v) || v < 0 || v > mx) {
          $('werr').textContent = `${t.n}'s wager must be a whole number from 0 to ${money(mx)}.`;
          inp.focus();
          inp.select();
          return;
        }
        w[t.id] = v;
      }
      S.fin.w = w;
      S.fin.stage = cur.stage = 1;
    } else if (cur.stage === 1) {
      stopTimer();
      S.fin.stage = cur.stage = 2;
    } else return;
    save();
    drawOv();
    broadcast();
    drawTeams();
    return;
  }
  if (cur.kind === 'tb') {
    if (cur.stage === 1) {
      stopTimer();
      cur.stage = 2;
      drawOv();
      broadcast();
    }
    return;
  }
  if (cur.stage === 0) {
    if (S.boost[cur.k] == null) {
      $('werr').textContent = "Pick the team's raise first.";
      const b = document.querySelector('[data-boost]');
      if (b) b.focus();
      return;
    }
    S.ddTeam[cur.k] = +$('ddteam').value;
    cur.stage = 1;
  } else if (cur.stage === 1) {
    stopTimer();
    cur.stage = 2;
    if (!S.used.includes(cur.k)) S.used.push(cur.k);
    // How the clue was played decides how number clues score: buzz, write or dd (Wager tile)
    if (!S.cm[cur.k]) S.cm[cur.k] = cur.dd ? 'dd' : B.clue && S.mode === 'buzz' ? 'buzz' : 'write';
    B.armed = false;
  } else return;
  save();
  drawOv();
  broadcast();
  drawTeams();
}

// The host marks the first buzz: r = right, w = wrong, x = didn't answer
function judge(r) {
  const { S, B, cur } = ctx;
  if (!B.first || !cur) return;
  resetTimer();
  const k = cur.k,
    tid = B.first.team;
  S.marks[k] = S.marks[k] || {};
  S.cm[k] = 'buzz';
  if (r === 'x') {
    B.locked.push(tid);
    B.first = null;
  } else {
    S.marks[k][tid] = r;
    if (r === 'r') {
      cur.winner = tid;
      save();
      drawTeams();
      return advance();
    }
    // A wrong answer locks the team out and reopens the buzzers for the rest
    B.locked.push(tid);
    B.first = null;
  }
  B.armed = B.locked.length < S.teams.length;
  save();
  drawTeams();
  drawBuzz();
  broadcast();
}

/* events */

export function initClueScreen() {
  $('ovin').addEventListener('change', (e) => {
    if (e.target.id === 'ddteam' && ctx.cur) {
      ctx.S.ddTeam[ctx.cur.k] = +e.target.value;
      save();
      broadcast();
    }
  });

  $('ovin').addEventListener('click', (e) => {
    const { S, B, cur, tm } = ctx;
    const bb = e.target.closest('[data-boost]');
    if (bb && cur && cur.dd && cur.stage === 0) {
      S.boost[cur.k] = +bb.dataset.boost;
      S.ddTeam[cur.k] = +$('ddteam').value;
      save();
      drawOv();
      broadcast();
      const n = document.querySelector(`[data-boost="${bb.dataset.boost}"]`);
      if (n) n.focus();
      return;
    }
    if (e.target.closest('#back')) return close();
    const fm = e.target.closest('[data-fm]');
    if (fm && cur && cur.kind === 'final') {
      const id = +fm.dataset.t;
      if (S.fin.m[id] === fm.dataset.fm) delete S.fin.m[id];
      else S.fin.m[id] = fm.dataset.fm;
      save();
      drawFinalAward();
      drawTeams();
      broadcast();
      return;
    }
    const tw = e.target.closest('[data-tbw]');
    if (tw && cur && cur.kind === 'tb') {
      const id = +tw.dataset.tbw;
      S.tbw = S.tbw === id ? 0 : id;
      save();
      drawOv();
      drawTeams();
      broadcast();
      return;
    }
    if (e.target.closest('#tbnext') && cur && cur.kind === 'tb') {
      S.tbi++;
      S.tbw = 0;
      cur.stage = tbClue(S, ctx.Q) ? 1 : 2;
      resetClock();
      save();
      drawOv();
      drawTeams();
      broadcast();
      return;
    }
    if (e.target.closest('#go')) return advance();
    if (e.target.closest('#tgo')) return restartTimer();
    const d = e.target.closest('#tdown,#tup');
    if (d) {
      S.secs = Math.min(180, Math.max(10, S.secs + (d.id === 'tup' ? 10 : -10)));
      save();
      if (!tm.id && !tm.ans) {
        tm.left = S.secs;
        tm.ran = false;
      }
      drawTimer();
      return;
    }
    if (e.target.closest('#bztoggle')) {
      B.armed = !B.armed;
      drawBuzz();
      broadcast();
      return;
    }
    const bz = e.target.closest('[data-bz]');
    if (bz) return judge(bz.dataset.bz);
    const m = e.target.closest('.mk[data-m]');
    if (m && cur) {
      const k = cur.k,
        id = +m.dataset.t;
      S.marks[k] = S.marks[k] || {};
      if (S.marks[k][id] === m.dataset.m) delete S.marks[k][id];
      else S.marks[k][id] = m.dataset.m;
      save();
      drawAward();
      drawTeams();
    }
  });

  // Keys on the clue screen: Esc closes, Space or Enter moves on, T (re)starts the timer
  document.addEventListener('keydown', (e) => {
    const { cur } = ctx;
    if (!cur) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      return;
    }
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT') {
      if (e.key === 'Enter') {
        e.preventDefault();
        advance();
      }
      return;
    }
    if ((e.key === 't' || e.key === 'T') && cur.stage === 1) {
      e.preventDefault();
      restartTimer();
      return;
    }
    if ((e.key === ' ' || e.key === 'Enter') && (tag !== 'BUTTON' || e.target.id === 'go')) {
      e.preventDefault();
      advance();
    }
  });
}
