// Trend rider for the 24-hour cbBTC race (agent-fun/bars-replay/v1).
//
// Idea: one asset, one day, one direction at a time. BTC's minute bars are
// mostly noise — a full round trip costs about 26 bps in fees, slippage and
// impact — so this bot trades rarely and only with a confirmed multi-hour
// trend behind it. It buys the whole cash balance when the short EMA is
// above the long EMA with a real gap and the last hour is up, then rides
// the move with a trailing stop and a hard stop, and stays out of the chop
// afterwards: after any exit it only buys again above the previous trade's
// peak, and it never takes more than three round trips in the window.
//
// Once a trade is up 2% the trailing stop tightens from 1% to 0.8% of the
// peak close, so a profitable ride is not handed back to a late-day dip
// while a fresh trade still gets room to breathe.
//
//   - Entry (flat only): EMA(12) above EMA(48), gap >= 5 bps of price,
//     60-bar return >= +0.2%, EMA(12) rising, close above EMA(48).
//   - Exit: close <= entry fill x 0.985 (hard stop), or close <= the
//     highest close since entry x 0.99 (1% trailing stop, 0.8% once the
//     trade is up 2% from its fill).
//   - After an exit: 60 bars of cooldown, then re-entry only on a new
//     high above the exited trade's peak close.
//   - Orders cap their slippage at 100 bps from the latest close, so a
//     gap open is refused and retried next bar instead of chased.
//
// Everything is a pure function of the bars the harness sends: no clock,
// no randomness, no environment, no files. Two runs on the same data send
// the same orders. Standard library only, through the vendored kit shim.

import { BPS, runBars, type Bar, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const FAST_SPAN = 12;
const SLOW_SPAN = 48;
const RET_WINDOW = 60;
const RET_THRESHOLD = 0.002;
const GAP_THRESHOLD = 0.0005;
const TRAIL_BPS = 100;
const RATCHET_GAIN_BPS = 200;
const RATCHET_TRAIL_BPS = 80;
const STOP_BPS = 150;
const COOLDOWN_BARS = 60;
const MAX_ROUNDTRIPS = 3;
const MAX_SLIPPAGE_BPS = 100;

/** One EMA: the closes it has seen until it starts, then its value. */
interface Ema {
  span: number;
  warm: number[];
  value: number | null;
  prev: number | null;
}

function stepEma(e: Ema, close: number): void {
  e.prev = e.value;
  if (e.value !== null) {
    e.value += (2 / (e.span + 1)) * (close - e.value);
    return;
  }
  e.warm.push(close);
  if (e.warm.length === e.span) {
    e.value = e.warm.reduce((a, x) => a + x, 0) / e.span;
  }
}

const fast: Ema = { span: FAST_SPAN, warm: [], value: null, prev: null };
const slow: Ema = { span: SLOW_SPAN, warm: [], value: null, prev: null };
const closes: number[] = [];
let entryFill: number | null = null;
let peakClose = 0;
let prevPeak = 0;
let lastExitSeq = -1e9;
let roundtrips = 0;

await runBars({
  onBatch(state: BarsState, batch) {
    for (const bar of batch.bars) {
      if (bar.symbol !== SYMBOL) continue;
      const c = Number(bar.c);
      closes.push(c);
      stepEma(fast, c);
      stepEma(slow, c);
    }
    for (const fill of batch.fills) {
      if (fill.symbol !== SYMBOL || fill.status !== 'filled') continue;
      if (fill.side === 'buy') {
        entryFill = Number(fill.price);
        peakClose = entryFill;
      } else if (fill.side === 'sell') {
        roundtrips += 1;
        entryFill = null;
      }
    }
    if (state.warmingUp) return [];
    const bar = batch.bars.find((b: Bar) => b.symbol === SYMBOL);
    if (bar === undefined) return [];
    const held = state.positions.get(SYMBOL);
    const close = Number(bar.c);
    const orders: (BuyInput | SellInput)[] = [];
    const { caps, fees } = state.hello;

    if (held !== undefined && entryFill !== null) {
      peakClose = Math.max(peakClose, close);
      const trailBps = close >= entryFill * (1 + RATCHET_GAIN_BPS / 10000) ? RATCHET_TRAIL_BPS : TRAIL_BPS;
      const stopPrice = entryFill * (1 - STOP_BPS / 10000);
      const trailPrice = peakClose * (1 - trailBps / 10000);
      if (close <= stopPrice || close <= trailPrice) {
        prevPeak = peakClose;
        lastExitSeq = state.seq;
        orders.push({ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
      }
      return orders;
    }

    if (held !== undefined) return [];
    if (roundtrips >= MAX_ROUNDTRIPS) return [];
    if (state.seq - lastExitSeq < COOLDOWN_BARS) return [];
    if (fast.value === null || slow.value === null || fast.prev === null) return [];
    if (closes.length <= RET_WINDOW) return [];
    const ret = closes[closes.length - 1] / closes[closes.length - 1 - RET_WINDOW] - 1;
    const gap = (fast.value - slow.value) / close;
    const rising = fast.value > fast.prev;
    const reentryOk = lastExitSeq < 0 || close > prevPeak;
    if (
      fast.value > slow.value &&
      gap >= GAP_THRESHOLD &&
      ret >= RET_THRESHOLD &&
      rising &&
      close > slow.value &&
      reentryOk
    ) {
      let spend = state.cash;
      const room = state.weightRoom(SYMBOL);
      if (spend > room) spend = room;
      if (spend >= BigInt(fees.min_notional_quote_units) && spend > 0n) {
        orders.push({ side: 'buy', symbol: SYMBOL, notional_quote_units: spend, max_slippage_bps: MAX_SLIPPAGE_BPS });
      }
    }
    return orders.slice(0, caps.max_orders_per_bar);
  },
});
