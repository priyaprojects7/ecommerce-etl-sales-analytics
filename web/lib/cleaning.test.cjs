const test = require("node:test");
const assert = require("node:assert/strict");
const { cleanRows, previewCleaning } = require("./cleaning.js");

test("trims whitespace without changing non-string values", () => {
  assert.deepEqual(cleanRows([{ name: "  Ana ", score: 4 }], "trim_text"), [{ name: "Ana", score: 4 }]);
});

test("removes exact duplicate rows and keeps the first copy", () => {
  const rows = [{ id: 1, value: "A" }, { id: 1, value: "A" }, { id: 2, value: "B" }];
  const preview = previewCleaning(rows, "remove_exact_duplicates");
  assert.equal(preview.before, 3);
  assert.equal(preview.after, 2);
  assert.equal(preview.removedRows, 1);
  assert.deepEqual(preview.rows, [rows[0], rows[2]]);
});

test("removes rows with missing selected field but preserves zero", () => {
  const rows = [{ amount: 0 }, { amount: "" }, { amount: null }, { amount: 12 }];
  assert.deepEqual(cleanRows(rows, "remove_missing_field", "amount"), [{ amount: 0 }, { amount: 12 }]);
});

test("standardizes blank strings to null", () => {
  assert.deepEqual(cleanRows([{ name: " ", city: " Boston " }], "standardize_blanks"), [{ name: null, city: " Boston " }]);
});
