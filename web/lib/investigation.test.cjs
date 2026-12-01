const test = require("node:test");
const assert = require("node:assert/strict");
const { buildChangeInvestigation, parseMetric } = require("./investigation");

test("parses currency and accounting negatives", () => {
  assert.equal(parseMetric("$1,250.50"), 1250.5);
  assert.equal(parseMetric("(200)"), -200);
  assert.equal(parseMetric("not a number"), null);
});

test("quantifies the groups contributing to a period-over-period change", () => {
  const rows = [
    { date: new Date("2026-01-01T12:00:00Z"), category: "A", sales: 100 },
    { date: new Date("2026-01-01T12:00:00Z"), category: "B", sales: 100 },
    { date: new Date("2026-01-31T12:00:00Z"), category: "A", sales: 180 },
    { date: new Date("2026-01-31T12:00:00Z"), category: "B", sales: 90 }
  ];
  const result = buildChangeInvestigation(rows, { periodDays: 30, metricLabel: "Sales", groupLabel: "Category" });
  assert.equal(result.previous.total, 200);
  assert.equal(result.current.total, 270);
  assert.equal(result.change, 70);
  assert.equal(result.drivers[0].name, "A");
  assert.equal(result.drivers[0].contribution, 80);
  assert.equal(result.drivers[1].contribution, -10);
});

test("returns null when either comparison window has no data", () => {
  const rows = [{ date: new Date("2026-01-30"), category: "A", sales: 100 }];
  assert.equal(buildChangeInvestigation(rows, { periodDays: 30 }), null);
});
