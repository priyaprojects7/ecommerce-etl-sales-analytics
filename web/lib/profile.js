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
const parseDateValue = (value) => {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  if (value === null || value === undefined || String(value).trim() === "") return null;
  if (typeof value === "number" || /^\d+(?:\.\d+)?$/.test(String(value).trim())) {
    const serial = Number(value);
    if (serial >= 20000 && serial <= 80000) {
      const date = new Date(Date.UTC(1899, 11, 30) + serial * 86400000);
      return Number.isNaN(date.getTime()) ? null : date;
    }
  }
  const text = String(value).trim();
  const iso = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ].*)?$/);
  if (iso) {
    const date = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    return date.getFullYear() === Number(iso[1]) && date.getMonth() === Number(iso[2]) - 1 && date.getDate() === Number(iso[3]) ? date : null;
  }
  // Walmart and several operational exports use day-month-year (DD-MM-YYYY).
  const dmy = text.match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]), month = Number(dmy[2]), year = Number(dmy[3]);
    const date = new Date(year, month - 1, day);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  }
  // Numeric identifiers such as Store=1 must never be interpreted as dates.
  if (/^\d+(\.\d+)?$/.test(text)) return null;
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};
const isDateLike = (value) => parseDateValue(value) !== null;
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
  const orderIdColumn = headers.find((key) => /(^|_)(order|invoice|transaction|receipt)[_-]?id($|_)/i.test(key))
    || headers.find((key) => /^id$/i.test(key)) || null;
  const dimensionPattern = /(^|_)(store|department|team|region|branch|site|location|group|class|category|segment|flag|type)(_|$)/i;
  const numericColumns = headers.filter((key) => {
    if (key === dateColumn || dimensionPattern.test(key)) return false;
    const values = sample.map((row) => row[key]).filter(nonEmpty);
    if (!values.length) return false;
    const count = values.filter((value) => parseNumeric(value) !== null).length;
    return count >= Math.max(2, Math.ceil(values.length * 0.5));
  });
  const categoricalColumns = headers.filter((key) => key !== dateColumn && !numericColumns.includes(key));
  const sensitivePattern = /employee.?name|student.?name|patient.?name|customer.?name|(^|_)(id|identifier|email|phone|address|ssn|social.?security|date.?of.?birth|full.?name)(_|$)/i;
  const dimensionColumns = [...new Set(categoricalColumns.filter((key) => !sensitivePattern.test(key))
    .concat(headers.filter((key) => dimensionPattern.test(key) && !sensitivePattern.test(key))))];
  const excluded = /(^|_)(id|code|zip|postal|year|month|day|flag|index|number)(_|$)/i;
  const measureWords = /sales|revenue|amount|total|profit|income|salary|wage|score|rating|performance|productivity|grade|marks|price|cost|quantity|units|hours|attendance|visits|views|clicks|traffic|spend|expense|balance|temperature|fuel|cpi|unemployment|value|count|duration|distance|weight|height|age|weekly_sales/i;
  const candidates = numericColumns.filter((key) => !excluded.test(key));
  // Prefer an actual business outcome measure over contextual numeric fields.
  // In Walmart weekly-sales exports, CPI, Fuel_Price, Temperature and
  // Unemployment are explanatory variables; Weekly_Sales is the measure to sum.
  const primaryMeasureScore = (key) => {
    const normalized = key.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
    if (/^(weekly_)?(gross_|net_|total_)?sales$/.test(normalized) || /(^|_)weekly_sales($|_)/.test(normalized)) return 1200;
    if (/(^|_)(revenue|gross_amount|net_amount|total_amount|amount|profit|income|salary|wage|score|rating|performance|productivity|grade|marks|attendance|visits|views|clicks|traffic|spend|expense|balance|quantity|units_sold|item_quantity)($|_)/.test(normalized)) return 1000;
    if (/(^|_)(price|cost|value|count|duration|distance|weight|height|age)($|_)/.test(normalized)) return 500;
    if (/(^|_)(cpi|fuel_price|temperature|unemployment|holiday_flag|index)($|_)/.test(normalized)) return 100;
    return measureWords.test(key) ? 300 : 0;
  };
  const primaryMeasure = candidates
    .slice()
    .sort((a, b) => primaryMeasureScore(b) - primaryMeasureScore(a) ||
      numericColumns.indexOf(a) - numericColumns.indexOf(b))[0] || null;
  const duplicateRows = rows.length - new Set(rows.map((row) => JSON.stringify(row))).size;
  const missingCells = rows.reduce((sum, row) => sum + headers.filter((key) => !nonEmpty(row[key])).length, 0);
  const totalCells = rows.length * headers.length;
  const fieldQuality = Object.fromEntries(headers.map((key) => {
    const values = rows.map((row) => row?.[key]);
    const present = values.filter(nonEmpty);
    const numericFailures = numericColumns.includes(key) ? present.filter((value) => parseNumeric(value) === null).length : 0;
    const dateFailures = key === dateColumn ? present.filter((value) => !isDateLike(value)).length : 0;
    return [key, {
      missingCount: values.length - present.length,
      missingPercent: values.length ? Number(((values.length - present.length) / values.length * 100).toFixed(1)) : 0,
      uniqueCount: new Set(present.map((value) => String(value))).size,
      numericParseFailures: numericFailures,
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
    dimensionColumns, dateColumn, orderIdColumn, statusColumn, rowCount: rows.length, fieldCount: headers.length, headers,
    quality: { duplicateRows, missingCells, missingPercent: totalCells ? Number((missingCells / totalCells * 100).toFixed(1)) : 0, fields: fieldQuality, likelyKeyColumns, sensitiveColumns, warnings: qualityWarnings } };
}
module.exports = { profileDataset, parseNumeric, parseDateValue };