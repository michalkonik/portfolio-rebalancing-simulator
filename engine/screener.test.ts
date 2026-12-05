import assert from "node:assert/strict";
import test from "node:test";
import { screenCandidates } from "./screener.ts";
import type { CandleSeries } from "./types.ts";
import { variantById } from "./variants.ts";

const DAY = 86_400_000;

function mkSeries(symbol: string, start: number, closes: number[]): CandleSeries {
  return {
    symbol,
    t: closes.map((_, i) => start + i * DAY),
    o: closes.slice(),
    c: closes.slice(),
  };
}

test("screener identifies lower correlation and higher Shannon bonus for non-parallel spiker", () => {
  const start = Date.UTC(2024, 0, 1);
  const n = 120;
  const btc = Array.from({ length: n }, (_, i) => 100 * Math.exp(0.002 * i + 0.02 * Math.sin(i / 5)));
  const coreA = Array.from({ length: n }, (_, i) => 50 * Math.exp(0.002 * i + 0.18 * Math.sin(i / 6)));
  const coreB = Array.from({ length: n }, (_, i) => 20 * Math.exp(0.002 * i + 0.18 * Math.sin(i / 6 + 0.2)));
  // Parallel candidate moves nearly identically to coreA/coreB
  const parallel = Array.from({ length: n }, (_, i) => 10 * Math.exp(0.002 * i + 0.18 * Math.sin(i / 6 + 0.1)));
  // Orthogonal spiker moves out-of-phase with coreA/coreB
  const ortho = Array.from({ length: n }, (_, i) => 10 * Math.exp(0.002 * i - 0.22 * Math.sin(i / 6)));

  const series = {
    BTC: mkSeries("BTC", start, btc),
    COREA: mkSeries("COREA", start, coreA),
    COREB: mkSeries("COREB", start, coreB),
    PAR: mkSeries("PAR", start, parallel),
    ORTHO: mkSeries("ORTHO", start, ortho),
  };

  const rows = screenCandidates({
    core: ["COREA", "COREB"],
    candidates: ["PAR", "ORTHO"],
    startMs: start,
    endMs: start + (n - 1) * DAY,
    initialUsdt: 10_000,
    feeBps: 10,
    slippageBps: 5,
    rules: [
      { id: "hold", label: "Hold", frequency: "none" },
      { id: "plain", label: "Plain 14d", frequency: "custom", everyDays: 14 },
      { id: "spike", label: "Spike Harvester", frequency: "custom", everyDays: 14, intelligent: variantById("alts-spike-harvest")!.spec },
    ],
    series,
    btc: series.BTC,
  });

  assert.equal(rows.length, 2);
  const par = rows.find((r) => r.symbol === "PAR")!;
  const ort = rows.find((r) => r.symbol === "ORTHO")!;
  assert.ok((ort.avgCoreCorr ?? 1) < (par.avgCoreCorr ?? -1), "orthogonal coin has much lower correlation");
  assert.ok((ort.shannonBonus ?? 0) > (par.shannonBonus ?? 1), "orthogonal coin has higher Shannon rebalancing bonus");
  assert.ok(ort.byRule.spike.alphaVsHold > par.byRule.spike.alphaVsHold, "orthogonal coin earns higher rebalancing alpha");
});
