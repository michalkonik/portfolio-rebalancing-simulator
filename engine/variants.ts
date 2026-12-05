import type { IntelligentSpec } from "./types.ts";

export type BookKind = "btc-eth" | "alts-stable" | "btc-alts" | "alts";

export interface AlgoVariant {
  id: string;
  book: BookKind;
  label: string;
  rule: string;
  results: string;
  when: string;
  spec: IntelligentSpec;
}

const pair = {
  enabled: true,
  score: "absolute" as const,
  momentumDays: 30,
  trendDays: 50,
  leaderWeight: 0.8,
  defense: "equal" as const,
};

const cash: IntelligentSpec = {
  ...pair,
  regime: "cowen",
  riskOff: "cash",
  btcMaDays: 200,
  btcFastMaDays: 0,
  dominanceMaDays: 50,
  totalMaDays: 50,
};

const spikeHarvest: IntelligentSpec = {
  ...pair,
  trendDays: 60,
  regime: "spike-harvest",
  reversionStrength: 2.0,
  volDays: 60,
  volPower: 1.0,
  floorWeight: 0.15,
  minDrift: 0.02,
};

const cycleHarvest: IntelligentSpec = {
  ...pair,
  trendDays: 60,
  regime: "cycle-harvest",
  riskOff: "cash",
  btcMaDays: 200,
  totalMaDays: 50,
  reversionStrength: 2.0,
  volDays: 60,
  volPower: 1.0,
  floorWeight: 0,
  minDrift: 0.02,
};

