const test = require("node:test");
const assert = require("node:assert/strict");
const { profileDataset } = require("./profile");
test("detects sparse numeric measures from non-empty values", () => {
  const rows = [
    { Store: "A", Weekly_Sales: "1200.50", Date: "2025-01-03" },
    { Store: "B", Weekly_Sales: "", Date: "2025-01-10" },
    { Store: "A", Weekly_Sales: "980.00", Date: "2025-01-17" },
    { Store: "B", Weekly_Sales: null, Date: "2025-01-24" }
  ];
  const p = profileDataset(rows, "weekly.csv");
  assert.ok(p.numericColumns.includes("Weekly_Sales"));
  assert.equal(p.metric, "Weekly_Sales");
  assert.equal(p.dateColumn, "Date");
  assert.ok(p.dimensionColumns.includes("Store"));
});
test("does not select identifier columns as the primary measure", () => {
  const p = profileDataset([{customer_id:1001,amount:10,region:"East"},{customer_id:1002,amount:20,region:"West"},{customer_id:1003,amount:30,region:"East"}]);
  assert.equal(p.metric, "amount");
  assert.ok(!p.dimensionColumns.includes("customer_id"));
});
test("detects dates from values when the header is not named date", () => {
  const p = profileDataset([{period_start:"2025-01-01",score:4},{period_start:"2025-02-01",score:5},{period_start:"2025-03-01",score:6}]);
  assert.equal(p.dateColumn, "period_start");
});
test("reports missing cells and exact duplicate rows", () => {
  const p = profileDataset([{team:"A",score:5},{team:"A",score:5},{team:"B",score:""}]);
  assert.equal(p.quality.duplicateRows, 1);
  assert.equal(p.quality.missingCells, 1);
});
test("profiles sensitive fields and numeric parse failures without exposing values", () => {
  const p = profileDataset([
    { customer_email: "a@example.com", amount: "10.50" },
    { customer_email: "b@example.com", amount: "not available" },
    { customer_email: "", amount: "12.00" }
  ]);
  assert.deepEqual(p.quality.sensitiveColumns, ["customer_email"]);
  assert.equal(p.quality.fields.amount.numericParseFailures, 1);
  assert.equal(p.quality.fields.customer_email.missingCount, 1);
  assert.ok(p.quality.warnings.some((warning) => warning.includes("personal information")));
});
