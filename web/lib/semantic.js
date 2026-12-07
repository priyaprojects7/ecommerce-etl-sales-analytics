const DEFAULT_TIME_ZONE = "America/New_York";

function slug(value) {
  return String(value || "metric").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function buildSemanticModel(profile = {}, overrides = {}) {
  const sourceColumn = profile.metric && profile.metric !== "Record count" ? profile.metric : null;
  const metric = sourceColumn ? {
    id: slug(sourceColumn),
    label: sourceColumn.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()),
    sourceColumn,
    aggregation: "sum",
    unit: "source-defined",
    approved: false,
    definition: "Automatically detected numeric field. Confirm its business meaning before treating it as an approved KPI.",
    synonyms: [sourceColumn, sourceColumn.replace(/[_-]+/g, " ")],
    exclusions: []
  } : null;
  return {
    version: 1,
    status: "draft",
    timeZone: overrides.timeZone || DEFAULT_TIME_ZONE,
    calendar: {
      weekStartsOn: 1,
      weekEndsOn: 0,
      weekDefinition: "Monday 00:00 through Sunday 23:59:59.999",
      timeZone: overrides.timeZone || DEFAULT_TIME_ZONE
    },
    dateColumn: profile.dateColumn || null,
    metrics: metric ? [metric] : [],
    dimensions: (profile.dimensionColumns || []).map((column) => ({ column, label: column, sensitive: false })),
    relationships: [],
    notes: ["Detected fields are suggestions, not approved business definitions.", "Metrics such as product views, active users, conversion, profit, and revenue require an explicit business definition."]
  };
}

function validateSemanticModel(model, profile = {}) {
  const errors = [];
  if (!model || typeof model !== "object") return { valid: false, errors: ["Semantic model is missing."] };
  const allowed = new Set(profile.headers || []);
  for (const metric of model.metrics || []) {
    if (!metric.id || !metric.label || !metric.sourceColumn) errors.push("Every metric needs an id, label, and source column.");
    if (allowed.size && !allowed.has(metric.sourceColumn)) errors.push("Metric " + (metric.label || metric.id) + " refers to an unknown source column.");
    if (!["sum", "average", "count", "min", "max"].includes(metric.aggregation)) errors.push("Metric " + (metric.label || metric.id) + " has an unsupported aggregation.");
    if (!Array.isArray(metric.synonyms) || !Array.isArray(metric.exclusions)) errors.push("Metric " + (metric.label || metric.id) + " must define synonyms and exclusions as arrays.");
  }
  if (!model.calendar || model.calendar.weekStartsOn !== 1 || model.calendar.weekEndsOn !== 0) errors.push("Weekly reporting must explicitly define Monday through Sunday.");
  if (!model.timeZone || !model.calendar?.timeZone) errors.push("A reporting timezone is required.");
  return { valid: errors.length === 0, errors };
}

function getZonedDateParts(value, timeZone = DEFAULT_TIME_ZONE) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(date);
  const result = {};
  for (const part of parts) if (part.type !== "literal") result[part.type] = Number(part.value);
  return { year: result.year, month: result.month, day: result.day };
}

function getBusinessWeek(value, timeZone = DEFAULT_TIME_ZONE) {
  const parts = getZonedDateParts(value, timeZone);
  if (!parts) return null;
  const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
  const day = date.getUTCDay();
  const mondayOffset = (day + 6) % 7;
  const monday = new Date(date);
  monday.setUTCDate(date.getUTCDate() - mondayOffset);
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);
  const format = (d) => d.toISOString().slice(0, 10);
  return { startDate: format(monday), endDate: format(sunday), timeZone, label: format(monday) + " to " + format(sunday) };
}

function findMetric(model, question) {
  const q = String(question || "").toLowerCase();
  const matches = (model?.metrics || []).filter((metric) =>
    [metric.label, metric.id, metric.sourceColumn, ...(metric.synonyms || [])]
      .some((term) => term && q.includes(String(term).toLowerCase()))
  );
  return matches.length === 1 ? matches[0] : null;
}

module.exports = { DEFAULT_TIME_ZONE, buildSemanticModel, validateSemanticModel, getBusinessWeek, findMetric };
