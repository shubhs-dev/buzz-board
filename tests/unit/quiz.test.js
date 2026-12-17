import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE, validQuiz, tbList } from '../../site/js/quiz.js';

const five = (p = 'c') => [0, 1, 2, 3, 4].map((i) => ({ clue: p + i, response: 'r' + i }));
const quiz = (extra = {}) => ({ categories: [{ title: 'A', clues: five() }], ...extra });

test('the sample quiz is valid', () => {
  assert.ok(validQuiz(SAMPLE));
});

test('a quiz needs 1 to 6 categories of exactly 5 clues', () => {
  assert.ok(validQuiz(quiz()));
  const cats = (n) => ({ categories: Array.from({ length: n }, (_, i) => ({ title: 'C' + i, clues: five() })) });
  assert.ok(validQuiz(cats(6)));
  assert.ok(!validQuiz(cats(7)));
  assert.ok(!validQuiz(cats(0)));
  assert.ok(!validQuiz({ categories: [{ title: 'A', clues: five().slice(0, 4) }] }));
  assert.ok(!validQuiz({ categories: [{ clues: five() }] }));
  assert.ok(!validQuiz({ categories: [{ title: 'A', clues: [...five().slice(0, 4), { clue: 'x' }] }] }));
  assert.ok(!validQuiz(null));
  assert.ok(!validQuiz({}));
});

test('the Final round needs a category, clue and response', () => {
  assert.ok(validQuiz(quiz({ final: { category: 'F', clue: 'q', response: 'a' } })));
  assert.ok(!validQuiz(quiz({ final: { category: 'F', clue: 'q' } })));
});

test('tiebreakers can be a list or a single object', () => {
  assert.deepEqual(tbList(quiz()), []);
  assert.equal(tbList(quiz({ tiebreaker: { clue: 'q', response: '1' } })).length, 1);
  assert.equal(
    tbList(
      quiz({
        tiebreakers: [
          { clue: 'q', response: '1' },
          { clue: 'p', response: '2' },
        ],
      }),
    ).length,
    2,
  );
  assert.ok(validQuiz(quiz({ tiebreaker: { clue: 'q', response: '1' } })));
  assert.ok(!validQuiz(quiz({ tiebreakers: [{ clue: 'q' }] })));
});

test('extra fields such as title are allowed', () => {
  assert.ok(validQuiz(quiz({ title: 'Night', theme: { name: 'forest' } })));
});
