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

test("detects day-month-year dates used by Walmart sales exports", () => {
  const rows = [
    { Store: 1, Date: "05-02-2010", Weekly_Sales: "1643690.90" },
    { Store: 1, Date: "12-02-2010", Weekly_Sales: "1641957.44" },
    { Store: 2, Date: "19-02-2010", Weekly_Sales: "841127.55" }
  ];
  const p = profileDataset(rows, "Walmart_Sales.csv");
  assert.equal(p.dateColumn, "Date");
  assert.equal(p.metric, "Weekly_Sales");
  assert.equal(p.orderIdColumn, null);
});
test("does not treat Store or Customer IDs as order identifiers", () => {
  const p = profileDataset([
    { Store: 1, Customer_ID: "C1", Weekly_Sales: 100 },
    { Store: 2, Customer_ID: "C2", Weekly_Sales: 200 }
  ]);
  assert.equal(p.orderIdColumn, null);
});
test("detects actual order identifiers", () => {
  const p = profileDataset([
    { Order_ID: "O1", Store: 1, Sales: 100 },
    { Order_ID: "O2", Store: 1, Sales: 200 }
  ]);
  assert.equal(p.orderIdColumn, "Order_ID");
});

test("does not interpret numeric store identifiers as dates", () => {
  const p = profileDataset([
    { Store: 1, Date: "05-02-2010", Weekly_Sales: 1643690.90 },
    { Store: 2, Date: "12-02-2010", Weekly_Sales: 1641957.44 },
    { Store: 3, Date: "19-02-2010", Weekly_Sales: 1611968.17 }
  ], "Walmart_Sales.csv");
  assert.equal(p.dateColumn, "Date");
  assert.equal(p.quality.fields.Date.dateParseFailures, 0);
});

test("prefers Weekly_Sales over contextual Walmart indicators such as CPI", () => {
  const rows = [
    { Store: 1, Date: "05-02-2010", Weekly_Sales: 1643690.90, Holiday_Flag: 0, Temperature: 42.31, Fuel_Price: 2.572, CPI: 211.096358, Unemployment: 8.106 },
    { Store: 1, Date: "12-02-2010", Weekly_Sales: 1641957.44, Holiday_Flag: 1, Temperature: 38.51, Fuel_Price: 2.548, CPI: 211.242170, Unemployment: 8.106 },
    { Store: 2, Date: "19-02-2010", Weekly_Sales: 841127.55, Holiday_Flag: 0, Temperature: 39.93, Fuel_Price: 2.514, CPI: 211.289143, Unemployment: 8.106 }
  ];
  const p = profileDataset(rows, "Walmart.csv");
  assert.equal(p.metric, "Weekly_Sales");
  assert.ok(p.numericColumns.includes("CPI"));
  assert.ok(p.numericColumns.includes("Weekly_Sales"));
  assert.ok(p.dimensionColumns.includes("Store"));
});

test("prefers sales over contextual numeric columns regardless of header order", () => {
  const rows = [
    { CPI: 211.1, Fuel_Price: 2.57, Store: 1, Weekly_Sales: 1000 },
    { CPI: 211.2, Fuel_Price: 2.58, Store: 2, Weekly_Sales: 2000 },
    { CPI: 211.3, Fuel_Price: 2.59, Store: 1, Weekly_Sales: 3000 }
  ];
  assert.equal(profileDataset(rows).metric, "Weekly_Sales");
});


test("treats numeric Store identifiers as dimensions, not numeric measures", () => {
  const rows = [
    { Store: 1, Date: "05-02-2010", Weekly_Sales: 1000, CPI: 211.1 },
    { Store: 2, Date: "12-02-2010", Weekly_Sales: 2000, CPI: 211.2 },
    { Store: 1, Date: "19-02-2010", Weekly_Sales: 3000, CPI: 211.3 }
  ];
  const p = profileDataset(rows, "Walmart_Sales.csv");
  assert.ok(!p.numericColumns.includes("Store"));
  assert.ok(p.dimensionColumns.includes("Store"));
  assert.equal(p.metric, "Weekly_Sales");
  assert.equal(p.quality.fields.Store.uniqueCount, 2);
});