/** Scored rules a user can still pick. The first in each book is the one the past test favored, not a hidden default. */
export const VARIANTS: AlgoVariant[] = [
  {
    id: "btc-eth-stay300-floor10",
    book: "btc-eth",
    label: "300-day bitcoin switch, 10% floor",
    rule: "Every 14 days. While bitcoin is above its 300-day average, the stronger of bitcoin and ether, measured over 30 days and only if it is also above its 50-day average, gets 80%. The other keeps 20%. While bitcoin is below its 300-day average, the book is left alone. Each coin keeps at least 10%, so ether cannot be sold out.",
    results: "From $10,000, 17 August 2017 through 20 November 2026, with a 0.10% fee and 0.05% slippage: $498,328, against $93,972 for holding and $122,467 for a plain rebalance. It ended with 7.62 BTC and 30.39 ETH. It beat holding on 7 of the 8 named stretches. The miss was the 2017 bull, $28,168 against $32,994. The 2018 bear finished at $3,837 against $1,431, and the 2020–21 bull at $325,516 against $258,447, with both coins still held.",
    when: "Best measured rule for this book. Use this for a bull or a bear when the book has to keep both coins. It is the best measured balance of dollars and a remaining ether stack. It is not a euphoria rule: nothing here detects a blow-off.",
    spec: { ...pair, regime: "btc-stay", regimeDays: 300, floorWeight: 0.1 },
  },
  {
    id: "btc-eth-stay300",
    book: "btc-eth",
    label: "300-day bitcoin switch, no floor",
    rule: "Every 14 days. Same 300-day switch and 80/20 tilt as the floored rule, but a coin may be sold down to zero.",
    results: "Same costs and span: $640,714, against $93,972 for holding and $122,467 for a plain rebalance. That is the highest finish. It ended with 10.87 BTC and no ether. It also missed only the 2017 bull ($28,391 against $32,994). The 2018 bear made $4,242 against $1,431 and held no ether. On a separate sample of 17 overlapping 3.5-year windows it beat both holding and a plain rebalance 17 times out of 17, and the median window still ended with no ether.",
    when: "Use this in a bitcoin uptrend when the dollar result matters more than keeping ether. Do not use it when ether has to survive a bear: the 2018 bear and the 2024–26 stretch both finished with no ether.",
    spec: { ...pair, regime: "btc-stay", regimeDays: 300 },
  },
  {
    id: "btc-eth-stay200",
    book: "btc-eth",
    label: "200-day bitcoin switch",
    rule: "Every 14 days. The 80/20 tilt runs only while bitcoin is above its 200-day average. Below that, the book is left alone. There is no floor, so a coin can be sold out.",
    results: "Same costs and span: $470,341, against $93,972 for holding. It ended with 7.98 BTC and no ether. It lost the 2017 bull and the 2019 stretch, and beat holding on the other named stretches. On the 17 overlapping 3.5-year windows it beat both benchmarks on 76.5%.",
    when: "This is the rule the app used before the longer history was scored. It is still available. The 300-day rules made more on that history. It is a weaker bear hold than the 10% floor, because it can sell all the ether.",
    spec: { ...pair, regime: "btc-stay", regimeDays: 200 },
  },
  {
    id: "btc-eth-band-floor10",
    book: "btc-eth",
    label: "Weekly band, 10% floor",
    rule: "Every 14 days. Bitcoin is treated as strong only when the last completed weekly close is above both the 20-week average and the 21-week exponential average. Ether gets the 80% tilt only when it is also up over 90 days in dollars and above its 90-day average against bitcoin. From 2022, a rise in the fixed-basket dominance over 180 days blocks that tilt. Below the band, a book that holds bitcoin stays in bitcoin and is not sold into USDT. Each coin keeps at least 10%.",
    results: "Same costs and span: $258,353, against $93,972 for holding, ending with 3.95 BTC and 15.76 ETH. It beat holding on 6 of the 8 named stretches. It tied holding in the 2017 bull and lost the 2020–21 bull, $233,235 against $258,447. A slower variant, a 20% floor with a 140-day ether/bitcoin average and a 90-day dominance window, finished lower still, at $182,246, and also lost 2020–21.",
    when: "Use this when you want the book to stay with bitcoin unless ether has been leading for months. It kept both coins through the bears. It is the wrong rule for a strong ether uptrend: it sat out most of 2020–21. Euphoria is not scored. This band does step back when dominance is not falling, so a late alt frenzy is where it will lag.",
    spec: {
      ...pair,
      regime: "cowen-band",
      bandWeeks: 20,
      bandEmaWeeks: 21,
      dominanceTrendDays: 180,
      pairMaDays: 90,
      floorWeight: 0.1,
    },
  },
  {
    id: "btc-alts-stay200",
    book: "btc-alts",
    label: "200-day bitcoin switch",
    rule: "Every 14 days, for bitcoin plus one or more altcoins, not the bitcoin-and-ether pair. While bitcoin is above its 200-day average, the strongest selected coin above its 50-day average, by its own 30-day dollar gain, gets 80%. The rest is split across the other selected coins. While bitcoin is below that average, the book is left alone. Bitcoin is not added and is not sold just because the switch is off.",
    results: "448 saved books, four stretches (the 2022 bear, the 2023–24 bull, 2024–26, and November 2021 through 20 November 2026): 1,792 runs, none skipped. Beat both holding and a plain rebalance on 56.0%. Bull stretches 70.4%. The 2022 bear 27.2%. Median gap versus holding on the long stretch was +$1,365.",
    when: "Best measured rule for this book. Use this in an uptrend. Do not expect it to rescue the book in a bear: with bitcoin under the average it holds the alts through the drop, and the bear pass rate was 27%. No euphoria test exists for this book.",
    spec: { ...pair, regime: "btc-stay", regimeDays: 200 },
  },
  {
    id: "btc-alts-stay300",
    book: "btc-alts",
    label: "300-day bitcoin switch",
    rule: "Every 14 days. The same tilt, with the switch at bitcoin's 300-day average instead of 200.",
    results: "Same 1,792 runs. Beat both benchmarks on 46.3%. Bull stretches 63.4%. The 2022 bear 15.4%. Median gap versus holding on the long stretch was +$396, less than the 200-day rule.",
    when: "This is the runner-up. The longer average that won on bitcoin-and-ether lost here, in the bull stretches and in the bear. Prefer the 200-day switch unless you specifically want the same 300-day gate as the pair.",
    spec: { ...pair, regime: "btc-stay", regimeDays: 300 },
  },
  {
    id: "alts-stable-stay200",
    book: "alts-stable",
    label: "200-day bitcoin switch, weak coins to USDT",
    rule: "Every 14 days, for USDT plus altcoins, with no bitcoin in the book. While bitcoin is above its 200-day average, a selected coin below its 50-day average, or without a positive 30-day dollar gain, is sold into USDT. A coin that still qualifies can receive the 80% leader weight. While bitcoin is below its 200-day average, the book is left alone.",
    results: "448 saved books, the same four stretches: 1,594 runs, 198 skipped because the coin was not listed yet. Beat both benchmarks on 73.0%. Bull stretches 57.5%. The 2022 bear 88.8%. Median gap versus holding on the long stretch was +$6,159.",
    when: "Best measured rule for this book. Use this in a bear and in a mixed stretch. The bear result is the reason to keep it. In a broad uptrend it is only a modest edge over holding. It is not a euphoria rule.",
    spec: { ...pair, regime: "btc-stay", regimeDays: 200 },
  },
  {
    id: "alts-stable-stay300",
    book: "alts-stable",
    label: "300-day bitcoin switch, weak coins to USDT",
    rule: "Every 14 days. The same USDT rule, with the switch at bitcoin's 300-day average.",
    results: "Same runs: beat both on 60.3%. Bull stretches 58.3%, about the same as the 200-day rule. The 2022 bear fell to 28.6%. Median gap versus holding on the long stretch was +$5,642.",
    when: "Runner-up. The bull result is close to the 200-day rule, and the bear result is much worse. Use the 200-day switch unless you have a reason to wait longer before protecting the book.",
    spec: { ...pair, regime: "btc-stay", regimeDays: 300 },
  },
  {
    id: "alts-cycle-harvest",
    book: "alts",
    label: "Cycle-aware spike harvester (bear shield)",
    rule: "Every 14 days, for altcoins only. While bitcoin is above its 200-day average and total market cap is above its 50-day average, the book stays 100% invested and harvests non-parallel spikes: coins extended above their 60-day average are trimmed into lagging peers, scaled by inverse 60-day volatility (skipping trades under a 2% drift band). Drops the dominance filter that sat out bitcoin-led bull legs. When bitcoin or total cap breaks below its average, the book shifts into USDT cash (keeping any coin floor you set).",
    results: "On 30 diverse 3-altcoin books across four long stretches (2022 bear, 2023–25 bull, 2024–26 mixed, and 2021–26 5-year cycle; 120 4h runs): beat both holding and a plain rebalance on 76.7% (vs 75.0% for the older cash-dominance rule), beat hold on 78.3%, captured 53% more of the 2023–25 bull cycle (0.72× hold vs 0.47×), kept full 2022 bear protection (6.24× hold), and raised the 5-year median dollar gap vs hold from +$9,032 to +$11,281. Setting Bitcoin average to 0 uses Total Cap 50d alone for faster bear-to-bull re-entry.",
    when: "Best measured rule for full-cycle altcoin books when you want both non-parallel spike harvesting in uptrends and USDT protection in confirmed bear markets. Unlike the older dominance rule, it stays invested during bitcoin-led bull rallies.",
    spec: cycleHarvest,
  },
  {
    id: "alts-spike-harvest",
    book: "alts",
    label: "Spike harvester + risk parity (always invested)",
    rule: "Every 14 days, for altcoins only, with zero USDT cash exits. Measures each coin's log-extension above its 60-day average relative to the basket and tilts away from spiked coins into lagging peers, weighted inversely by 60-day volatility. Each coin keeps at least a 15% floor, and moves smaller than a 2% drift band are skipped to save fees.",
    results: "On 30 diverse 3-altcoin books across four long stretches (120 4h runs): the only intelligent altcoin rule that beat buy-and-hold across the full 2023–25 bull cycle (1.06× median vs 0.84× for momentum-stay and 0.47× for cash-dominance), and finished 1.10× hold over the 5-year cycle. On 5,405 general altcoin windows (2022–26) it beat both hold and plain rebalance on 51.3% (vs 26.9% for momentum-stay). On TAO/PENDLE + NEAR over 2024–26 (2.6 years) it turned $3,008 hold into $6,555 (2.18× hold, +47% vs plain rebalance).",
    when: "Best rule for a bull uptrend or cycle-bottom accumulation when you want to stay 100% in your coins and compound non-parallel spikes without risking premature exits to USDT. Does not shield against a multi-year bear market.",
    spec: spikeHarvest,
  },
  {
    id: "alts-cash",
    book: "alts",
    label: "Cash when a filter fails (legacy dominance gate)",
    rule: "Every 14 days, for altcoins only. The 80% leader weight is used only while bitcoin is above its 200-day average, dominance is below its 50-day average, and the stored total is above its 50-day average. Otherwise the book is sold into USDT. Dominance and total are the stored basket, not a live feed. The day counts below are editable. The measured results use 200, 50, and 50.",
    results: "On the four long stretches, 550 books gave 2,080 runs, 120 skipped: beat both benchmarks on 70.2%. Bull stretches 52.3%. The 2022 bear 84.4%. Median gap versus holding on November 2021 through 20 November 2026 was +$8,245. The separate full test, 5,000 windows of 90 to 540 days from March 2022 through 20 November 2026, was 2,623,234 runs: beat both on 62.9%, 40.1% when bitcoin rose over the window, 85.7% when it fell.",
    when: "Legacy defensive bear rule. Strong in a bear, but in an uptrend its dominance filter often sits in cash while alts rise (only 0.47× hold on 2023–25 bull). A euphoria rally, alts rising while dominance also rises, is where it lags. Prefer Cycle-aware spike harvester for full cycles or Spike harvester for pure bull uptrends.",
    spec: cash,
  },
  {
    id: "alts-stay",
    book: "alts",
    label: "Leave the book alone when a filter fails",
    rule: "Every 14 days. The same three filters and the same leader tilt. When a filter fails, nothing is sold. The current mix stays.",
    results: "Same four stretches and 2,080 runs: beat both benchmarks on 26.9%. Bull stretches 40.8%. The 2022 bear 9.6%. Median gap versus holding on the long stretch was -$584.",
    when: "Runner-up, and a weak one. Use it only if you refuse to hold USDT. It lost to holding on the long stretch and almost never won the bear. It is not the uptrend or euphoria fix: the bull rate was worse than cash.",
    spec: { ...cash, riskOff: "stay" },
  },
  {
    id: "alts-mix",
    book: "alts",
    label: "Return to your weights when a filter fails",
    rule: "Every 14 days. The same three filters and the same leader tilt. When a filter fails, the book trades back to the weights you typed.",
    results: "Same 2,080 runs: beat both on 25.8%. Bull stretches 41.1%. The 2022 bear 9.8%. Median gap versus holding on the long stretch was -$432.",
    when: "Also a runner-up that lost money against holding. Prefer cash in a bear. Prefer neither of these two in an uptrend. Euphoria is not solved by returning to equal weights.",
    spec: { ...cash, riskOff: "mix" },
  },
];

