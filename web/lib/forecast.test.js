const test = require("node:test");
const assert = require("node:assert/strict");
const { buildForecast } = require("./forecast");

test("builds a forecast and holdout backtest from a linear trend", () => {
  const rows = Array.from({ length: 12 }, (_, month) => ({
    date: new Date(Date.UTC(2025, month, 15)),
    value: 100 + month * 10
  }));
  const result = buildForecast(rows, { horizon: 3 });
  assert.equal(result.ready, true);
  assert.equal(result.forecast.length, 3);
  assert.equal(result.backtest.length, 2);
  assert.ok(result.mae >= 0);
  assert.ok(result.forecast.every(point => point.lower <= point.value && point.value <= point.upper));
});

test("returns an explanation when history is too short", () => {
  const rows = Array.from({ length: 5 }, (_, day) => ({ date: new Date(Date.UTC(2025, 0, day + 1)), value: day }));
  const result = buildForecast(rows, { granularity: "day" });
  assert.equal(result.ready, false);
  assert.match(result.reason, /8 complete time buckets/);
});

test("fills missing calendar buckets with zero rather than silently skipping them", () => {
  const rows = [
    { date: "2025-01-01", value: 10 },
    { date: "2025-03-01", value: 30 },
    { date: "2025-04-01", value: 40 },
    { date: "2025-05-01", value: 50 },
    { date: "2025-06-01", value: 60 },
    { date: "2025-07-01", value: 70 },
    { date: "2025-08-01", value: 80 },
    { date: "2025-09-01", value: 90 }
  ];
  const result = buildForecast(rows);
  assert.equal(result.ready, true);
  assert.equal(result.bucketCount, 9);
});
