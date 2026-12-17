// Player screen: join a room, pick a team, buzz.
import { $, esc, money, uid, getJSON, setJSON, cleanRoom } from './util.js';
import { connect, STATUS } from './sync.js';
import { APP, THEMES, HEX, SCREEN, isTheme, cleanTitle, paint, ownScreen, lastGameLook, saveGameLook } from './look.js';

export function player() {
  const PK = 'buzz-board-player';
  // Identity is per tab (sessionStorage); localStorage only prefills the name and room.
  let tabP = null;
  try {
    tabP = JSON.parse(sessionStorage.getItem(PK));
  } catch {}
  const P = Object.assign(
    { name: '', team: 0, room: '' },
    tabP ||
      (() => {
        const d = getJSON(PK) || {};
        return { name: d.name || '', room: d.room || '', team: 0 };
      })(),
  );
  if (!P.pid) P.pid = uid();
  const qRoom = cleanRoom(new URLSearchParams(location.search).get('room'));
  if (qRoom && qRoom !== P.room) {
    P.room = qRoom;
    P.team = 0;
  }

  // T: the connection. H: the latest state from the host. myBuzz: the clue this player buzzed on.
  let T = null,
    H = null,
    status = '',
    myBuzz = null,
    joined = false,
    helloT = 0,
    waitT = 0,
    waited = false;
  const save = () => {
    try {
      sessionStorage.setItem(PK, JSON.stringify(P));
    } catch {}
    setJSON(PK, { name: P.name, room: P.room });
  };
  const hello = () => T && T.send({ k: 'hello', pid: P.pid, name: P.name, team: P.team });

  // The game's look comes from the host. Until it arrives, use the last one this device saw.
  const G = { ...lastGameLook(), title: '' };
  function showLook() {
    paint(ownScreen() || G.name, G.accent);
    document.title = G.title || APP;
  }
  // Values from the sync are untrusted: unknown themes and anything but #rrggbb are dropped, and the title is escaped
  // when shown.
  function takeLook(m) {
    const name = isTheme(m.theme) ? m.theme : 'ember',
      accent = typeof m.accent === 'string' && HEX.test(m.accent) ? m.accent.toLowerCase() : '',
      title = cleanTitle(m.title);
    if (name === G.name && accent === G.accent && title === G.title) return;
    Object.assign(G, { name, accent, title });
    saveGameLook(name, accent);
    showLook();
  }
  function toggleScreen() {
    try {
      if (ownScreen()) localStorage.removeItem(SCREEN);
      else localStorage.setItem(SCREEN, THEMES[G.name].dark ? 'daylight' : 'ember');
    } catch {}
    showLook();
    render();
    $('screen').focus();
  }
  const screenLabel = () =>
    ownScreen() ? "Use the game's colours" : THEMES[G.name].dark ? 'Light screen' : 'Dark screen';

  function join() {
    if (T) T.close();
    H = null;
    waited = false;
    joined = true;
    G.title = '';
    showLook();
    save();
    T = connect(P.room, onMsg, (s) => {
      status = s;
      if (s === 'live' || s === 'local') hello();
      render();
    });
    clearInterval(helloT);
    helloT = setInterval(hello, 20000);
    clearTimeout(waitT);
    waitT = setTimeout(() => {
      waited = true;
      render();
    }, 6000);
    render();
  }

  function leave() {
    joined = false;
    if (T) T.close();
    T = null;
    render();
  }

  function onMsg(m) {
    if (!m || m.k !== 'state' || m.room !== P.room) return;
    H = m;
    takeLook(m);
    if (m.ask) hello();
    if (myBuzz && myBuzz !== H.clue) myBuzz = null;
    if (P.team && !H.teams.some((t) => t.id === P.team)) {
      P.team = 0;
      save();
    }
    render();
  }

  function buzz() {
    if (!canBuzz()) return;
    if (!T.send({ k: 'buzz', pid: P.pid, name: P.name, team: P.team, clue: H.clue })) return render();
    myBuzz = H.clue;
    if (navigator.vibrate) navigator.vibrate(60);
    render();
  }

  const teamName = (id) => ((H && H.teams.find((t) => t.id === id)) || { n: '?' }).n;
  const online = () => status === 'live' || status === 'local';
  const canBuzz = () =>
    online() &&
    H &&
    H.mode === 'buzz' &&
    H.clue &&
    H.armed &&
    !H.first &&
    P.team &&
    !H.locked.includes(P.team) &&
    myBuzz !== H.clue;

  // What the big button and the line under it say
  function buzzerText() {
    let label = 'Wait',
      st = 'Waiting for the next clue',
      sub = H.label || '',
      won = false;
    if (H.mode === 'final') {
      st =
        ['Final round: write your wager', 'Final round: write your answer', 'Final round: the response is up'][
          H.stage
        ] || 'Final round';
      sub = H.label || '';
    } else if (H.mode === 'tb') {
      const tb = H.tb || [];
      st = tb.includes(P.team)
        ? 'Tiebreaker! Write a number: the closest wins'
        : 'Tiebreaker between ' + tb.map(teamName).join(' and ');
      sub = '';
    } else if (H.clue) {
      if (H.mode !== 'buzz') {
        st = H.dd ? `Wager tile for ${teamName(H.dd)}` : 'Everyone writes this one';
        sub =
          (H.label || '') +
          (H.dd
            ? H.boost != null
              ? ` · raised by ${H.boost}%, worth ${money(H.worth)}`
              : ' · choosing a raise'
            : ' · no buzzing');
      } else if (!online() && !H.first) {
        st = 'Reconnecting… your buzzer is paused';
      } else if (H.first) {
        won = H.first.team === P.team;
        label = won ? 'First!' : 'Wait';
        st = won
          ? H.first.name === P.name
            ? 'You buzzed first!'
            : `${H.first.name} buzzed first for your team`
          : `${teamName(H.first.team)} buzzed first`;
      } else if (H.locked.includes(P.team)) {
        st = 'Your team is locked out for this clue';
      } else if (myBuzz === H.clue) {
        label = 'Sent';
        st = 'Buzz sent…';
      } else if (H.armed) {
        label = 'BUZZ';
        st = 'Buzzers are open!';
      } else st = 'Buzzers are closed';
    } else if (H.banner) {
      st = H.banner;
      sub = '';
    }
    return { label, st, sub, won };
  }

  function render() {
    const app = $('app');
    if (!joined) {
      document.title = APP;
      app.innerHTML = `<main class="pl"><h1>${APP}</h1>
      <form class="card" id="jf"><label for="room">Room code<input id="room" autocomplete="off" maxlength="8" value="${esc(P.room)}" required></label>
      <label for="pname">Your name<input id="pname" autocomplete="nickname" maxlength="28" value="${esc(P.name)}" required></label>
      <button class="big" type="submit">Join</button></form>
      <p class="sub">The room code is on the host's screen.</p></main>`;
      $('jf').addEventListener('submit', (e) => {
        e.preventDefault();
        P.room = cleanRoom($('room').value);
        P.name = $('pname').value.trim().slice(0, 28);
        if (P.room && P.name) join();
      });
      (P.room ? $('pname') : $('room')).focus();
      return;
    }

    const top =
      (G.title ? `<h1 class="gt">${esc(G.title)}</h1>` : '') +
      `<div class="me"><span>${esc(P.name)}${P.team && H ? ' · ' + esc(teamName(P.team)) : ''}</span><span class="pill${status === 'live' || status === 'local' ? ' ok' : ''}">${esc(STATUS[status] || '')} · ${esc(P.room)}</span></div>`;

    if (!H) {
      app.innerHTML = `<main class="pl">${top}<div class="buzzwrap"><p class="status">${waited ? 'No host in this room yet.' : 'Finding the host…'}</p>
      <p class="sub">${waited ? "Check the room code on the host's screen, or wait for the host to open the board." : 'This takes a second or two.'}</p>
      <button class="linkbtn" id="leave" type="button">Change room or name</button></div></main>`;
      $('leave').onclick = leave;
      return;
    }

    if (!P.team) {
      app.innerHTML = `<main class="pl">${top}<div class="card"><h2>Pick your team</h2><div class="picks">${H.teams.map((t) => `<button type="button" data-team="${t.id}">${esc(t.n)}</button>`).join('')}</div></div>
      <button class="linkbtn" id="leave" type="button">Change room or name</button></main>`;
      app.querySelectorAll('[data-team]').forEach(
        (b) =>
          (b.onclick = () => {
            P.team = +b.dataset.team;
            save();
            hello();
            render();
          }),
      );
      $('leave').onclick = leave;
      return;
    }

    const { label, st, sub, won } = buzzerText();
    app.innerHTML = `<main class="pl">${top}<div class="buzzwrap">
      <button class="buzz${won ? ' won' : ''}" id="buzz" type="button"${canBuzz() ? '' : ' disabled'}>${label}</button>
      <p class="status" role="status">${esc(st)}</p><p class="sub">${esc(sub)}${canBuzz() ? ' · or press the space bar' : ''}</p></div>
      <div class="me"><button class="linkbtn" id="chteam" type="button">Change team</button><button class="linkbtn" id="leave" type="button">Leave room</button><button class="linkbtn" id="screen" type="button">${screenLabel()}</button></div></main>`;
    $('buzz').onclick = buzz;
    $('chteam').onclick = () => {
      P.team = 0;
      save();
      hello();
      render();
    };
    $('screen').onclick = toggleScreen;
    $('leave').onclick = leave;
  }

  document.addEventListener('keydown', (e) => {
    if (e.code === 'Space' && joined && e.target.tagName !== 'INPUT') {
      e.preventDefault();
      buzz();
    }
  });
  if (tabP && P.room && P.name) join();
  else render();
}