export function variantsFor(book: BookKind): AlgoVariant[] {
  return VARIANTS.filter((variant) => variant.book === book);
}

const DEFAULTS: Record<BookKind, string> = {
  "btc-eth": "btc-eth-stay300-floor10",
  "btc-alts": "btc-alts-stay200",
  "alts-stable": "alts-stable-stay200",
  alts: "alts-cycle-harvest",
};

export function variantById(id: string): AlgoVariant | null {
  return VARIANTS.find((variant) => variant.id === id) ?? null;
}

export function defaultVariant(book: BookKind): AlgoVariant {
  const found = variantById(DEFAULTS[book]);
  if (!found) throw new Error(`Missing default for ${book}`);
  return found;
}

export interface Tunable {
  key: string;
  label: string;
  hint: string;
  value: number;
  min: number;
  max: number;
  step: number;
}

function days(fields: Tunable[], key: string, label: string, hint: string, value: number | undefined, fallback: number): void {
  fields.push({ key, label, hint, value: value ?? fallback, min: 0, max: 400, step: 1 });
}

/** Knobs the selected rule actually reads. The value is the number that was scored. */
export function tunableFields(spec: IntelligentSpec): Tunable[] {
  const fields: Tunable[] = [];
  if (spec.regime === "btc-stay" || spec.regime === "btc-mix") {
    days(fields, "regimeDays", "Bitcoin average, days", "The tilt runs only while bitcoin is above this average.", spec.regimeDays, 200);
  }
  if (spec.regime === "cowen-band") {
    days(fields, "bandWeeks", "Slow band, weeks", "The last weekly close must be above this average.", spec.bandWeeks, 20);
    days(fields, "bandEmaWeeks", "Fast band, weeks", "The last weekly close must also be above this exponential average.", spec.bandEmaWeeks, 21);
    days(fields, "pairMaDays", "Ether versus bitcoin, days", "Ether is tilted only while it is above this average against bitcoin.", spec.pairMaDays, 90);
    days(fields, "dominanceTrendDays", "Dominance window, days", "From 2022, a rise in dominance over this many days blocks the tilt.", spec.dominanceTrendDays, 180);
  }
  if (spec.regime === "cowen") {
    days(fields, "btcMaDays", "Bitcoin average, days", "Tilt only while bitcoin closes above this average. 0 turns it off.", spec.btcMaDays, 200);
    days(fields, "btcFastMaDays", "Bitcoin fast average, days", "A second bitcoin average. Both must pass. 0 turns it off.", spec.btcFastMaDays, 0);
    days(fields, "dominanceMaDays", "Dominance average, days", "Tilt only while dominance is below this average. 0 turns it off.", spec.dominanceMaDays, 50);
    days(fields, "totalMaDays", "Total market cap average, days", "Tilt only while the stored total is above this average. 0 turns it off.", spec.totalMaDays, 50);
  }
  if (spec.regime === "spike-harvest" || spec.regime === "cycle-harvest") {
    if (spec.regime === "cycle-harvest") {
      days(fields, "btcMaDays", "Bitcoin average, days", "Stay invested only while bitcoin is above this average. 0 turns it off (Total Cap only).", spec.btcMaDays, 200);
      days(fields, "totalMaDays", "Total market cap average, days", "Stay invested only while stored total market cap is above this average. 0 turns it off.", spec.totalMaDays, 50);
    }
    days(fields, "trendDays", "Extension average, days", "Coins stretched above this trailing average are trimmed into lagging peers.", spec.trendDays, 60);
    fields.push({
      key: "reversionStrength",
      label: "Spike trim strength",
      hint: "How aggressively to underweight overextended coins vs lagging peers. 0 disables mean-reversion tilt.",
      value: spec.reversionStrength ?? 2,
      min: 0,
      max: 6,
      step: 0.25,
    });
    days(fields, "volDays", "Volatility window, days", "Trailing daily volatility window for inverse-volatility risk parity. 0 turns it off.", spec.volDays, 60);
    fields.push({
      key: "volPower",
      label: "Inverse-vol power",
      hint: "1 = full inverse-volatility weighting, 0.5 = square-root risk parity, 0 = equal base weights.",
      value: spec.volPower ?? 1,
      min: 0,
      max: 2,
      step: 0.25,
    });
    fields.push({
      key: "minDriftPercent",
      label: "Min drift band, percent",
      hint: "Skip a rebalance when every coin is within this many percentage points of its target weight.",
      value: Math.round((spec.minDrift ?? 0) * 100),
      min: 0,
      max: 20,
      step: 1,
    });
    fields.push({
      key: "floorPercent",
      label: "Coin floor, percent",
      hint: "Minimum share for each selected coin. For bear shield, 0 allows 100% USDT cash.",
      value: Math.round((spec.floorWeight ?? 0) * 100),
      min: 0,
      max: 40,
      step: 1,
    });
    return fields;
  }
  days(fields, "momentumDays", "Momentum, days", "How far back the leader's return is measured.", spec.momentumDays, 30);
  days(fields, "trendDays", "Coin average, days", "A coin can lead only while its price is above this average.", spec.trendDays, 50);
  fields.push({
    key: "leaderPercent",
    label: "Leader weight, percent",
    hint: "Share given to the leader while the rule is on. The rest stays in the other selected coins.",
    value: Math.round(spec.leaderWeight * 100),
    min: 5,
    max: 100,
    step: 1,
  });
  fields.push({
    key: "floorPercent",
    label: "Coin floor, percent",
    hint: "Minimum share for each selected coin. 0 lets a coin be sold out.",
    value: Math.round((spec.floorWeight ?? 0) * 100),
    min: 0,
    max: 40,
    step: 1,
  });
  return fields;
}

