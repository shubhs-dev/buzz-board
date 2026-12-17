# Buzz Board

A quiz board with live buzzers, for teams in one room. The host shows the board on a big screen and players buzz in from
their own laptops or phones.

The whole game is one page, `site/index.html`, with no build step.

- **Local mode:** open `site/index.html#host` as the host and `site/index.html` as a player, in two tabs of the same
  browser.
- **Across devices:** `aws/setup.sh` creates an AWS AppSync Events API and writes `site/config.js`. Run it with
  `--dry-run` first to see what it does.
