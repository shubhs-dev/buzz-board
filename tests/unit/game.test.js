import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE } from '../../site/js/quiz.js';
import {
  pickDDs,
  fresh,
  validS,
  upgrade,
  clue,
  nextTurn,
  boosted,
  val,
  pts,
  boardTotal,
  finalPts,
  total,
  names,
  result,
} from '../../site/js/game.js';
import { money, esc } from '../../site/js/util.js';

const Q = SAMPLE; // 2 categories, number clue at 1-4, a Final round and one tiebreaker
const game = (over = {}) => Object.assign(fresh(Q), { dds: ['0-3', '1-2'] }, over);

test('Wager tiles are never on a 100 tile and are in different categories', () => {
  for (let i = 0; i < 500; i++) {
    const [a, b] = pickDDs(Q);
    assert.notEqual(a, b);
    assert.notEqual(a.split('-')[1], '0');
    assert.notEqual(b.split('-')[1], '0');
    assert.notEqual(a.split('-')[0], b.split('-')[0]);
  }
});

test('with one category both Wager tiles share it, and a valid first tile is kept', () => {
  const one = { categories: [Q.categories[0]] };
  const [a, b] = pickDDs(one, '0-2');
  assert.equal(a, '0-2');
  assert.match(b, /^0-[1-4]$/);
  assert.notEqual(b, '0-2');
});

test('a new game has three teams and keeps what it is given', () => {
  const S = fresh(Q, null, { secs: 40, room: 'ABCDE' });
  assert.deepEqual(
    S.teams.map((t) => t.n),
    ['Team 1', 'Team 2', 'Team 3'],
  );
  assert.equal(S.turn, 1);
  assert.equal(S.nid, 4);
  assert.equal(S.secs, 40);
  assert.equal(S.room, 'ABCDE');
  assert.match(fresh(Q).room, /^[A-HJKMNP-Z2-9]{5}$/);
});

test('games saved by older versions are accepted and filled in', () => {
  const old = { teams: [{ id: 1, n: 'A' }], used: [], marks: {}, dd: '1-3', room: 'ABCDE' };
  assert.ok(validS(old));
  const S = upgrade(old, Q);
  assert.equal(S.dds[0], '1-3');
  assert.equal(S.dds.length, 2);
  assert.equal(S.dd, undefined);
  assert.deepEqual(S.fin, { stage: -1, w: {}, m: {} });
  assert.equal(S.mode, 'buzz');
  assert.ok(!validS({ teams: [], used: [], marks: {}, dds: [], room: 'X' }));
  assert.ok(!validS(null));
});

test('a tile key maps to its clue and value', () => {
  assert.deepEqual(clue(Q, '1-4'), {
    c: 1,
    r: 4,
    v: 500,
    q: Q.categories[1].clues[4].clue,
    a: Q.categories[1].clues[4].response,
    num: true,
  });
});

test('right adds the value and wrong takes it off', () => {
  const S = game({ marks: { '0-0': { 1: 'r', 2: 'w', 3: 'n' } } });
  assert.equal(pts(S, Q, '0-0', 1), 100);
  assert.equal(pts(S, Q, '0-0', 2), -100);
  assert.equal(pts(S, Q, '0-0', 3), 0);
  assert.equal(pts(S, Q, '0-0', 4), 0);
});

test('a Wager tile pays its value plus the raise, both ways', () => {
  assert.equal(boosted(400, 200), 1200);
  const S = game({ boost: { '0-3': 200 }, marks: { '0-3': { 1: 'r', 2: 'w' } } });
  assert.equal(val(S, Q, '0-3'), 1200);
  assert.equal(pts(S, Q, '0-3', 1), 1200);
  assert.equal(pts(S, Q, '0-3', 2), -1200);
  // games from before raises stored a plain wager
  assert.equal(val(game({ wager: { '1-2': 750 } }), Q, '1-2'), 750);
});

test('number clues in Everyone writes never cost points, but do when buzzed', () => {
  const S = game({ marks: { '1-4': { 1: 'r', 2: 'w' } }, cm: { '1-4': 'write' } });
  assert.equal(pts(S, Q, '1-4', 1), 500);
  assert.equal(pts(S, Q, '1-4', 2), 0);
  S.cm['1-4'] = 'buzz';
  assert.equal(pts(S, Q, '1-4', 2), -500);
});

test('the Final round adds or takes off the wager', () => {
  const S = game({
    marks: { '0-0': { 1: 'r' }, '0-1': { 2: 'r' } },
    fin: { stage: 2, w: { 1: 100, 2: 200 }, m: { 1: 'w', 2: 'r' } },
  });
  assert.equal(finalPts(S, 1), -100);
  assert.equal(finalPts(S, 2), 200);
  assert.equal(finalPts(S, 3), 0);
  assert.equal(boardTotal(S, Q, 2), 200);
  assert.equal(total(S, Q, 1), 0);
  assert.equal(total(S, Q, 2), 400);
});

test('result: nothing until the board is cleared, then the Final round, then a winner', () => {
  const all = Q.categories.flatMap((_, c) => [0, 1, 2, 3, 4].map((r) => c + '-' + r));
  assert.deepEqual(result(game(), Q), { text: '' });

  const S = game({ used: all, marks: { '0-0': { 1: 'r' } } });
  assert.equal(result(S, Q).action.id, 'fin');
  assert.equal(result(S, Q).action.label, 'Start the Final round');
  S.fin.stage = 2;
  assert.match(result(S, Q).text, /Mark every team/);
  S.fin.m = { 1: 'r', 2: 'r', 3: 'r' };
  assert.deepEqual(result(S, Q), { text: 'Team 1 wins with 100!', over: true });
});

test('result: a tie offers a tiebreaker, and its winner wins', () => {
  const all = Q.categories.flatMap((_, c) => [0, 1, 2, 3, 4].map((r) => c + '-' + r));
  const noFinal = { ...Q, final: undefined };
  const S = game({ used: all, marks: { '0-0': { 1: 'r', 3: 'r' } } });
  const R = result(S, noFinal);
  assert.equal(R.text, "It's a tie between Team 1 and Team 3 on 100.");
  assert.deepEqual(R.tied, [1, 3]);
  assert.equal(R.action.id, 'tb');
  S.tbw = 3;
  assert.deepEqual(result(S, noFinal), { text: 'Team 3 wins the tiebreaker, on 100!', over: true });
});

test('the turn moves round the teams', () => {
  const S = game({ turn: 3 });
  nextTurn(S);
  assert.equal(S.turn, 1);
  nextTurn(S);
  assert.equal(S.turn, 2);
});

test('names and points read naturally', () => {
  assert.equal(names([{ n: 'A' }, { n: 'B' }, { n: 'C' }]), 'A, B and C');
  assert.equal(names([{ n: 'A' }]), 'A');
  assert.equal(names([]), '');
  assert.equal(money(1200), '1,200');
  assert.equal(money(-300), '−300');
  assert.equal(esc(`<b a="1">&'`), '&lt;b a=&quot;1&quot;&gt;&amp;&#39;');
});
