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


test("prefers net revenue over quantity and unit price for commerce datasets", () => {
  const p = profileDataset([
    { order_id: "1", product: "A", quantity: 2, unit_price: 10, gross_revenue: 20, net_revenue: 18 },
    { order_id: "2", product: "B", quantity: 3, unit_price: 10, gross_revenue: 30, net_revenue: 27 },
    { order_id: "3", product: "A", quantity: 1, unit_price: 10, gross_revenue: 10, net_revenue: 9 }
  ], "ecommerce_orders.csv");
  assert.equal(p.metric, "net_revenue");
  assert.ok(p.numericColumns.includes("quantity"));
  assert.ok(p.numericColumns.includes("gross_revenue"));
});

test("reports duplicate IDs, negative values, zero values and invalid dates", () => {
  const p = profileDataset([
    { order_id: "A", amount: "-10", Date: "2025-01-01" },
    { order_id: "A", amount: "0", Date: "not-a-date" },
    { order_id: "B", amount: "5", Date: "" }
  ]);
  assert.equal(p.quality.fields.order_id.uniqueCount, 2);
  assert.equal(p.quality.fields.amount.numericParseFailures, 0);
  assert.equal(p.quality.fields.Date.missingCount, 1);
});

test("reports negative, zero, repeated identifier and invalid date quality", () => {
  const p = profileDataset([
    { order_id: "A", amount: "-10", event_date: "2025-01-01" },
    { order_id: "A", amount: "0", event_date: "not-a-date" },
    { order_id: "B", amount: "5", event_date: "2025-02-01" }
  ]);
  assert.equal(p.quality.fields.amount.negativeValueCount, 1);
  assert.equal(p.quality.fields.amount.zeroValueCount, 1);
  assert.equal(p.quality.fields.order_id.duplicateValueCount, 1);
  assert.equal(p.quality.fields.event_date.dateParseFailures, 1);
});
