// Host screen: loads the saved game and quiz, lays out the page and wires up the parts.
import { $, getJSON, setJSON } from '../util.js';
import { SAMPLE, validQuiz } from '../quiz.js';
import { fresh, validS, upgrade } from '../game.js';
import { ctx, SK, CK } from './state.js';
import { broadcast, startRealtime, startResending } from './realtime.js';
import { render, initBoard } from './board.js';
import { initClueScreen } from './clue.js';
import { SETTINGS, drawSettings, initSettings } from './settings.js';

const PAGE = () => `<main class="wrap">
  <header><h1 id="title"></h1>
    <div class="hbtns"><div class="seg" role="group" aria-label="How teams answer"><button type="button" data-mode="buzz">Buzzers</button><button type="button" data-mode="write">Everyone writes</button></div>
    <label class="btn" for="qfile" style="display:inline-flex;align-items:center">Load quiz file<input id="qfile" type="file" accept=".json,application/json" hidden></label>
    <button class="btn" id="setbtn" type="button" aria-expanded="false" aria-controls="settings">Title and colours</button>
    <button class="btn" id="reset" type="button">New game</button></div></header>
  ${SETTINGS}
  <p class="msg" id="msg" role="status"></p>
  <div class="join" id="join"></div>
  <div class="board" id="board" role="grid" aria-label="Quiz board"></div>
  <section class="teamsband" aria-labelledby="th">
    <div class="thead"><h2 id="th">Teams</h2><div id="turn"></div><p id="winner" role="status"></p></div>
    <div class="teams" id="teams"></div>
    <p class="note">Players open the join link on their laptops, enter the room code and pick a team. In Buzzers mode, showing a clue opens the buzzers; the first buzz locks everyone else out, and a wrong answer locks that team out and reopens the buzzers. In Everyone writes mode, every team writes an answer and you mark each one. Number clues in Everyone writes: an exact answer scores; otherwise mark the closest team, and nobody loses points.</p>
  </section></main>
  <div id="ov" role="dialog" aria-modal="true" aria-labelledby="qtext"><div class="ovin" id="ovin"></div></div>`;

const BAD_FILE =
  'That file isn\'t a quiz file: it needs 1 to 6 categories, each with exactly 5 clues that have "clue" and "response". A "final" needs "category", "clue" and "response", and each tiebreaker needs "clue" and "response".';

// A new game keeps the team names, timer, answer mode and room code, and the title and colours unless a new quiz file
// brings its own.
const newGame = (look) => {
  const { S, Q } = ctx;
  return fresh(
    Q,
    S.teams.map((t) => t.n),
    { secs: S.secs, mode: S.mode, room: S.room, look },
  );
};

export function host() {
  ctx.Q = validQuiz(getJSON(CK)) ? getJSON(CK) : SAMPLE;
  ctx.S = upgrade(validS(getJSON(SK)) ? getJSON(SK) : fresh(ctx.Q), ctx.Q);
  startResending();

  $('app').innerHTML = PAGE();
  initBoard();
  initClueScreen();
  initSettings();

  // New game needs a second click within a few seconds
  let armed = 0;
  $('reset').addEventListener('click', () => {
    const b = $('reset');
    if (!armed) {
      armed = setTimeout(() => {
        armed = 0;
        b.textContent = 'New game';
        b.classList.remove('warn');
      }, 3500);
      b.textContent = 'Click again to wipe scores';
      b.classList.add('warn');
      return;
    }
    clearTimeout(armed);
    armed = 0;
    b.textContent = 'New game';
    b.classList.remove('warn');
    ctx.S = newGame(ctx.S.look);
    ctx.msg = '';
    render();
    broadcast();
  });

  // The quiz file is read here, in the host's browser, and kept in its local storage.
  $('qfile').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    try {
      const q = JSON.parse(await f.text());
      if (!validQuiz(q)) {
        ctx.msg = BAD_FILE;
        $('msg').textContent = ctx.msg;
        return;
      }
      ctx.Q = q;
      setJSON(CK, ctx.Q);
      ctx.S = newGame({});
      ctx.msg = '';
      render();
      if (!$('settings').hidden) drawSettings(true);
      broadcast();
    } catch {
      ctx.msg = 'Could not read that file as JSON.';
      $('msg').textContent = ctx.msg;
    }
    e.target.value = '';
  });

  if (ctx.Q === SAMPLE) ctx.msg = 'Showing the sample quiz. Use "Load quiz file" to load your own quiz.json.';
  render();
  startRealtime();
  // test hook for local checks
  window.__quizHost = {
    get state() {
      return ctx.S;
    },
    get buzz() {
      return ctx.B;
    },
  };
}
