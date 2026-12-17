# Buzz Board

A quiz board with live buzzers, for teams in one room. The host shows the board on a big screen and players buzz in from
their own laptops or phones.

The game is plain HTML, CSS and JavaScript modules in `site/`, with no build step. Browsers only load modules over
http, so serve the folder rather than opening the file:

```bash
python3 -m http.server 8000 --directory site
```

- **Local mode:** open `http://localhost:8000/#host` as the host and `http://localhost:8000/` as a player, in two tabs
  of the same browser.
- **Across devices:** `aws/setup.sh` creates an AWS AppSync Events API and writes `site/config.js`. Run it with
  `--dry-run` first to see what it does.

## Development

Needs Node 22 and pnpm (`corepack enable` sets up the version in `package.json`).

```bash
pnpm install
pnpm check          # lint, format check and unit tests
pnpm test:browser   # plays a short game in Chromium
```

`pnpm format` rewrites files with oxfmt. The game rules are in `site/js/game.js` and have no DOM code, so they can be
tested in Node.
