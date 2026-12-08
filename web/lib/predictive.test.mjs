import test from "node:test";
import assert from "node:assert/strict";
import { buildPredictiveAnalysis } from "./predictive.mjs";
const points = Array.from({ length: 8 }, (_, index) => ({
  month: "M" + (index + 1),
  sales: 100 + index * 10,
  sortKey: new Date(2025, index, 1).getTime()
}));
test("builds an upward three-period forecast from chronological observations", () => {
  const result = buildPredictiveAnalysis(points);
  assert.ok(result);
  assert.equal(result.forecast.length, 3);
  assert.equal(result.trend, "increasing");
  assert.ok(result.forecast[0].forecast > points.at(-1).sales);
});
test("flags a large deviation from the fitted trend", () => {
  const withSpike = points.map((point, index) => index === 5 ? { ...point, sales: 900 } : point);
  const result = buildPredictiveAnalysis(withSpike);
  assert.ok(result);
  assert.ok(result.anomalies.some((anomaly) => anomaly.month === "M6"));
});
test("does not forecast with fewer than six valid periods", () => {
  assert.equal(buildPredictiveAnalysis(points.slice(0, 5)), null);
});
test("rejects unsupported forecast horizons", () => {
  assert.equal(buildPredictiveAnalysis(points, 13), null);
});
test("ignores invalid observations and sorts history chronologically", () => {
  const shuffled = [...points].reverse().concat([{ month: "bad", sales: NaN, sortKey: 1 }]);
  const result = buildPredictiveAnalysis(shuffled);
  assert.ok(result);
  assert.equal(result.historyCount, 8);
  assert.ok(result.forecast[0].sortKey > points.at(-1).sortKey);
});
test("keeps a flat series stable and forecast non-negative", () => {
  const flat = points.map((point) => ({ ...point, sales: 0 }));
  const result = buildPredictiveAnalysis(flat);
  assert.ok(result);
  assert.equal(result.trend, "stable");
  assert.ok(result.forecast.every((point) => point.forecast >= 0 && point.lower >= 0));
});

test("uses elapsed calendar months when history has gaps", () => {
  const spaced = [
    { month: "Jan 25", sales: 100, sortKey: new Date(2025, 0, 1).getTime() },
    { month: "Mar 25", sales: 120, sortKey: new Date(2025, 2, 1).getTime() },
    { month: "May 25", sales: 140, sortKey: new Date(2025, 4, 1).getTime() },
    { month: "Jul 25", sales: 160, sortKey: new Date(2025, 6, 1).getTime() },
    { month: "Sep 25", sales: 180, sortKey: new Date(2025, 8, 1).getTime() },
    { month: "Nov 25", sales: 200, sortKey: new Date(2025, 10, 1).getTime() }
  ];
  const result = buildPredictiveAnalysis(spaced);
  assert.ok(result);
  assert.equal(result.forecast[0].month, "Dec 25");
  assert.ok(Math.abs(result.forecast[0].forecast - 210) < 0.001);
});

test("forecast uncertainty widens farther into the future", () => {
  const noisy = points.map((point, index) => ({ ...point, sales: point.sales + [0, 8, -5, 12, -7, 5, -3, 9][index] }));
  const result = buildPredictiveAnalysis(noisy);
  assert.ok(result);
  const widths = result.forecast.map((point) => point.upper - point.lower);
  assert.ok(widths[1] > widths[0]);
  assert.ok(widths[2] > widths[1]);
});
