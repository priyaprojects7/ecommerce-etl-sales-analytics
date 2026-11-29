const parseNumericValue = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const source = String(value).trim();
  const accounting = source.startsWith("(") && source.endsWith(")") ? "-" + source.slice(1, -1) : source;
  const normalized = accounting.replace(/[$,%\s]/g, "").replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const result = Number(normalized);
  return Number.isFinite(result) ? result : null;
};

const parseDateValue = (value) => {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const result = new Date(value);
  return Number.isNaN(result.getTime()) ? null : result;
};

function buildGeneratedChartData(chart, rows) {
  let chartRows = chart.productName ? rows.filter((row) => row.product === chart.productName) : rows;
  if (chart.dateWindowMonths && chartRows.length) {
    const dated = chartRows.map((row) => parseDateValue(row.date)).filter(Boolean);
    if (dated.length) {
      const latest = chart.dateAnchor ? new Date(Number(chart.dateAnchor)) : new Date(Math.max(...dated.map((date) => date.getTime())));
      const cutoff = new Date(latest);
      cutoff.setMonth(cutoff.getMonth() - Number(chart.dateWindowMonths));
      chartRows = chartRows.filter((row) => {
        const date = parseDateValue(row.date);
        return date && date >= cutoff;
      });
    }
  }
  if (chart.chartType === "scatter") {
    return chartRows.map((row, index) => ({
      name: String(row.id || "Record " + (index + 1)),
      x: parseNumericValue(row.raw?.[chart.scatterXField]),
      y: parseNumericValue(row.raw?.[chart.scatterYField])
    })).filter((point) => point.x !== null && point.y !== null).slice(0, 500);
  }

  const groupField = chart.groupByField || (chart.groupBy === "month" ? "date" : chart.groupBy);
  const valueField = chart.valueField || null;
  const aggregation = chart.aggregation || (chart.metric === "orders" ? "count" : "sum");
  const grouped = new Map();

  chartRows.forEach((row) => {
    let groupLabel = "All records";
    let sortKey = 0;
    if (groupField === "date" || groupField === chart.dateField || chart.groupBy === "month") {
      const date = parseDateValue(row.date) || parseDateValue(row.raw?.[groupField]);
      if (!date) return;
      sortKey = new Date(date.getFullYear(), date.getMonth(), 1).getTime();
      groupLabel = date.toLocaleString("en-US", { month: "short", year: "numeric" });
    } else if (groupField) {
      const rawValue = row.raw?.[groupField];
      groupLabel = rawValue === null || rawValue === undefined || String(rawValue).trim() === "" ? "Missing" : String(rawValue);
    }
    const value = aggregation === "count" ? 1 : parseNumericValue(row.raw?.[valueField] ?? (valueField === "sales" ? row.sales : null));
    if (aggregation !== "count" && value === null) return;
    const entry = grouped.get(groupLabel) || { name: groupLabel, value: 0, count: 0, sortKey };
    if (aggregation === "sum" || aggregation === "average") entry.value += value;
    if (aggregation === "min") entry.value = entry.count === 0 ? value : Math.min(entry.value, value);
    if (aggregation === "max") entry.value = entry.count === 0 ? value : Math.max(entry.value, value);
    entry.count += 1;
    grouped.set(groupLabel, entry);
  });

  const result = [...grouped.values()].map((entry) => ({
    name: entry.name,
    value: aggregation === "count" ? entry.count : aggregation === "average" && entry.count ? entry.value / entry.count : entry.value,
    sortKey: entry.sortKey,
    records: entry.count
  }));
  const isTimeSeries = groupField === "date" || groupField === chart.dateField || chart.groupBy === "month";
  return (isTimeSeries ? result.sort((a, b) => a.sortKey - b.sortKey) : result.sort((a, b) => b.value - a.value))
    .slice(0, isTimeSeries ? 48 : 20);
}

module.exports = { parseNumericValue, buildGeneratedChartData };
