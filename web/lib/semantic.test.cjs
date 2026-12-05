const test = require("node:test");
const assert = require("node:assert/strict");
const { buildSemanticModel, validateSemanticModel, getBusinessWeek, findMetric } = require("./semantic");

test("builds a draft metric without pretending its business meaning is approved", () => {
  const model = buildSemanticModel({ metric: "gross_amount", dateColumn: "created_at", dimensionColumns: ["region"], headers: ["gross_amount", "created_at", "region"] });
  assert.equal(model.status, "draft");
  assert.equal(model.metrics[0].sourceColumn, "gross_amount");
  assert.equal(model.metrics[0].approved, false);
  assert.match(model.metrics[0].definition, /Confirm its business meaning/);
});

test("requires metric source columns and explicit metric rules", () => {
  const model = buildSemanticModel({ metric: "sales", headers: ["sales"], dimensionColumns: [] });
  assert.equal(validateSemanticModel(model, { headers: ["sales"] }).valid, true);
  model.metrics[0].sourceColumn = "revenue_that_does_not_exist";
  assert.equal(validateSemanticModel(model, { headers: ["sales"] }).valid, false);
});

test("uses Monday through Sunday in the configured business timezone", () => {
  const monday = getBusinessWeek("2026-11-30T15:00:00.000Z", "America/New_York");
  const sunday = getBusinessWeek("2026-12-06T23:00:00.000Z", "America/New_York");
  assert.equal(monday.startDate, "2026-11-30");
  assert.equal(monday.endDate, "2026-12-06");
  assert.deepEqual(sunday, monday);
});

test("does not guess a metric when the question does not identify one", () => {
  const model = buildSemanticModel({ metric: "net_sales" });
  assert.equal(findMetric(model, "How are things doing?"), null);
  assert.equal(findMetric(model, "Show net sales"), model.metrics[0]);
});
