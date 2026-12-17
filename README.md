# Buzz Board

A quiz board with live buzzers, for teams in one room. The host puts the board on a big screen and reads the clues;
players buzz in from their own phones or laptops. Scores are plain points: a right answer adds the tile's value and a
wrong one takes it off.

The game is plain HTML, CSS and JavaScript modules in [`site/`](site/), with no build step. Browsers only load modules
over http, so serve the folder rather than opening `index.html` as a file.

- [Try it in local mode](#try-it-in-local-mode)
- [Running a game](#running-a-game)
- [Quiz file format](#quiz-file-format)
- [What players' devices receive](#what-players-devices-receive)
- [Playing across devices with AWS](#playing-across-devices-with-aws)
- [Hosting on GitHub Pages](#hosting-on-github-pages)
- [Development](#development)

## Try it in local mode

Without `site/config.js` the page runs in **local mode**: host and players talk through the browser's
`BroadcastChannel`, so they must be tabs of the same browser on the same computer. It is for trying the game out and
for writing a quiz, not for playing across devices.

```bash
python3 -m http.server 8000 --directory site
```

Open <http://localhost:8000/#host> as the host, then open the join link it shows (or <http://localhost:8000/>) in
another tab and enter the room code.

## Running a game

1. Open the page with `#host` on the end of the address, on the screen everyone can see. It shows a room code and a join
   link.
2. Players open the join link on their own devices, type their name and pick a team. The host can rename, add and
   remove teams at any time.
3. **Load quiz file** loads your quiz (see below). Until you do, a short sample quiz is shown.
4. Choose how teams answer:
   - **Buzzers**: showing a clue opens the buzzers. The first buzz locks everyone else out and starts a 10-second answer
     clock. Mark the answer Right or Wrong; a wrong answer locks that team out and reopens the buzzers for the rest.
     Players can buzz with the big button or the space bar.
   - **Everyone writes**: no buzzing. Every team writes an answer and you mark each one. For number clues, an exact
     answer scores; otherwise mark the closest team, and nobody loses points.
5. The team that answered right picks the next tile; **Pass to next team** moves the turn on.
6. **Wager tiles**: two tiles on each board (never a 100 tile, and in different categories). Only the team that picked
   it answers. Before seeing the clue they choose a raise from +0% to +500%; right adds the raised value, wrong takes it
   off.
7. **Final round** (if the quiz has one): once the board is cleared, each team secretly wagers from 0 up to its score,
   then sees the clue. Right adds the wager, wrong takes it off.
8. **Tiebreakers**: if teams are tied at the end, the tied teams answer a number question and the closest wins.
9. **New game** (click twice) clears the scores and keeps the teams, quiz, room code and settings.

On the clue screen, Space or Enter moves on, Esc goes back to the board, and T starts the timer.

**Title and colours** in the host's header sets the game's title, one of four themes (Ember, Forest, Graphite,
Daylight) and an accent colour for the buzzer, highlights and the picking team. Players' screens follow straight away.
Anything set here overrides the quiz file; **Use the quiz file's settings** goes back to it. Players can switch their own
screen to light or dark from the buzzer screen.

The game, including the loaded quiz and the host's settings, is saved in the host browser's local storage, so a reload
picks up where you left off.

## Quiz file format

A quiz is a JSON file. [`examples/quiz.json`](examples/quiz.json) is a complete one to copy from.

```json
{
  "title": "General Knowledge Night",
  "theme": { "name": "forest", "accent": "#f4a259" },
  "categories": [
    {
      "title": "Space",
      "clues": [
        { "clue": "The planet closest to the Sun", "response": "Mercury" },
        { "clue": "The largest planet in our solar system", "response": "Jupiter" },
        { "clue": "The name of our galaxy", "response": "The Milky Way" },
        { "clue": "The second person to walk on the Moon", "response": "Buzz Aldrin" },
        { "clue": "How many minutes does sunlight take to reach Earth?", "response": "About 8", "number": true }
      ]
    }
  ],
  "final": { "category": "Firsts in flight", "clue": "…", "response": "…" },
  "tiebreakers": [{ "clue": "In what year did the Berlin Wall fall?", "response": "1989" }]
}
```

| Field              | Required | What it is                                                                                                                                                                                                                                                |
| ------------------ | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`            | no       | Shown as the page title and heading on the host and player screens. Default: "Buzz Board".                                                                                                                                                                |
| `theme`            | no       | `{"name": …, "accent": …}`, both keys optional. `name` is `ember` (default), `forest`, `graphite` or `daylight`. `accent` is a colour as `#rrggbb` or `#rgb`; without it the theme's own accent is used. A bad value is ignored and the quiz still loads. |
| `categories`       | yes      | 1 to 6 categories. Each has a `title` and exactly 5 `clues`, worth 100 to 500 from top to bottom.                                                                                                                                                         |
| `clue`, `response` | yes      | Text for each clue. The response is shown only on the host's screen.                                                                                                                                                                                      |
| `number`           | no       | `true` for a clue whose answer is a number: in Everyone writes mode the closest team can be marked right and nobody loses points.                                                                                                                         |
| `final`            | no       | The Final round: `category`, `clue` and `response`.                                                                                                                                                                                                       |
| `tiebreakers`      | no       | A list of `{"clue", "response"}` number questions, used in order. A single `tiebreaker` object also works.                                                                                                                                                |

The quiz file is read in the host's browser and kept in that browser's local storage. It is not uploaded to the
site or to AWS.

## What players' devices receive

The host's page sends one kind of message to players, a game state, whenever something changes and every 10 seconds.
It contains:

- the room code, the game's title, theme and accent;
- team names, and whose turn it is to answer in a Wager tile or tiebreaker;
- while a tile is open: its category and value, whether buzzers are open, which teams are locked out, and the name and
  team of whoever buzzed first; for a Wager tile, the raise and what it is worth;
- in the Final round, its category; at the end, the winner line (which includes the winning score).

The clues, responses, Final round clue, tiebreaker questions, wagers and running scores are not sent: they stay on the
host's screen. Players send their name, their team and a random player id when they join, and the same with the tile
when they buzz.

## Playing across devices with AWS

To play with everyone on their own device, the page needs a relay. Buzz Board uses
[AWS AppSync Events](https://docs.aws.amazon.com/appsync/latest/eventapi/event-api-welcome.html), a pay-per-use
WebSocket service; a few evening games use very little of it, but check AWS's pricing for your region.

You need the [AWS CLI](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html) with credentials
for an account you can create resources in.

> **The API key is public.** Anyone who opens the page can read the key from `config.js`, and with it watch or send
> messages in any room on that API, for example to fake a buzz. Keep the key's life short (the default is 30 days, and
> shorter is better) and tear the API down between games.

### Set up

```bash
aws/setup.sh --dry-run
```

```bash
aws/setup.sh --profile my-profile --region eu-west-2
```

`--dry-run` prints every AWS command without running it. Without it, `setup.sh`:

1. shows the account it is about to use;
2. creates an AppSync Events API (default name `buzz-board`) that uses API keys, with a channel namespace `quiz`;
3. creates an API key that expires in 30 days (change it with `--expires 2027-01-31` or epoch seconds; AppSync allows 1
   to 365 days);
4. writes `site/config.js` and records the API id, region, name and profile in `aws/.state` (both are git-ignored);
5. prints the values for the GitHub Pages repository variables.

The profile comes from `--profile`, then `AWS_PROFILE`, then the CLI's default. The region comes from `--region`, then
`AWS_REGION`, then `AWS_DEFAULT_REGION`, then `eu-west-2`. Running it again reuses the API in `aws/.state` and creates a
new key only if the existing ones expire too soon. `aws/setup.sh --help` lists every option.

With `site/config.js` in place, serve `site/` as in local mode and the host's pill shows **Live** instead of
**Local test mode**. To play across devices, the page must be served from somewhere players can reach, such as GitHub
Pages.

### Tear down

```bash
aws/teardown.sh --dry-run
```

```bash
aws/teardown.sh
```

`teardown.sh` deletes only the API whose id is in `aws/.state`, with its namespace and keys. It shows the account and
the API, and asks before deleting. When the delete succeeds it removes `aws/.state`, and `site/config.js` if that file
points at the deleted API. If the delete fails, or the API cannot be found in that account and region, nothing is
removed.

It uses the profile and region in `aws/.state` unless you pass `--profile` or `--region` (falling back to the same
environment variables and defaults as `setup.sh`). `--yes` deletes without asking, for use without a terminal, and
`--help` lists the options.

## Hosting on GitHub Pages

[`.github/workflows/pages.yml`](.github/workflows/pages.yml) publishes `site/` on every push to `main`, and when you run
it by hand from the Actions tab. If the repository variables `QUIZ_HTTP_DOMAIN`, `QUIZ_REALTIME_DOMAIN` and
`QUIZ_API_KEY` are set, it writes `site/config.js` from them; if none is set, it publishes without `config.js` and the
page runs in local mode. Setting only some of them fails the run.

1. **Turn on Pages first**: Settings > Pages > Build and deployment > Source: **GitHub Actions**. Until this is on, the
   workflow fails.
2. Run `aws/setup.sh` and copy the three values it prints into Settings > Secrets and variables > Actions >
   **Variables** (they are variables, not secrets, because the key ends up in the public page anyway). Or use the
   `gh variable set` commands it prints.
3. Push to `main`, or run **Deploy to GitHub Pages** from the Actions tab.
4. Open `https://<owner>.github.io/<repository>/#host` to host. Players use the join link it shows.

After a game, run `aws/teardown.sh`, then delete the three variables (or set new ones from the next `setup.sh` run) and
run the workflow again, so the published page no longer carries a dead key.

## Development

Needs Node 26 and pnpm (`corepack enable` sets up the version in `package.json`).

```bash
pnpm install
pnpm check          # lint, format check and unit tests
pnpm test:browser   # plays a short game in Chromium
```

`pnpm format` rewrites files with oxfmt. The game rules are in `site/js/game.js` and have no DOM code, so they can be
tested in Node.

## Files

| Path                                 | What it is                                                                                                             |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| `site/index.html`                    | Loads the styles and scripts.                                                                                          |
| `site/css/`                          | `base.css` for both screens, `host.css` for the board and clue screens, `player.css` for players.                      |
| `site/js/game.js`, `site/js/quiz.js` | Game rules and scoring, and quiz file checks. No DOM code.                                                             |
| `site/js/host/`, `site/js/player.js` | The host and player screens.                                                                                           |
| `site/js/sync.js`                    | Sends messages through AppSync Events, or `BroadcastChannel` in local mode.                                            |
| `tests/`                             | Unit tests (`node --test`) and a browser test that plays a short game.                                                 |
| `site/config.example.js`             | What `config.js` looks like. `config.js` itself is written by `setup.sh` or the Pages workflow and is never committed. |
| `examples/quiz.json`                 | A complete example quiz.                                                                                               |
| `aws/setup.sh`, `aws/teardown.sh`    | Create and delete the AppSync Events API.                                                                              |
| `.github/workflows/pages.yml`        | Publishes `site/` to GitHub Pages.                                                                                     |
| `.github/workflows/test.yml`         | Runs lint, format check and tests on pull requests.                                                                    |

## Licence

[MIT](LICENSE)
