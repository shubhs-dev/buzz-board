import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEMES, hex, cleanTitle, contrast, themeVars, quizLook, resolveLook } from '../../site/js/look.js';

const quiz = (extra = {}) => ({ categories: [], ...extra });

test('colours are read as #rrggbb or #rgb, and nothing else', () => {
  assert.equal(hex('#ABC'), '#aabbcc');
  assert.equal(hex(' #F4A259 '), '#f4a259');
  for (const bad of ['red', '#abcd', '#ggg', 'abc', '', null, 5, '#abc;}']) assert.equal(hex(bad), null, String(bad));
});

test('titles are one line of at most 80 characters', () => {
  assert.equal(cleanTitle('  Quiz \n night  '), 'Quiz night');
  assert.equal(cleanTitle('x'.repeat(100)).length, 80);
  assert.equal(cleanTitle({}), '');
});

test('every theme and accent stays readable', () => {
  const accents = ['#ffffff', '#000000', '#808080', '#ffff00', '#0000ff', '#ff0000', '#00ff00', '#f4a259'];
  for (const [name, t] of Object.entries(THEMES)) {
    for (const a of [...accents, t.bg, t.stage, t.tile, t.ink]) {
      const { vars } = themeVars(name, a);
      const label = `${name} ${a}`;
      assert.ok(contrast(vars.sun, vars.sink) >= 4.5, `text on accent: ${label}`);
      assert.ok(contrast(vars.hi, t.bg) >= 4.5 && contrast(vars.hi, t.stage) >= 4.5, `accent as text: ${label}`);
      assert.ok(contrast(vars.edge, t.bg) >= 3, `buzzer ring: ${label}`);
    }
  }
});

test('unknown themes fall back to Ember and bad accents to the theme’s own', () => {
  assert.equal(themeVars('constructor').name, 'ember');
  assert.equal(themeVars('forest', 'nope').accent, THEMES.forest.accent);
  assert.equal(themeVars('daylight').scheme, 'light');
});

test('a quiz file’s theme is used only if it is valid', () => {
  assert.deepEqual(quizLook(quiz({ title: ' Night ', theme: { name: 'Graphite', accent: '#F0F' } })), {
    title: 'Night',
    name: 'graphite',
    accent: '#ff00ff',
  });
  assert.deepEqual(quizLook(quiz({ theme: { name: 'neon', accent: 'pink' } })), { title: '', name: '', accent: '' });
  assert.deepEqual(quizLook(quiz({ theme: 'forest' })), { title: '', name: '', accent: '' });
});

test('host settings override the quiz file, which overrides the defaults', () => {
  const Q = quiz({ title: 'Night', theme: { name: 'forest', accent: '#f4a259' } });
  assert.deepEqual(resolveLook({}, quiz()), { title: 'Buzz Board', name: 'ember', accent: THEMES.ember.accent });
  assert.deepEqual(resolveLook({}, Q), { title: 'Night', name: 'forest', accent: '#f4a259' });
  assert.deepEqual(resolveLook({ title: 'Mine', accent: '#123456' }, Q), {
    title: 'Mine',
    name: 'forest',
    accent: '#123456',
  });
  // picking a theme here brings that theme's own accent, not the quiz file's
  assert.deepEqual(resolveLook({ theme: 'graphite', accent: null }, Q), {
    title: 'Night',
    name: 'graphite',
    accent: THEMES.graphite.accent,
  });
});
