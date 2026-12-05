/** Candidate coin screener for selecting an additional rebalancing partner. Pure computation, no IO. */

import { dailyLogReturns, pairCorrelation } from "./correlation.ts";
import { simulate } from "./simulate.ts";
import type { CandleSeries, Frequency, IntelligentSpec, SimInput, SimSuccess } from "./types.ts";

export interface ScreenerRule {
  id: string;
  label: string;
  frequency: Frequency;
  everyDays?: number;
  intelligent?: IntelligentSpec;
}

export interface ScreenerInput {
  core: string[];
  candidates: string[];
  startMs: number;
  endMs: number;
  initialUsdt: number;
  feeBps: number;
  slippageBps: number;
  rules: ScreenerRule[];
  series: Record<string, CandleSeries>;
  btc?: CandleSeries | null;
}

export interface CandidateRuleScore {
  ruleId: string;
  finalEquity: number;
  holdFinal: number;
  alphaVsHold: number;
  maxDrawdown: number;
  sharpe: number;
  fees: number;
  rebalances: number;
  /** Geometric mean of ending coin units divided by buy-and-hold units (when invested). */
  unitMultiple: number | null;
}

export interface CandidateRow {
  symbol: string;
  basket: string[];
  observations: number;
  /** Average daily log-return correlation between candidate and core coins. Lower means less parallel moves. */
  avgCoreCorr: number | null;
  /** Candidate annualized volatility (decimal, e.g. 1.05 = 105%). */
  annVol: number | null;
  /** Average candidate return / BTC return on strong BTC up days (> +0.5%). */
  btcUpCapture: number | null;
  /** Average candidate return / BTC return on strong BTC down days (< -0.5%). */
  btcDownCapture: number | null;
  /** Theoretical annualized Shannon rebalancing bonus: 0.5 * (avgVar - portVar) * 365.25. */
  shannonBonus: number | null;
  /** Exact 4h simulation results keyed by rule.id. */
  byRule: Record<string, CandidateRuleScore>;
}

function variance(values: number[]): number {
  if (values.length < 2) return 0;
  let mean = 0;
  for (const v of values) mean += v;
  mean /= values.length;
  let sum = 0;
  for (const v of values) sum += (v - mean) * (v - mean);
  return sum / (values.length - 1);
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  let s = 0;
  for (const v of values) s += v;
  return s / values.length;
}

function computeStats(
  basket: string[],
  candidate: string,
  series: Record<string, CandleSeries>,
  btc: CandleSeries | null | undefined,
  startMs: number,
  endMs: number,
): Pick<CandidateRow, "observations" | "avgCoreCorr" | "annVol" | "btcUpCapture" | "btcDownCapture" | "shannonBonus"> {
  const core = basket.filter((s) => s !== candidate);
  const candSeries = series[candidate];
  if (!candSeries) {
    return { observations: 0, avgCoreCorr: null, annVol: null, btcUpCapture: null, btcDownCapture: null, shannonBonus: null };
  }

  const corrs: number[] = [];
  for (const c of core) {
    if (!series[c]) continue;
    const p = pairCorrelation(candSeries, series[c], btc ?? null, startMs, endMs);
    if (p.all != null && Number.isFinite(p.all)) corrs.push(p.all);
  }
  const avgCoreCorr = corrs.length > 0 ? mean(corrs) : null;

  const maps = basket.map((sym) => {
    const m = new Map<number, number>();
    const s = series[sym];
    if (s) for (const r of dailyLogReturns(s, startMs, endMs)) m.set(r.day, r.ret);
    return m;
  });

  const candMap = maps[maps.length - 1];
  const candRets = [...candMap.values()];
  const annVol = candRets.length >= 5 ? Math.sqrt(variance(candRets) * 365.25) : null;

  let btcUpCapture: number | null = null;
  let btcDownCapture: number | null = null;
  if (btc) {
    const btcMap = new Map<number, number>();
    for (const r of dailyLogReturns(btc, startMs, endMs)) btcMap.set(r.day, r.ret);
    const upC: number[] = [], upB: number[] = [];
    const dnC: number[] = [], dnB: number[] = [];
    for (const [d, r] of candMap) {
      const br = btcMap.get(d);
      if (br === undefined) continue;
      if (br > 0.005) { upC.push(r); upB.push(br); }
      else if (br < -0.005) { dnC.push(r); dnB.push(br); }
    }
    if (upB.length >= 5 && mean(upB) > 0) btcUpCapture = mean(upC) / mean(upB);
    if (dnB.length >= 5 && mean(dnB) < 0) btcDownCapture = mean(dnC) / mean(dnB);
  }

  const commonDays = [...candMap.keys()].filter((d) => maps.every((m) => m.has(d))).sort((a, b) => a - b);
  let shannonBonus: number | null = null;
  if (commonDays.length >= 10) {
    const n = basket.length;
    const perAsset = maps.map((m) => commonDays.map((d) => m.get(d)!));
    const avgVar = mean(perAsset.map((arr) => variance(arr)));
    const portRets = commonDays.map((_, idx) => {
      let s = 0;
      for (let a = 0; a < n; a++) s += perAsset[a][idx];
      return s / n;
    });
    const portVar = variance(portRets);
    shannonBonus = 0.5 * (avgVar - portVar) * 365.25;
  }

  return {
    observations: commonDays.length,
    avgCoreCorr,
    annVol,
    btcUpCapture,
    btcDownCapture,
    shannonBonus,
  };
}

