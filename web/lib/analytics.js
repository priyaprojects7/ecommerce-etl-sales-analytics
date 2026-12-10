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
  const transactions = new Map();
  const distinctByGroup = new Map();

  chartRows.forEach((row) => {
    let groupLabel = "All records";
    let sortKey = 0;
    if ((groupField && (groupField === "date" || groupField === chart.dateField)) || chart.groupBy === "month") {
      const date = parseDateValue(row.date) || parseDateValue(row.raw?.[groupField]);
      if (!date) return;
      sortKey = new Date(date.getFullYear(), date.getMonth(), 1).getTime();
      groupLabel = date.toLocaleString("en-US", { month: "short", year: "numeric" });
    } else if (groupField) {
      const rawValue = row.raw?.[groupField];
      groupLabel = rawValue === null || rawValue === undefined || String(rawValue).trim() === "" ? "Missing" : String(rawValue);
    }

    if (aggregation === "count_distinct") {
      const field = chart.countDistinctField;
      const value = field ? row.raw?.[field] : null;
      if (value === null || value === undefined || String(value).trim() === "") return;
      if (!distinctByGroup.has(groupLabel)) distinctByGroup.set(groupLabel, new Set());
      distinctByGroup.get(groupLabel).add(String(value));
      if (!grouped.has(groupLabel)) grouped.set(groupLabel, { name: groupLabel, value: 0, count: 0, sortKey });
      grouped.get(groupLabel).count += 1;
      return;
    }

    if (aggregation === "average_per_transaction") {
      const transactionField = chart.transactionField;
      const transactionId = transactionField ? row.raw?.[transactionField] : null;
      const value = parseNumericValue(row.raw?.[valueField] ?? null);
      if (transactionId === null || transactionId === undefined || String(transactionId).trim() === "" || value === null) return;
      const id = String(transactionId);
      // Aggregate line items within each group and transaction. This yields
      // the transaction contribution for that group without dropping orders
      // that contain items in more than one store/category/month.
      const key = id + "\u0000" + groupLabel;
      if (!transactions.has(key)) transactions.set(key, { value: 0, groupLabel, sortKey });
      transactions.get(key).value += value;
      return;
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

  if (aggregation === "count_distinct") {
    for (const [label, ids] of distinctByGroup.entries()) grouped.get(label).value = ids.size;
  }

  if (aggregation === "average_per_transaction") {
    for (const transaction of transactions.values()) {
      const label = transaction.groupLabel;
      const entry = grouped.get(label) || { name: label, value: 0, count: 0, sortKey: transaction.sortKey };
      entry.value += transaction.value;
      entry.count += 1;
      grouped.set(label, entry);
    }
  }

  const result = [...grouped.values()].map((entry) => ({
    name: entry.name,
    value: aggregation === "count" ? entry.count
      : aggregation === "average" || aggregation === "average_per_transaction"
        ? (entry.count ? entry.value / entry.count : 0)
        : entry.value,
    sortKey: entry.sortKey,
    records: entry.count
  }));
  const isTimeSeries = groupField === "date" || groupField === chart.dateField || chart.groupBy === "month";
  return (isTimeSeries ? result.sort((a, b) => a.sortKey - b.sortKey) : result.sort((a, b) => b.value - a.value))
    .slice(0, isTimeSeries ? 48 : 20);
}


function buildGroupDrilldown(rows, options = {}) {
  const source = Array.isArray(rows) ? rows : [];
  const { groupField, groupValue, measureField, orderField, customerField } = options;
  const matches = source.filter((row) => {
    const raw = row?.raw || {};
    const value = raw[groupField];
    const label = value === null || value === undefined || String(value).trim() === "" ? "Missing" : String(value);
    return label === String(groupValue);
  });
  const values = matches.map((row) => parseNumericValue(row?.raw?.[measureField])).filter((value) => value !== null);
  const sum = values.reduce((total, value) => total + value, 0);
  const distinct = (field) => field ? new Set(matches.map((row) => row?.raw?.[field]).filter((value) => value !== null && value !== undefined && String(value).trim() !== "").map(String)).size : null;
  return {
    groupField, groupValue: String(groupValue), recordCount: matches.length,
    validMeasureCount: values.length, total: sum, average: values.length ? sum / values.length : 0,
    uniqueOrders: distinct(orderField), uniqueCustomers: distinct(customerField),
    rows: matches
  };
}

module.exports = { parseNumericValue, parseDateValue, buildGeneratedChartData, buildGroupDrilldown };
