const isBlank = (value) => value === null || value === undefined || String(value).trim() === "";
function cleanRows(rows, operation, field) {
  const source = Array.isArray(rows) ? rows : [];
  if (operation === "trim_text") {
    return source.map((row) => Object.fromEntries(Object.entries(row || {}).map(([key, value]) => [
      key, typeof value === "string" ? value.trim() : value
    ])));
  }
  if (operation === "remove_exact_duplicates") {
    const seen = new Set();
    return source.filter((row) => {
      const source = row || {};
      const key = JSON.stringify(Object.fromEntries(Object.keys(source).sort().map((field) => [field, source[field]])));
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }
  if (operation === "remove_missing_field") {
    if (!field) throw new Error("Choose a column before removing rows with missing values.");
    return source.filter((row) => !isBlank(row?.[field]));
  }
  if (operation === "standardize_blanks") {
    return source.map((row) => Object.fromEntries(Object.entries(row || {}).map(([key, value]) => [
      key, typeof value === "string" && value.trim() === "" ? null : value
    ])));
  }
  throw new Error("Choose a supported cleaning operation.");
}
function previewCleaning(rows, operation, field) {
  const source = Array.isArray(rows) ? rows : [];
  const cleaned = cleanRows(source, operation, field);
  const changedRows = operation === "trim_text" || operation === "standardize_blanks"
    ? source.reduce((count, row, index) => count + (JSON.stringify(row) === JSON.stringify(cleaned[index]) ? 0 : 1), 0)
    : source.length - cleaned.length;
  return { rows: cleaned, before: source.length, after: cleaned.length, changedRows, removedRows: source.length - cleaned.length };
}
module.exports = { cleanRows, previewCleaning };
