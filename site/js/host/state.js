// What the host's modules share. S (the game) and Q (the quiz) are saved in the browser; the rest lasts as long as
// the page.
import { setJSON } from '../util.js';

export const SK = 'buzz-board-host-v1'; // the game
export const CK = 'buzz-board-clues-v1'; // the loaded quiz file

export const noBuzz = () => ({ clue: null, armed: false, locked: [], first: null });

export const ctx = {
  Q: null, // the quiz
  S: null, // the game: teams, scores, used tiles, Wager tiles, Final round, settings
  cur: null, // the clue screen that is open, if any
  B: noBuzz(), // buzzers for the open clue: which clue, open or not, locked-out teams, who buzzed first
  tm: { left: 0, id: 0, ran: false, ans: false }, // the timer: seconds left, interval id, has run, is the answer clock
  T: null, // the connection
  status: '', // connection status, a key of STATUS
  rev: 0, // counts state messages
  players: {}, // pid -> {name, team, seen}
  msg: '', // message bar text
  lastTile: null, // the tile to give focus back to after the clue screen
  actx: null, // AudioContext for the buzz sound
};

export const save = () => setJSON(SK, ctx.S);
