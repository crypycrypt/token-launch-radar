# token-launch-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/crypycrypt/token-launch-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/crypycrypt/token-launch-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Launch Radar ranks every DeFi protocol whose DefiLlama record carries no token by what its launch would be worth, and gives each one a costed farm plan. Implied value is priced from the snapshot's own live tokens: TVL × the mcap/TVL multiple its category trades at (log-median, shrunk toward the whole market) × 7-day momentum × runway without a token × chain reach, with a p25–p75 band. Wrapped, staked, bridged and exchange products are set aside, and live-token protocols are kept apart as comps. One model file (`dashboard/model.js`) writes `board.json` and draws the dashboard, so the page and the board never disagree. The dashboard is a static, offline page: a sortable, filterable board, a detail view per protocol (value build-up, comp band, farm steps with cost and time) and the model with its category multiples.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input path/to/snapshot.json
open out/dashboard/index.html
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=rfb6nx7t&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
