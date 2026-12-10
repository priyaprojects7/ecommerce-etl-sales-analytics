const parseNumeric = (value) => {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value === null || value === undefined || String(value).trim() === "") return null;
  const source = String(value).trim();
  const accounting = source.startsWith("(") && source.endsWith(")") ? "-" + source.slice(1, -1) : source;
  const cleaned = accounting.replace(/[$,%\s]/g, "").replace(/,/g, "");
  if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return null;
  const number = Number(cleaned);
  return Number.isFinite(number) ? number : null;
};
const isDateLike = (value) => {
  if (value instanceof Date) return !Number.isNaN(value.getTime());
  if (typeof value === "number") return value > 20000 && value < 80000;
  if (value === null || value === undefined || String(value).trim() === "") return false;
  const text = String(value).trim();
  return /[-/T:]/.test(text) && !Number.isNaN(Date.parse(text));
};
function profileDataset(rows, fileName = "") {
  const headers = [...new Set(rows.flatMap((row) => Object.keys(row || {})))];
  const sample = rows.slice(0, Math.min(rows.length, 500));
  const nonEmpty = (value) => value !== null && value !== undefined && String(value).trim() !== "";
  const dateCandidates = headers.map((key) => {
    const values = sample.map((row) => row[key]).filter(nonEmpty);
    const named = /date|time|timestamp|week|month|period/i.test(key);
    const ratio = values.length ? values.filter(isDateLike).length / values.length : 0;
    return { key, named, ratio, count: values.length };
  }).filter((item) => item.count && ((item.named && item.ratio >= 0.5) || item.ratio >= 0.8))
    .sort((a, b) => Number(b.named) - Number(a.named) || b.ratio - a.ratio);
  const dateColumn = dateCandidates[0]?.key || null;
  const numericColumns = headers.filter((key) => {
    if (key === dateColumn) return false;
    const values = sample.map((row) => row[key]).filter(nonEmpty);
    if (!values.length) return false;
    const count = values.filter((value) => parseNumeric(value) !== null).length;
    return count >= Math.max(2, Math.ceil(values.length * 0.5));
  });
  const categoricalColumns = headers.filter((key) => key !== dateColumn && !numericColumns.includes(key));
  const dimensionPattern = /(^|_)(store|department|team|region|branch|site|location|group|class|category|segment|flag|type)(_|$)/i;
  const sensitivePattern = /employee.?name|student.?name|patient.?name|customer.?name|(^|_)(id|identifier|email|phone|address|ssn|social.?security|date.?of.?birth|full.?name)(_|$)/i;
  const dimensionColumns = [...new Set(categoricalColumns.filter((key) => !sensitivePattern.test(key))
    .concat(headers.filter((key) => dimensionPattern.test(key) && !sensitivePattern.test(key))))];
  const excluded = /(^|_)(id|code|zip|postal|year|month|day|flag|index|number)(_|$)/i;
  const measureWords = /sales|revenue|amount|total|profit|income|salary|wage|score|rating|performance|productivity|grade|marks|price|cost|quantity|units|hours|attendance|visits|views|clicks|traffic|spend|expense|balance|temperature|fuel|cpi|unemployment|value|count|duration|distance|weight|height|age|weekly_sales/i;
  const candidates = numericColumns.filter((key) => !excluded.test(key));
  // Prefer fields that represent the business outcome over operational inputs.
  // In order datasets, quantity and unit price must not outrank actual revenue.
  const metricPriority = (key) => {
    const normalized = key.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    if (/(^|_)net_?revenue($|_)/.test(normalized) || normalized.includes("net_revenue")) return 120;
    if (/(^|_)(revenue|sales)_?(amount|total)?($|_)/.test(normalized) || /^(revenue|sales)$/.test(normalized)) return 110;
    if (normalized.includes("gross_revenue")) return 105;
    if (/(^|_)(gross_)?sales($|_)/.test(normalized)) return 100;
    if (/(^|_)(amount|total_amount|order_value|transaction_value)($|_)/.test(normalized)) return 90;
    if (/(^|_)(profit|income|earnings)($|_)/.test(normalized)) return 85;
    if (/(^|_)(cost|expense|spend)($|_)/.test(normalized)) return 75;
    if (/(^|_)(price|value|balance|salary|wage|score|rating|performance|attendance)($|_)/.test(normalized)) return 65;
    if (/(^|_)(discount|tax|fee)($|_)/.test(normalized)) return 50;
    if (/(^|_)(quantity|qty|units|unit_count|count|hours|visits|views|clicks)($|_)/.test(normalized)) return 35;
    return measureWords.test(key) ? 20 : 0;
  };
  const primaryMeasure = candidates.slice().sort((a, b) => metricPriority(b) - metricPriority(a))[0] || candidates[0] || null;
  const duplicateRows = rows.length - new Set(rows.map((row) => JSON.stringify(row))).size;
  const missingCells = rows.reduce((sum, row) => sum + headers.filter((key) => !nonEmpty(row[key])).length, 0);
  const totalCells = rows.length * headers.length;
  const fieldQuality = Object.fromEntries(headers.map((key) => {
    const values = rows.map((row) => row?.[key]);
    const present = values.filter(nonEmpty);
    const parsedNumbers = numericColumns.includes(key) ? present.map(parseNumeric).filter((value) => value !== null) : [];
    const numericFailures = numericColumns.includes(key) ? present.length - parsedNumbers.length : 0;
    const dateFailures = /date|time|timestamp|week|month|period/i.test(key) ? present.filter((value) => !isDateLike(value)).length : 0;
    return [key, {
      missingCount: values.length - present.length,
      missingPercent: values.length ? Number(((values.length - present.length) / values.length * 100).toFixed(1)) : 0,
      uniqueCount: new Set(present.map((value) => String(value))).size,
      numericParseFailures: numericFailures,
      negativeValueCount: parsedNumbers.filter((value) => value < 0).length,
      zeroValueCount: parsedNumbers.filter((value) => value === 0).length,
      duplicateValueCount: present.length - new Set(present.map((value) => String(value))).size,
      dateParseFailures: dateFailures
    }];
  }));
  const likelyKeyColumns = headers.filter((key) => rows.length > 0 && fieldQuality[key].uniqueCount === rows.length && fieldQuality[key].missingCount === 0);
  const sensitiveColumns = headers.filter((key) => /email|phone|mobile|address|ssn|social.?security|date.?of.?birth|full.?name|first.?name|last.?name|patient.?name|employee.?name|customer.?name/i.test(key));
  const qualityWarnings = [];
  if (duplicateRows) qualityWarnings.push(duplicateRows + " exact duplicate rows");
  if (missingCells) qualityWarnings.push(missingCells + " missing cells");
  if (sensitiveColumns.length) qualityWarnings.push(sensitiveColumns.length + " fields may contain personal information");
  if (Object.values(fieldQuality).some((field) => field.numericParseFailures > 0 || field.dateParseFailures > 0)) qualityWarnings.push("some values could not be parsed as numbers or dates");
  const statusColumn = headers.find((key) => /status|outcome|result|state|active|approved/i.test(key)) || null;
  const searchable = (fileName + " " + headers.join(" ")).toLowerCase();
  const kind = /employee|staff|attendance|salary|department|performance/.test(searchable) ? "Workforce / HR"
    : /student|grade|school|course|exam|education/.test(searchable) ? "Education"
    : /patient|diagnosis|hospital|health|medical/.test(searchable) ? "Healthcare"
    : /stock|portfolio|investment|transaction|expense|budget/.test(searchable) ? "Finance"
    : /sales|revenue|order|retail|store|product/.test(searchable) ? "Retail / sales" : "General dataset";
  return { kind, metric: primaryMeasure || "Record count", numericColumns, categoricalColumns,
    dimensionColumns, dateColumn, statusColumn, rowCount: rows.length, fieldCount: headers.length, headers,
    quality: { duplicateRows, missingCells, missingPercent: totalCells ? Number((missingCells / totalCells * 100).toFixed(1)) : 0, fields: fieldQuality, likelyKeyColumns, sensitiveColumns, warnings: qualityWarnings } };
}
module.exports = { profileDataset, parseNumeric };