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
  const primaryMeasure = candidates.find((key) => measureWords.test(key)) || candidates[0] || null;
  const duplicateRows = rows.length - new Set(rows.map((row) => JSON.stringify(row))).size;
  const missingCells = rows.reduce((sum, row) => sum + headers.filter((key) => !nonEmpty(row[key])).length, 0);
  const totalCells = rows.length * headers.length;
  const statusColumn = headers.find((key) => /status|outcome|result|state|active|approved/i.test(key)) || null;
  const searchable = (fileName + " " + headers.join(" ")).toLowerCase();
  const kind = /employee|staff|attendance|salary|department|performance/.test(searchable) ? "Workforce / HR"
    : /student|grade|school|course|exam|education/.test(searchable) ? "Education"
    : /patient|diagnosis|hospital|health|medical/.test(searchable) ? "Healthcare"
    : /stock|portfolio|investment|transaction|expense|budget/.test(searchable) ? "Finance"
    : /sales|revenue|order|retail|store|product/.test(searchable) ? "Retail / sales" : "General dataset";
  return { kind, metric: primaryMeasure || "Record count", numericColumns, categoricalColumns,
    dimensionColumns, dateColumn, statusColumn, rowCount: rows.length, fieldCount: headers.length, headers,
    quality: { duplicateRows, missingCells, missingPercent: totalCells ? Number((missingCells / totalCells * 100).toFixed(1)) : 0 } };
}
module.exports = { profileDataset, parseNumeric };