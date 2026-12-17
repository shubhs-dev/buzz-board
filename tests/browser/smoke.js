// Plays a short game in local mode (one host tab, two player tabs) and fails on any page error.
// Run with `pnpm test:browser`. Needs Chromium: `pnpm exec playwright install chromium`.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../../site/', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

const server = createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^(\.\.[/\\])+/, '');
  try {
    const body = await readFile(join(root, path.endsWith('/') ? path + 'index.html' : path));
    res.writeHead(200, { 'content-type': types[extname(path) || '.html'] ?? 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

// CHROMIUM_PATH lets you use a Chromium you already have instead of the one Playwright downloads.
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
const errors = [];
const step = (name) => console.log('ok -', name);
const state = (p) => p.evaluate(() => JSON.parse(JSON.stringify(window.__quizHost.state)));

try {
  const ctx = await browser.newContext();
  const open = async (name, hash) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    // config.js only exists once AWS is set up; without it the game runs in local mode.
    p.on(
      'response',
      (r) => r.status() >= 400 && !r.url().endsWith('/config.js') && errors.push(`${name}: ${r.status()} ${r.url()}`),
    );
    await p.goto(base + hash);
    return p;
  };

  const host = await open('host', '#host');
  await host.waitForSelector('.tile');
  const { room } = await state(host);
  step('host board loads');

  const joinAs = async (name, team) => {
    const p = await open(name, `?room=${room}`);
    await p.fill('#pname', name);
    await p.click('button[type=submit]');
    await p.click(`[data-team="${team}"]`);
    await p.waitForSelector('#buzz');
    return p;
  };
  const ana = await joinAs('Ana', 1);
  const ben = await joinAs('Ben', 2);
  step('two players join');

  await host.click('.tile[data-k="0-0"]');
  await ana.waitForFunction(() => !document.getElementById('buzz').disabled);
  await ana.click('#buzz');
  await host.waitForSelector('[data-bz="r"]');
  await host.click('[data-bz="w"]');
  await ben.waitForFunction(() => !document.getElementById('buzz').disabled);
  await ben.keyboard.press('Space');
  await host.waitForSelector('[data-bz="r"]');
  await host.click('[data-bz="r"]');
  await host.click('#back');
  let S = await state(host);
  assert.deepEqual(S.marks['0-0'], { 1: 'w', 2: 'r' });
  assert.ok(S.used.includes('0-0'));
  step('buzz, wrong, buzz, right');

  await host.click(`.tile[data-k="${S.dds[0]}"]`);
  await host.click('[data-boost="300"]');
  await host.click('#go');
  await host.click('#go');
  await host.click('.mk[data-m="r"]');
  await host.click('#back');
  S = await state(host);
  assert.equal(S.boost[S.dds[0]], 300);
  step('Wager tile');

  await host.evaluate(() => {
    const game = window.__quizHost.state;
    for (let c = 0; c < 2; c++)
      for (let r = 0; r < 5; r++) if (!game.used.includes(`${c}-${r}`)) game.used.push(`${c}-${r}`);
  });
  await host.click('#skip');
  await host.click('#fin');
  for (const t of S.teams) {
    const input = host.locator(`#fw-${t.id}`);
    if (await input.isEnabled()) await input.fill('0');
  }
  await host.click('#go');
  await host.click('#go');
  for (const t of S.teams) await host.click(`[data-fm="r"][data-t="${t.id}"]`);
  await host.click('#back');
  await ana.waitForFunction(() => /wins/.test(document.body.textContent));
  step('Final round and winner reaches players');

  assert.deepEqual(errors, []);
  step('no page errors');
} finally {
  await browser.close();
  server.close();
}
