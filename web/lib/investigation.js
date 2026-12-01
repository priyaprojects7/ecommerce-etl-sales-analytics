const parseMetric = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const text = String(value).trim();
  const accounting = text.startsWith("(") && text.endsWith(")") ? "-" + text.slice(1, -1) : text;
  const normalized = accounting.replace(/[$,%\\s]/g, "").replace(/,/g, "");
  if (!/^-?\\d+(\\.\\d+)?$/.test(normalized)) return null;
  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
};

function buildChangeInvestigation(rows, options = {}) {
  const dateAccessor = options.dateAccessor || ((row) => row.date);
  const valueAccessor = options.valueAccessor || ((row) => row.sales);
  const groupAccessor = options.groupAccessor || ((row) => row.category);
  const periodDays = Math.max(1, Math.min(365, Number(options.periodDays) || 30));
  const valid = (Array.isArray(rows) ? rows : []).map((row) => {
    const rawDate = dateAccessor(row);
    const date = rawDate instanceof Date ? rawDate : new Date(rawDate);
    const value = valueAccessor(row);
    const metric = typeof value === "number" ? (Number.isFinite(value) ? value : null) : parseMetric(value);
    return { row, date, value: metric, group: String(groupAccessor(row) ?? "Unspecified").trim() || "Unspecified" };
  }).filter((item) => !Number.isNaN(item.date.getTime()) && item.date.getTime() > 0 && item.value !== null);

  if (valid.length < 2) return null;
  const latest = Math.max(...valid.map((item) => item.date.getTime()));
  const dayMs = 24 * 60 * 60 * 1000;
  const currentStart = latest - (periodDays - 1) * dayMs;
  const previousStart = currentStart - periodDays * dayMs;
  const previousEnd = currentStart - 1;
  const previous = valid.filter((item) => item.date.getTime() >= previousStart && item.date.getTime() <= previousEnd);
  const current = valid.filter((item) => item.date.getTime() >= currentStart && item.date.getTime() <= latest);
  if (!previous.length || !current.length) return null;

  const sum = (items) => items.reduce((total, item) => total + item.value, 0);
  const previousTotal = sum(previous);
  const currentTotal = sum(current);
  const change = currentTotal - previousTotal;
  const groups = new Map();
  for (const item of [...previous, ...current]) {
    const entry = groups.get(item.group) || { name: item.group, previous: 0, current: 0, previousRecords: 0, currentRecords: 0 };
    if (item.date.getTime() < currentStart) {
      entry.previous += item.value;
      entry.previousRecords += 1;
    } else {
      entry.current += item.value;
      entry.currentRecords += 1;
    }
    groups.set(item.group, entry);
  }
  const drivers = [...groups.values()].map((entry) => ({
    ...entry,
    contribution: entry.current - entry.previous,
    contributionShare: change === 0 ? null : (entry.current - entry.previous) / change * 100
  })).sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)).slice(0, 5);

  return {
    periodDays,
    metric: options.metricLabel || "Primary measure",
    groupBy: options.groupLabel || "Group",
    previous: { start: new Date(previousStart).toISOString(), end: new Date(previousEnd).toISOString(), records: previous.length, total: previousTotal },
    current: { start: new Date(currentStart).toISOString(), end: new Date(latest).toISOString(), records: current.length, total: currentTotal },
    change,
    changePercent: previousTotal === 0 ? null : change / Math.abs(previousTotal) * 100,
    drivers,
    method: "Each group's contribution is its current-period total minus its previous-period total. This is a descriptive decomposition, not proof of causation."
  };
}

module.exports = { buildChangeInvestigation, parseMetric };
