import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { gunzipSync } from "node:zlib";
import { parseCandleCsv } from "./csv.ts";
import { intelligentTargets } from "./intelligent.ts";
import { simulate } from "./simulate.ts";
import type { CandleSeries, IntelligentSpec, SimSuccess } from "./types.ts";

const DAY = 86_400_000;

const DEFAULTS: IntelligentSpec = {
  enabled: true,
  score: "absolute",
  momentumDays: 30,
  trendDays: 50,
  leaderWeight: 0.8,
  defense: "btc",
};

const GATED: IntelligentSpec = {
  ...DEFAULTS,
  defense: "equal",
  regime: "btc-stay",
  regimeDays: 200,
};

function series(symbol: string, start: number, closes: number[]): CandleSeries {
  return {
    symbol,
    t: closes.map((_, i) => start + i * DAY),
    o: closes.slice(),
    c: closes.slice(),
  };
}

test("targets use only the selected coins and sum to 1", () => {
  const start = Date.UTC(2024, 0, 1);
  const up = Array.from({ length: 80 }, (_, i) => 100 + i);
  const flat = Array.from({ length: 80 }, () => 50);
  const aaa = series("AAA", start, up);
  const bbb = series("BBB", start, flat);
  const decision = start + 79 * DAY;
  const targets = intelligentTargets(
    [
      { symbol: "AAA", weight: 1 },
      { symbol: "BBB", weight: 1 },
    ],
    { AAA: aaa, BBB: bbb },
    null,
    decision,
    [up[up.length - 1], flat[flat.length - 1]],
    { ...DEFAULTS, defense: "btc", leaderWeight: 0.8 },
  );
  assert.notEqual(targets, "stay");
  if (targets === "stay") return;
  assert.deepEqual(targets.map((row) => row.symbol), ["AAA", "BBB"]);
  const sum = targets.reduce((total, row) => total + row.weight, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
  assert.ok(targets[0].weight > targets[1].weight);
  assert.ok(targets.every((row) => row.weight > 0));
});

test("a coin floor keeps both coins when the defense would otherwise hold only bitcoin", () => {
  const start = Date.UTC(2024, 0, 1);
  const down = Array.from({ length: 80 }, (_, i) => 100 - i);
  const decision = start + 79 * DAY;
  const targets = intelligentTargets(
    [
      { symbol: "BTC", weight: 1 },
      { symbol: "ETH", weight: 1 },
    ],
    { BTC: series("BTC", start, down), ETH: series("ETH", start, down) },
    series("BTC", start, down),
    decision,
    [down[down.length - 1], down[down.length - 1]],
    { ...DEFAULTS, defense: "equal", floorWeight: 0.2 },
  );
  assert.notEqual(targets, "stay");
  if (targets === "stay") return;
  assert.ok(targets.every((row) => row.weight >= 0.2 - 1e-9));
});

test("Cowen band holds bitcoin when the weekly close is under the band", () => {
  const start = Date.UTC(2020, 0, 6);
  const closes = Array.from({ length: 200 }, (_, i) => 100 + i);
  for (let i = 170; i < 200; i++) closes[i] = 120;
  const decision = start + 199 * DAY;
  const btc = series("BTC", start, closes);
  const eth = series("ETH", start, closes.map(() => 10));
  const targets = intelligentTargets(
    [
      { symbol: "BTC", weight: 1 },
      { symbol: "ETH", weight: 1 },
    ],
    { BTC: btc, ETH: eth },
    btc,
    decision,
    [closes[closes.length - 1], 10],
    {
      ...DEFAULTS,
      regime: "cowen-band",
      bandWeeks: 20,
      bandEmaWeeks: 21,
      dominanceTrendDays: 90,
      pairMaDays: 40,
      floorWeight: 0.2,
    },
  );
  assert.notEqual(targets, "stay");
  if (targets === "stay") return;
  const btcWeight = targets.find((row) => row.symbol === "BTC")?.weight ?? 0;
  const ethWeight = targets.find((row) => row.symbol === "ETH")?.weight ?? 0;
  assert.ok(btcWeight > ethWeight);
  assert.ok(ethWeight >= 0.2 - 1e-9);
});

test("Cowen band can tilt to ether when dominance history is missing and ether is leading", () => {
  const start = Date.UTC(2019, 0, 1);
  const btcCloses = Array.from({ length: 220 }, (_, i) => 100 + i);
  const ethCloses = Array.from({ length: 220 }, (_, i) => 1 + i * 0.2);
  const decision = start + 219 * DAY;
  const btc = series("BTC", start, btcCloses);
  const eth = series("ETH", start, ethCloses);
  const targets = intelligentTargets(
    [
      { symbol: "BTC", weight: 1 },
      { symbol: "ETH", weight: 1 },
    ],
    { BTC: btc, ETH: eth },
    btc,
    decision,
    [btcCloses[btcCloses.length - 1], ethCloses[ethCloses.length - 1]],
    {
      ...DEFAULTS,
      regime: "cowen-band",
      bandWeeks: 20,
      bandEmaWeeks: 21,
      dominanceTrendDays: 90,
      pairMaDays: 140,
    },
  );
  assert.notEqual(targets, "stay");
  if (targets === "stay") return;
  const ethWeight = targets.find((row) => row.symbol === "ETH")?.weight ?? 0;
  assert.ok(ethWeight > 0.5);
});

test("USDT takes the book when every selected coin is in a downtrend", () => {
  const start = Date.UTC(2024, 0, 1);
  const down = Array.from({ length: 80 }, (_, i) => 100 - i);
  const decision = start + 79 * DAY;
  const targets = intelligentTargets(
    [
      { symbol: "AAA", weight: 1 },
      { symbol: "BBB", weight: 1 },
      { symbol: "USDT", weight: 1 },
    ],
    { AAA: series("AAA", start, down), BBB: series("BBB", start, down) },
    null,
    decision,
    [down[down.length - 1], down[down.length - 1], 1],
    DEFAULTS,
  );
  assert.notEqual(targets, "stay");
  if (targets === "stay") return;
  assert.deepEqual(targets.map((row) => row.symbol), ["AAA", "BBB", "USDT"]);
  assert.equal(targets[0].weight, 0);
  assert.equal(targets[1].weight, 0);
  assert.ok(Math.abs(targets[2].weight - 1) < 1e-9);
});

test("USDT absorbs only the coin that failed, and a book without USDT stays in its coins", () => {
  const start = Date.UTC(2024, 0, 1);
  const up = Array.from({ length: 80 }, (_, i) => 100 + i);
  const down = Array.from({ length: 80 }, (_, i) => 100 - i);
  const decision = start + 79 * DAY;
  const withCash = intelligentTargets(
    [
      { symbol: "AAA", weight: 1 },
      { symbol: "BBB", weight: 1 },
      { symbol: "USDT", weight: 1 },
    ],
    { AAA: series("AAA", start, up), BBB: series("BBB", start, down) },
    null,
    decision,
    [up[up.length - 1], down[down.length - 1], 1],
    DEFAULTS,
  );
  assert.notEqual(withCash, "stay");
  if (withCash === "stay") return;
  assert.equal(withCash[1].weight, 0);
  assert.ok(withCash[0].weight > 0);
  assert.ok(withCash[2].weight > withCash[0].weight);
  const sum = withCash.reduce((total, row) => total + row.weight, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);

  const coinsOnly = intelligentTargets(
    [
      { symbol: "AAA", weight: 1 },
      { symbol: "BBB", weight: 1 },
    ],
    { AAA: series("AAA", start, down), BBB: series("BBB", start, down) },
    null,
    decision,
    [down[down.length - 1], down[down.length - 1]],
    { ...DEFAULTS, defense: "equal" },
  );
  assert.notEqual(coinsOnly, "stay");
  if (coinsOnly === "stay") return;
  assert.deepEqual(coinsOnly.map((row) => row.symbol), ["AAA", "BBB"]);
  assert.ok(coinsOnly.every((row) => row.weight > 0));
  const coinSum = coinsOnly.reduce((total, row) => total + row.weight, 0);
  assert.ok(Math.abs(coinSum - 1) < 1e-9);
});

test("bitcoin receives a failed book only when it was already selected", () => {
  const start = Date.UTC(2024, 0, 1);
  const down = Array.from({ length: 80 }, (_, i) => 80 - i * 0.2);
  const flat = Array.from({ length: 80 }, () => 40);
  const decision = start + 79 * DAY;
  const held = intelligentTargets(
    [
      { symbol: "AAA", weight: 1 },
      { symbol: "BTC", weight: 1 },
    ],
    {
      AAA: series("AAA", start, down),
      BTC: series("BTC", start, flat),
    },
    series("BTC", start, flat),
    decision,
    [down[down.length - 1], flat[flat.length - 1]],
    { ...DEFAULTS, defense: "equal" },
  );
  assert.notEqual(held, "stay");
  if (held === "stay") return;
  assert.deepEqual(held.map((row) => row.symbol), ["AAA", "BTC"]);
  assert.equal(held[0].weight, 0);
  assert.ok(Math.abs(held[1].weight - 1) < 1e-9);
});

test("the trend average ignores closes after the decision", () => {
  const start = Date.UTC(2024, 0, 1);
  const past = Array.from({ length: 40 }, () => 10);
  const future = Array.from({ length: 40 }, () => 1000);
  const aaa = series("AAA", start, [...past, 12, ...future]);
  const bbb = series("BBB", start, Array.from({ length: aaa.c.length }, () => 10));
  const decision = start + 40 * DAY;
  const targets = intelligentTargets(
    [
      { symbol: "AAA", weight: 1 },
      { symbol: "BBB", weight: 1 },
    ],
    { AAA: aaa, BBB: bbb },
    null,
    decision,
    [12, 10],
    { ...DEFAULTS, trendDays: 20, momentumDays: 20, leaderWeight: 1 },
  );
  assert.notEqual(targets, "stay");
  if (targets === "stay") return;
  assert.equal(targets[0]?.weight, 1);
  assert.equal(targets[1]?.weight, 0);
});

test("the researched defaults beat hold by at least 20 percent on the five books", () => {
  const books = [
    ["BTC", "ETH"],
    ["BTC", "ZEC"],
    ["BTC", "UNI"],
    ["TAO", "NEAR"],
    ["SUI", "PENDLE", "UNI"],
  ];
  const cache = new Map<string, CandleSeries>();
  const load = (symbol: string): CandleSeries => {
    const got = cache.get(symbol);
    if (got) return got;
    const raw = gunzipSync(readFileSync(`docs/data/candles/${symbol}.csv.gz`));
    const parsed = parseCandleCsv(raw.toString("utf8"), symbol);
    cache.set(symbol, parsed);
    return parsed;
  };
  for (const symbols of books) {
    const seriesMap: Record<string, CandleSeries> = {};
    for (const symbol of new Set([...symbols, "BTC"])) seriesMap[symbol] = load(symbol);
    const result = simulate({
      assets: symbols.map((symbol) => ({ symbol, weight: 1 })),
      series: seriesMap,
      btc: seriesMap.BTC,
      startMs: Date.UTC(2023, 0, 1),
      endMs: Date.UTC(2026, 10, 20, 23, 59, 59),
      initialUsdt: 10_000,
      feeBps: 10,
      slippageBps: 5,
      frequency: "custom",
      everyDays: 14,
      band: 0,
      fraction: 1,
      trend: { enabled: false, smaDays: 50 },
      blockedBuyPolicy: "keep_winners",
      intelligent: GATED,
    });
    assert.equal(result.ok, true, symbols.join("/"));
    if (!result.ok) continue;
    const done = result as SimSuccess;
    const ratio = done.summary.finalEquity / done.summary.holdFinal;
    assert.ok(ratio >= 1.2, `${symbols.join("/")} ${ratio.toFixed(3)} is under 1.2`);
  }
});

test("the bitcoin 200-day gate beats hold on the 2025 books it won in the sweep", () => {
  const books = [
    ["BTC", "ETH", "USDT"],
    ["USDT", "SOL", "SUI"],
    ["PEPE", "WIF", "DOGE"],
    ["INJ", "GRAM", "BTC"],
  ];
  const cache = new Map<string, CandleSeries>();
  const load = (symbol: string): CandleSeries => {
    const got = cache.get(symbol);
    if (got) return got;
    const raw = gunzipSync(readFileSync(`docs/data/candles/${symbol}.csv.gz`));
    const parsed = parseCandleCsv(raw.toString("utf8"), symbol);
    cache.set(symbol, parsed);
    return parsed;
  };
  for (const symbols of books) {
    const seriesMap: Record<string, CandleSeries> = {};
    for (const symbol of new Set([...symbols, "BTC"])) {
      if (symbol === "USDT") continue;
      seriesMap[symbol] = load(symbol);
    }
    const result = simulate({
      assets: symbols.map((symbol) => ({ symbol, weight: 1 })),
      series: seriesMap,
      btc: seriesMap.BTC,
      startMs: Date.UTC(2025, 0, 20),
      endMs: Date.UTC(2026, 10, 20, 23, 59, 59),
      initialUsdt: 10_000,
      feeBps: 10,
      slippageBps: 5,
      frequency: "custom",
      everyDays: 14,
      band: 0,
      fraction: 1,
      trend: { enabled: false, smaDays: 50 },
      blockedBuyPolicy: "keep_winners",
      intelligent: GATED,
    });
    assert.equal(result.ok, true, symbols.join("/"));
    if (!result.ok) continue;
    const done = result as SimSuccess;
    const ratio = done.summary.finalEquity / done.summary.holdFinal;
    assert.ok(ratio > 1, `${symbols.join("/")} ${ratio.toFixed(3)} is not ahead of hold`);
  }
});

test("Cowen gate tilts only while bitcoin is strong, dominance is below its average, and total cap is above its average", () => {
  const start = Date.UTC(2024, 0, 1);
  const n = 120;
  const day = (i: number) => start + i * DAY;
  const btc = series("BTC", start, Array.from({ length: n }, (_, i) => 100 + i));
  const total = series("TOTAL", start, Array.from({ length: n }, (_, i) => 1000 + i * 10));
  const dominance = series("BTCD", start, Array.from({ length: n }, (_, i) => 80 - i * 0.4));
  const leader = series("AAA", start, Array.from({ length: n }, (_, i) => 50 + i * 2));
  const other = series("BBB", start, Array.from({ length: n }, () => 40));
  const spec: IntelligentSpec = {
    ...DEFAULTS,
    regime: "cowen",
    btcMaDays: 20,
    dominanceMaDays: 20,
    totalMaDays: 20,
    trendDays: 20,
    momentumDays: 20,
    leaderWeight: 0.8,
    riskOff: "stay",
  };
  const assets = [
    { symbol: "AAA", weight: 1 },
    { symbol: "BBB", weight: 1 },
  ];
  const map = { AAA: leader, BBB: other, TOTAL: total, BTCD: dominance };
  const on = intelligentTargets(assets, map, btc, day(n - 1), [50 + (n - 1) * 2, 40], spec);
  assert.notEqual(on, "stay");
  if (on === "stay") return;
  assert.ok(on[0].weight > on[1].weight);
  const risingDominance = series("BTCD", start, Array.from({ length: n }, (_, i) => 40 + i * 0.4));
  const off = intelligentTargets(assets, { ...map, BTCD: risingDominance }, btc, day(n - 1), [50 + (n - 1) * 2, 40], spec);
  assert.equal(off, "stay");
});

test("spike-harvest trims an extended spiker, downweights higher volatility, respects floor, and is causal", () => {
  const start = Date.UTC(2024, 0, 1);
  const n = 90;
  // Coin A: calm and flat around 100, then spikes to 180 on day 70
  const aPast = Array.from({ length: 70 }, (_, i) => 100 + (i % 2 === 0 ? 1 : -1));
  const aCloses = [...aPast, 180, ...Array.from({ length: n - 71 }, () => 500)];
  // Coin B: calm and flat around 100
  const bCloses = Array.from({ length: n }, (_, i) => 100 + (i % 2 === 0 ? 1 : -1));
  // Coin C: flat mean 100 but much higher volatility (+/- 15%)
  const cCloses = Array.from({ length: n }, (_, i) => 100 * (i % 2 === 0 ? 1.15 : 0.85));
  const decision = start + 70 * DAY;
  const spec: IntelligentSpec = {
    ...DEFAULTS,
    regime: "spike-harvest",
    trendDays: 60,
    reversionStrength: 2.0,
    volDays: 60,
    volPower: 1.0,
    floorWeight: 0.15,
  };
  const assets = [
    { symbol: "AAA", weight: 1 },
    { symbol: "BBB", weight: 1 },
    { symbol: "CCC", weight: 1 },
  ];
  const map1 = { AAA: series("AAA", start, aCloses), BBB: series("BBB", start, bCloses), CCC: series("CCC", start, cCloses) };
  const t1 = intelligentTargets(assets, map1, null, decision, [180, 101, 115], spec);
  assert.notEqual(t1, "stay");
  if (t1 === "stay") return;
  const sum = t1.reduce((s, r) => s + r.weight, 0);
  assert.ok(Math.abs(sum - 1) < 1e-9);
  // Calm unspiked B should have highest weight; spiked A and hyper-volatile C trimmed; all >= 15% floor
  assert.ok(t1[1].weight > t1[0].weight, `B (${t1[1].weight}) should beat spiked A (${t1[0].weight})`);
  assert.ok(t1[1].weight > t1[2].weight, `B (${t1[1].weight}) should beat volatile C (${t1[2].weight})`);
  assert.ok(t1.every((r) => r.weight >= 0.15 - 1e-9));

  // Causality: radically changing future closes after decision must not alter targets
  const aFutureAlt = [...aPast, 180, ...Array.from({ length: n - 71 }, () => 1)];
  const map2 = { ...map1, AAA: series("AAA", start, aFutureAlt) };
  const t2 = intelligentTargets(assets, map2, null, decision, [180, 101, 115], spec);
  assert.notEqual(t2, "stay");
  if (t2 === "stay") return;
  for (let i = 0; i < 3; i++) {
    assert.ok(Math.abs(t1[i].weight - t2[i].weight) < 1e-12);
  }
});

test("spike-harvest keeps newly listed coin neutral before its volatility window fills", () => {
  const start = Date.UTC(2024, 0, 1);
  const old = series("OLD", start, Array.from({ length: 80 }, (_, i) => 100 + (i % 2 === 0 ? 2 : -2)));
  const fresh = series("NEW", start + 75 * DAY, [10, 10, 10, 10, 10]);
  const decision = start + 79 * DAY;
  const targets = intelligentTargets(
    [
      { symbol: "OLD", weight: 1 },
      { symbol: "NEW", weight: 1 },
    ],
    { OLD: old, NEW: fresh },
    null,
    decision,
    [100, 10],
    {
      ...DEFAULTS,
      regime: "spike-harvest",
      trendDays: 60,
      reversionStrength: 2.0,
      volDays: 60,
      volPower: 1.0,
      floorWeight: 0.15,
    },
  );
  assert.notEqual(targets, "stay");
  if (targets === "stay") return;
  assert.ok(Math.abs(targets[0].weight - 0.5) < 0.05, `expected near-neutral 50/50, got ${targets[0].weight}/${targets[1].weight}`);
});

test("cycle-harvest stays invested in BTC-led rallies regardless of rising dominance and shields in bears", () => {
  const start = Date.UTC(2024, 0, 1);
  const n = 220;
  const btcUp = series("BTC", start, Array.from({ length: n }, (_, i) => 100 + i));
  const totUp = series("TOTAL", start, Array.from({ length: n }, (_, i) => 1000 + i * 5));
  const domRising = series("BTCD", start, Array.from({ length: n }, (_, i) => 40 + i * 0.2));
  const a = series("AAA", start, Array.from({ length: n }, (_, i) => 50 + (i % 10)));
  const b = series("BBB", start, Array.from({ length: n }, (_, i) => 50 - (i % 5) * 0.5));
  const decision = start + (n - 1) * DAY;
  const spec: IntelligentSpec = {
    ...DEFAULTS,
    regime: "cycle-harvest",
    riskOff: "cash",
    btcMaDays: 200,
    totalMaDays: 50,
    trendDays: 60,
    reversionStrength: 2.0,
    volDays: 60,
    volPower: 1.0,
    floorWeight: 0,
  };
  const assets = [
    { symbol: "AAA", weight: 1 },
    { symbol: "BBB", weight: 1 },
  ];
  const on = intelligentTargets(assets, { AAA: a, BBB: b, TOTAL: totUp, BTCD: domRising }, btcUp, decision, [55, 48], spec);
  assert.notEqual(on, "stay");
  if (on === "stay") return;
  const sumOn = on.reduce((s, r) => s + r.weight, 0);
  assert.ok(Math.abs(sumOn - 1) < 1e-9, "stays 100% invested even when BTCD rises");

  // Bear shield: BTC below 200d -> 100% USDT when floorWeight is 0, or keeps floorWeight per coin when set
  const btcDown = series("BTC", start, Array.from({ length: n }, (_, i) => 300 - i));
  const offZero = intelligentTargets(assets, { AAA: a, BBB: b, TOTAL: totUp }, btcDown, decision, [55, 48], spec);
  assert.notEqual(offZero, "stay");
  if (offZero === "stay") return;
  assert.equal(offZero[0].weight, 0);
  assert.equal(offZero[1].weight, 0);

  const offFloor = intelligentTargets(assets, { AAA: a, BBB: b, TOTAL: totUp }, btcDown, decision, [55, 48], { ...spec, floorWeight: 0.15 });
  assert.notEqual(offFloor, "stay");
  if (offFloor === "stay") return;
  assert.ok(Math.abs(offFloor[0].weight - 0.15) < 1e-9);
  assert.ok(Math.abs(offFloor[1].weight - 0.15) < 1e-9);
});
