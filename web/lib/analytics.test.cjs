const test = require("node:test");
const assert = require("node:assert/strict");
const { parseNumericValue, buildGeneratedChartData, buildGroupDrilldown } = require("./analytics.js");

test("parses currency, percentages, commas and accounting negatives", () => {
  assert.equal(parseNumericValue("$1,250.50"), 1250.5);
  assert.equal(parseNumericValue("12.5%"), 12.5);
  assert.equal(parseNumericValue("(42.25)"), -42.25);
  assert.equal(parseNumericValue("not a number"), null);
});

test("groups arbitrary dimensions and sums a selected numeric field", () => {
  const rows = [
    { id: "1", raw: { Store: "A", Weekly_Sales: "100" } },
    { id: "2", raw: { Store: "A", Weekly_Sales: "150" } },
    { id: "3", raw: { Store: "B", Weekly_Sales: "80" } }
  ];
  assert.deepEqual(buildGeneratedChartData({ chartType: "bar", groupByField: "Store", valueField: "Weekly_Sales", aggregation: "sum" }, rows).map(({name,value}) => ({name,value})), [
    { name: "A", value: 250 },
    { name: "B", value: 80 }
  ]);
});

test("calculates averages and record counts", () => {
  const rows = [
    { raw: { Department: "Sales", Score: 80 } },
    { raw: { Department: "Sales", Score: 100 } },
    { raw: { Department: "Support", Score: 90 } }
  ];
  const averages = buildGeneratedChartData({ chartType: "bar", groupByField: "Department", valueField: "Score", aggregation: "average" }, rows);
  assert.equal(averages.find((item) => item.name === "Sales").value, 90);
  const counts = buildGeneratedChartData({ chartType: "bar", groupByField: "Department", aggregation: "count" }, rows);
  assert.equal(counts.find((item) => item.name === "Sales").value, 2);
});

test("creates scatter points from two selected numeric fields and skips missing values", () => {
  const rows = [
    { id: "1", raw: { Temperature: "70", Weekly_Sales: "1000" } },
    { id: "2", raw: { Temperature: "", Weekly_Sales: "800" } }
  ];
  assert.deepEqual(buildGeneratedChartData({ chartType: "scatter", scatterXField: "Temperature", scatterYField: "Weekly_Sales" }, rows), [
    { name: "1", x: 70, y: 1000 }
  ]);
});

test("counts distinct transaction IDs per group instead of counting rows", () => {
  const rows = [
    { raw: { Store: "A", order_id: "1" } },
    { raw: { Store: "A", order_id: "1" } },
    { raw: { Store: "A", order_id: "2" } },
    { raw: { Store: "B", order_id: "3" } }
  ];
  const result = buildGeneratedChartData({ chartType: "bar", groupByField: "Store", aggregation: "count_distinct", countDistinctField: "order_id" }, rows);
  assert.deepEqual(result.map(({name,value})=>({name,value})), [{name:"A",value:2},{name:"B",value:1}]);
});

test("calculates average order value after summing line items per transaction", () => {
  const rows = [
    { raw: { Store: "A", order_id: "1", amount: "10" } },
    { raw: { Store: "A", order_id: "1", amount: "15" } },
    { raw: { Store: "A", order_id: "2", amount: "20" } },
    { raw: { Store: "B", order_id: "3", amount: "30" } }
  ];
  const result = buildGeneratedChartData({ chartType: "bar", groupByField: "Store", valueField: "amount", aggregation: "average_per_transaction", transactionField: "order_id" }, rows);
  assert.equal(result.find(x=>x.name==="A").value, 22.5);
  assert.equal(result.find(x=>x.name==="B").value, 30);
});


test("calculates per-group transaction averages when an order spans stores", () => {
  const rows = [
    { raw: { Store: "A", order_id: "shared", amount: 10 } },
    { raw: { Store: "B", order_id: "shared", amount: 15 } },
    { raw: { Store: "A", order_id: "single", amount: 5 } }
  ];
  const result = buildGeneratedChartData({ chartType: "bar", groupByField: "Store", valueField: "amount", aggregation: "average_per_transaction", transactionField: "order_id" }, rows);
  assert.deepEqual(result.map(({ name, value }) => ({ name, value })), [
    { name: "B", value: 15 },
    { name: "A", value: 7.5 }
  ]);
});
test("excludes blank transaction IDs and invalid amounts", () => {
  const rows = [
    { raw: { order_id: "A", amount: "10" } },
    { raw: { order_id: "", amount: "1000" } },
    { raw: { order_id: "B", amount: "" } }
  ];
  const result = buildGeneratedChartData({ chartType: "bar", valueField: "amount", aggregation: "average_per_transaction", transactionField: "order_id" }, rows);
  assert.deepEqual(result.map(({ name, value }) => ({ name, value })), [{ name: "All records", value: 10 }]);
});


test("drilldown returns only the selected group's source records and exact metrics", () => {
  const rows = [
    { id: "1", raw: { Store: "A", amount: "10", order_id: "o1", customer_id: "c1" } },
    { id: "2", raw: { Store: "A", amount: "20", order_id: "o1", customer_id: "c2" } },
    { id: "3", raw: { Store: "B", amount: "90", order_id: "o2", customer_id: "c3" } }
  ];
  const result = buildGroupDrilldown(rows, { groupField: "Store", groupValue: "A", measureField: "amount", orderField: "order_id", customerField: "customer_id" });
  assert.equal(result.recordCount, 2);
  assert.equal(result.validMeasureCount, 2);
  assert.equal(result.total, 30);
  assert.equal(result.average, 15);
  assert.equal(result.uniqueOrders, 1);
  assert.equal(result.uniqueCustomers, 2);
  assert.deepEqual(result.rows.map(row => row.id), ["1", "2"]);
});
