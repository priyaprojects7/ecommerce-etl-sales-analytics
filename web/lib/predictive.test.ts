import test from "node:test";
import assert from "node:assert/strict";
import { buildPredictiveAnalysis } from "./predictive.ts";

const points = Array.from({ length: 8 }, (_, index) => ({
  month: "M" + (index + 1),
  sales: 100 + index * 10,
  sortKey: new Date(2025, index, 1).getTime()
}));

test("builds a three-period upward forecast from chronological observations", () => {
  const result = buildPredictiveAnalysis(points);
  assert.ok(result);
  assert.equal(result.forecast.length, 3);
  assert.equal(result.trend, "increasing");
  assert.ok(result.forecast[0].forecast > points[points.length - 1].sales);
});

test("flags a large deviation from the fitted trend", () => {
  const withSpike = points.map((point, index) => index === 5 ? { ...point, sales: 900 } : point);
  const result = buildPredictiveAnalysis(withSpike);
  assert.ok(result);
  assert.ok(result.anomalies.some((anomaly) => anomaly.month === "M6"));
});

test("does not forecast when fewer than six valid periods exist", () => {
  assert.equal(buildPredictiveAnalysis(points.slice(0, 5)), null);
});

test("rejects unsupported forecast horizons", () => {
  assert.equal(buildPredictiveAnalysis(points, 13), null);
});