function unitMultiple(result: SimSuccess): number | null {
  const first = result.points[0];
  const last = result.points[result.points.length - 1];
  if (!first || !last) return null;
  // Compare ending quantities against initial equal-weight buy-and-hold quantities
  let prod = 1;
  let count = 0;
  for (let i = 0; i < result.assets.length; i++) {
    const q0 = first.qty[i];
    const q1 = last.qty[i];
    if (!(q0 > 0) || !(q1 > 0)) return null;
    prod *= q1 / q0;
    count += 1;
  }
  return count > 0 ? prod ** (1 / count) : null;
}

export function screenCandidates(input: ScreenerInput): CandidateRow[] {
  const core = input.core.map((s) => s.trim().toUpperCase()).filter(Boolean);
  const candidates = [...new Set(input.candidates.map((s) => s.trim().toUpperCase()).filter((s) => s && !core.includes(s)))];
  const rows: CandidateRow[] = [];

  for (const cand of candidates) {
    const basket = [...core, cand];
    const stats = computeStats(basket, cand, input.series, input.btc, input.startMs, input.endMs);
    const byRule: Record<string, CandidateRuleScore> = {};

    for (const rule of input.rules) {
      const simIn: SimInput = {
        assets: basket.map((symbol) => ({ symbol, weight: 1 })),
        startMs: input.startMs,
        endMs: input.endMs,
        initialUsdt: input.initialUsdt,
        feeBps: input.feeBps,
        slippageBps: input.slippageBps,
        frequency: rule.frequency,
        everyDays: rule.everyDays ?? 14,
        band: 0,
        fraction: 1,
        trend: { enabled: false, smaDays: 50 },
        blockedBuyPolicy: "keep_winners",
        intelligent: rule.intelligent,
        series: input.series,
        btc: input.btc,
      };
      const res = simulate(simIn);
      if (!res.ok) continue;
      byRule[rule.id] = {
        ruleId: rule.id,
        finalEquity: res.summary.finalEquity,
        holdFinal: res.summary.holdFinal,
        alphaVsHold: res.summary.holdFinal > 0 ? res.summary.finalEquity / res.summary.holdFinal - 1 : 0,
        maxDrawdown: res.summary.maxDrawdown,
        sharpe: res.summary.sharpe,
        fees: res.summary.fees,
        rebalances: res.summary.rebalances,
        unitMultiple: unitMultiple(res),
      };
    }

    rows.push({
      symbol: cand,
      basket,
      ...stats,
      byRule,
    });
  }

  return rows;
}