export function applyTunables(spec: IntelligentSpec, values: Record<string, number>): IntelligentSpec {
  const next: IntelligentSpec = { ...spec };
  const bag = next as unknown as Record<string, number>;
  for (const field of tunableFields(spec)) {
    const raw = values[field.key];
    if (raw == null || !Number.isFinite(raw)) continue;
    if (field.key === "leaderPercent") next.leaderWeight = Math.min(1, Math.max(0.05, raw / 100));
    else if (field.key === "floorPercent") next.floorWeight = Math.max(0, raw / 100);
    else if (field.key === "minDriftPercent") next.minDrift = Math.min(0.5, Math.max(0, raw / 100));
    else bag[field.key] = Math.max(0, raw);
  }
  return next;
}

/** Older saved books stored only the book kind. That meant the 200-day switch, or cash for alts. */
export function legacyVariant(book: { algo?: BookKind; variant?: string; riskOff?: string }): string | null {
  if (book.variant && variantById(book.variant)) return book.variant;
  if (book.algo === "alts") {
    if (book.riskOff === "stay") return "alts-stay";
    if (book.riskOff === "mix") return "alts-mix";
    return "alts-cash";
  }
  if (book.algo === "btc-eth" || book.algo === "btc-alts" || book.algo === "alts-stable") return `${book.algo}-stay200`;
  return null;
}
