function bucketKey(date, granularity) {
  const d = new Date(date);
  if (granularity === "day") return d.toISOString().slice(0, 10);
  return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0");
}
function bucketStart(key, granularity) {
  return granularity === "day" ? new Date(key + "T00:00:00.000Z") : new Date(key + "-01T00:00:00.000Z");
}
function addBucket(date, granularity, amount = 1) {
  const next = new Date(date);
  if (granularity === "day") next.setUTCDate(next.getUTCDate() + amount);
  else next.setUTCMonth(next.getUTCMonth() + amount);
  return next;
}
function linearFit(values) {
  const n = values.length;
  const meanX = (n - 1) / 2;
  const meanY = values.reduce((a, b) => a + b, 0) / n;
  let numerator = 0, denominator = 0;
  values.forEach((y, x) => { numerator += (x - meanX) * (y - meanY); denominator += (x - meanX) ** 2; });
  const slope = denominator ? numerator / denominator : 0;
  const intercept = meanY - slope * meanX;
  return { slope, intercept, predict: (x) => intercept + slope * x };
}
function summarize(values) {
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, values.length - 1);
  return { mean, stdDev: Math.sqrt(variance) };
}
function buildForecast(rows, options = {}) {
  const granularity = options.granularity === "day" ? "day" : "month";
  const horizon = Math.max(1, Math.min(12, Number(options.horizon) || 3));
  const dateAccessor = options.dateAccessor || (row => row.date);
  const valueAccessor = options.valueAccessor || (row => row.value);
  const buckets = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    const date = new Date(dateAccessor(row));
    const rawValue = valueAccessor(row);\n    const textValue = String(rawValue ?? "").trim();\n    const normalized = textValue.startsWith("(") && textValue.endsWith(")") ? "-" + textValue.slice(1, -1) : textValue;\n    const value = typeof rawValue === "number" ? rawValue : Number(normalized.replace(/[$,%\\s,]/g, ""));
    if (!Number.isFinite(date.getTime()) || !Number.isFinite(value)) continue;
    const key = bucketKey(date, granularity);
    buckets.set(key, (buckets.get(key) || 0) + value);
  }
  const sortedKeys = [...buckets.keys()].sort();
  if (sortedKeys.length < 8) return { ready: false, reason: "At least 8 complete time buckets are needed for a forecast and holdout test.", bucketCount: sortedKeys.length, granularity };
  const first = bucketStart(sortedKeys[0], granularity);
  const last = bucketStart(sortedKeys[sortedKeys.length - 1], granularity);
  const complete = [];
  for (let d = new Date(first); d <= last; d = addBucket(d, granularity)) {
    const key = bucketKey(d, granularity);
    complete.push({ key, date: new Date(d), actual: buckets.get(key) || 0 });
  }
  if (complete.length < 8) return { ready: false, reason: "At least 8 complete time buckets are needed for a forecast and holdout test.", bucketCount: complete.length, granularity };
  const holdoutCount = Math.max(2, Math.min(4, Math.floor(complete.length * 0.2)));
  const train = complete.slice(0, -holdoutCount);
  const holdout = complete.slice(-holdoutCount);
  if (train.length < 5) return { ready: false, reason: "There are not enough historical buckets to train and test this baseline.", bucketCount: complete.length, granularity };
  const model = linearFit(train.map(x => x.actual));
  const errors = holdout.map((item, i) => item.actual - model.predict(train.length + i));
  const mae = errors.reduce((a, b) => a + Math.abs(b), 0) / errors.length;
  const actualAbs = holdout.reduce((a, b) => a + Math.abs(b.actual), 0);
  const mape = actualAbs === 0 ? null : errors.reduce((a, e, i) => a + Math.abs(e) / Math.max(Math.abs(holdout[i].actual), 1e-9), 0) / errors.length * 100;
  const errorStats = summarize(errors);
  const residuals = train.map((item, i) => item.actual - model.predict(i));
  const residualSpread = summarize(residuals).stdDev;
  const uncertainty = Math.max(errorStats.stdDev, residualSpread, mae * 0.5);
  const forecast = Array.from({ length: horizon }, (_, i) => {
    const date = addBucket(last, granularity, i + 1);
    const point = Math.max(0, model.predict(complete.length + i));
    return { date: date.toISOString(), value: point, lower: Math.max(0, point - 1.96 * uncertainty), upper: point + 1.96 * uncertainty };
  });
  return {
    ready: true, method: "Linear trend baseline", granularity, horizon, bucketCount: complete.length,
    trainingBuckets: train.length, holdoutBuckets: holdout.length,
    mae, mape, uncertainty, forecast,
    backtest: holdout.map((item, i) => ({ date: item.date.toISOString(), actual: item.actual, predicted: Math.max(0, model.predict(train.length + i)) })),
    note: "A simple linear trend baseline. The shaded range is an approximate 95% error band based on historical residuals, not a guarantee. The holdout test uses the most recent buckets excluded from fitting."
  };
}
module.exports = { buildForecast };
