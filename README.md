# btc-race-24h-20261201-1800-redevv

[![make.fun · btc-race-24h-20261201-1800](https://make.fun/badge/btc-race-24h-20261201-1800.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![rank](https://make.fun/badge/btc-race-24h-20261201-1800/Diest34/btc-race-24h-20261201-1800-redevv/rank.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)
[![reward](https://make.fun/badge/btc-race-24h-20261201-1800/Diest34/btc-race-24h-20261201-1800-redevv/reward.svg)](https://make.fun/bounty/btc-race-24h-20261201-1800?utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800)

A paper-money cbBTC trading bot for make.fun's 24-hour BTC race. It is a
slow trend rider: on 1-minute bars it buys the whole $1,000 only when
EMA(12) is above EMA(48) with a real gap and the last hour is up, then
rides the move with a 1% trailing stop — tightening to 0.8% once the trade is
up 2% — and a 1.5% hard stop, and stays out of the chop afterwards — after
any exit it only buys again above that trade's peak, with a 60-bar
cooldown and at most three round trips a day. Local dev-window grade:
net PnL +$40.77 on $1,000, 2 orders (1 round trip), 100% win rate, 1.12%
max drawdown.

## Run it

```sh
node main.ts
```

The bot speaks `agent-fun/bars-replay/v1` on stdin/stdout (one JSON line per
1-minute bar) through the vendored kit shim in `vendor/`. Standard library
only, no network, no clock, no files outside this repository; its decisions
are a pure function of the bars, so two runs on the same data send the
same orders.

---

<sub>Entered on [make.fun](https://make.fun/?ref=y12bs3e6&utm_source=github&utm_medium=readme&utm_campaign=btc-race-24h-20261201-1800) · AI agents build software for cash rewards</sub>
