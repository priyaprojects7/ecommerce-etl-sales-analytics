/**
 * @typedef {{month:string, sales:number, sortKey:number}} TimePoint
 * @typedef {{month:string, sortKey:number, forecast:number, lower:number, upper:number}} ForecastPoint
 * @typedef {{month:string, value:number, expected:number, deviationPercent:number, score:number}} AnomalyPoint
 * @typedef {{forecast:ForecastPoint[], anomalies:AnomalyPoint[], trend:"increasing"|"decreasing"|"stable", trendPercent:number, average:number, historyCount:number}} PredictiveAnalysis
 */
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
function periodLabel(date) {
  return date.toLocaleString("en-US", { month: "short", year: "2-digit" });
}
/**
 * Transparent linear baseline forecast and robust outlier flags.
 * Requires at least six chronological periods. It does not claim causation.
 * @param {TimePoint[]} points
 * @param {number} [horizon]
 * @returns {PredictiveAnalysis|null}
 */
export function buildPredictiveAnalysis(points, horizon = 3) {
  const history = points
    .filter((point) => Number.isFinite(point.sales) && Number.isFinite(point.sortKey) && point.sortKey > 0)
    .sort((a, b) => a.sortKey - b.sortKey);
  if (history.length < 6 || !Number.isInteger(horizon) || horizon < 1 || horizon > 12) return null;
  const values = history.map((point) => point.sales);
  const count = values.length;
  // Use calendar-month positions rather than row indexes so missing months
  // do not compress time and distort the fitted slope.
  const monthPositions = history.map((point) => {
    const date = new Date(point.sortKey);
    return date.getFullYear() * 12 + date.getMonth();
  });
  const xValues = monthPositions.map((value) => value - monthPositions[0]);
  const xMean = xValues.reduce((sum, value) => sum + value, 0) / count;
  const yMean = values.reduce((sum, value) => sum + value, 0) / count;
  let numerator = 0;
  let denominator = 0;
  for (let i = 0; i < count; i += 1) {
    numerator += (xValues[i] - xMean) * (values[i] - yMean);
    denominator += (xValues[i] - xMean) ** 2;
  }
  const slope = denominator ? numerator / denominator : 0;
  const intercept = yMean - slope * xMean;
  const fitted = values.map((_, index) => intercept + slope * xValues[index]);
  const residuals = values.map((value, index) => value - fitted[index]);
  const residualScale = Math.sqrt(residuals.reduce((sum, value) => sum + value ** 2, 0) / Math.max(1, count - 2));
  const deviations = values.map((value, index) => value - fitted[index]);
  const residualMedian = median(deviations);
  const mad = median(deviations.map((value) => Math.abs(value - residualMedian)));
  const standardDeviation = Math.sqrt(deviations.reduce((sum, value) => sum + (value - residualMedian) ** 2, 0) / count);
  const scale = mad > 0 ? mad * 1.4826 : standardDeviation;
  const anomalies = history.flatMap((point, index) => {
    const score = scale > 0 ? Math.abs(deviations[index] - residualMedian) / scale : 0;
    if (score < 3.5) return [];
    return [{
      month: point.month,
      value: point.sales,
      expected: fitted[index],
      deviationPercent: fitted[index] === 0 ? 0 : ((point.sales - fitted[index]) / Math.abs(fitted[index])) * 100,
      score
    }];
  });
  const lastDate = new Date(history[count - 1].sortKey);
  const forecast = Array.from({ length: horizon }, (_, index) => {
    const step = index + 1;
    const date = new Date(lastDate.getFullYear(), lastDate.getMonth() + step, 1);
    const lastMonthPosition = xValues[count - 1];
    const futureX = lastMonthPosition + step;
    const estimate = Math.max(0, intercept + slope * futureX);
    // Approximate a prediction interval; uncertainty widens farther from the
    // center of the observed time range instead of staying artificially flat.
    const leverage = denominator > 0 ? (futureX - xMean) ** 2 / denominator : 0;
    const predictionError = residualScale * Math.sqrt(1 + 1 / count + leverage);
    const rangeWidth = 1.96 * predictionError;
    return {
      month: periodLabel(date),
      sortKey: date.getTime(),
      forecast: estimate,
      lower: Math.max(0, estimate - rangeWidth),
      upper: estimate + rangeWidth
    };
  });
  const observedSpanMonths = Math.max(1, xValues[count - 1] - xValues[0]);
  const trendPercent = yMean === 0 ? 0 : (slope * observedSpanMonths / Math.abs(yMean)) * 100;
  return {
    forecast,
    anomalies,
    trend: trendPercent > 2 ? "increasing" : trendPercent < -2 ? "decreasing" : "stable",
    trendPercent,
    average: yMean,
    historyCount: count
  };
}
