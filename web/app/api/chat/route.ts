import { NextRequest, NextResponse } from "next/server";
import { auth } from "../../../lib/auth";
import { answerFromAnalysis } from "../../../lib/ivy-deterministic";

const allowedGroups = new Set(["category", "product", "customer", "city", "month"]);
const allowedMetrics = new Set(["sales", "orders", "units", "average_order_value"]);
const allowedChartTypes = new Set(["bar", "line", "area", "scatter", "pie"]);

export async function POST(request: NextRequest) {
  try {
    if (!process.env.DATABASE_URL || !process.env.BETTER_AUTH_SECRET) return NextResponse.json({ error: "Authentication is not configured yet." }, { status: 503 });
    const session = await auth.api.getSession({ headers: request.headers });
    if (!session?.user) return NextResponse.json({ error: "Please sign in to use Ask PULSE." }, { status: 401 });
    const body = await request.json();
    const question = String(body.question || "").trim();
    const rows = Array.isArray(body.rows) ? body.rows.slice(0, 100) : [];
    const analysis = body.analysis && typeof body.analysis === "object" ? body.analysis : null;

    if (!question) return NextResponse.json({ error: "Enter a question first." }, { status: 400 });
    if (!analysis || !Number.isFinite(Number(analysis.records)) || Number(analysis.records) < 1) {
      return NextResponse.json({ error: "There are no records in the current filters. Choose All time or adjust the filters." }, { status: 400 });
    }

    const semanticModel = body.semanticModel && typeof body.semanticModel === "object" ? body.semanticModel : null;

    const summary = {
      dataset: String(body.dataset || "Uploaded dataset"),
      semantic_model: semanticModel,
      saved_analyses: Array.isArray(body.savedAnalyses) ? body.savedAnalyses.slice(-10) : [],
      dataset_profile: analysis.dataset_profile || body.profile || {},
      scope: "Numeric summaries and dimension summaries are calculated across every record in the current dashboard filters. The rows array is only a small illustrative sample and must not be used to calculate totals, rankings, means or unique counts.",
      records: Number(analysis.records),
      numeric_summary: analysis.numeric_summary || {},
      column_quality: analysis.column_quality || {},
      duplicate_rows: Number(analysis.duplicate_rows || 0),
      duplicate_ids: analysis.duplicate_ids || {},
      transaction_totals: analysis.transaction_totals || {},
      customer_totals: analysis.customer_totals || {},
      dimension_summary: analysis.dimension_summary || {},
      dimension_metric_summaries: analysis.dimension_metric_summaries || {},
      correlations: analysis.correlations || {},
      date_min: analysis.date_min ?? null,
      date_max: analysis.date_max ?? null,
      distinct_orders: Number(analysis.distinct_orders),
      distinct_customers: Number(analysis.distinct_customers),
      distinct_products: Number(analysis.distinct_products),
      total_sales: Number(analysis.total_sales),
      total_units: Number(analysis.total_units),
      total_cost: Number(analysis.total_cost),
      grouped_results: analysis.groups || {},
      sample_rows: rows
    };

    const profile = analysis.dataset_profile || body.profile || {};
    const exactAnswer = answerFromAnalysis(question, analysis, profile);
    const asksForChart = /\b(chart|graph|plot|visuali[sz]e)\b/.test(question.toLowerCase());
    if (exactAnswer && !asksForChart) {
      return NextResponse.json({ answer: exactAnswer, insight: "Calculated directly from the current filtered source records. No language-model estimate was used.", chart: null, charts: [], evidence: { dataset: String(body.dataset || "Uploaded dataset"), recordsConsidered: Number(analysis.records), dateRange: { start: analysis.date_min ?? null, end: analysis.date_max ?? null }, status: "deterministic-source-calculation" } });
    }
    const apiKey = process.env.OPENAI_API_KEY;
    if (!apiKey && exactAnswer) {
      return NextResponse.json({ answer: exactAnswer, insight: "Calculated directly from the current filtered source records. No language-model estimate was used.", chart: null, charts: [], evidence: { dataset: String(body.dataset || "Uploaded dataset"), recordsConsidered: Number(analysis.records), dateRange: { start: analysis.date_min ?? null, end: analysis.date_max ?? null }, status: "deterministic-source-calculation" } });
    }
    if (!apiKey) {
      return NextResponse.json({
        error: "PULSE AI needs an OpenAI API key. Add OPENAI_API_KEY to web/.env.local, restart the app, and try again. Your question history will still be saved in this browser."
      }, { status: 503 });
    }

    const system = `You are PULSE, a general-purpose data analyst. The uploaded file may describe any subject: employees, students, patients, retail, finance, operations, research, surveys, web activity, or something else. Do not assume it is a business or sales dataset. First use dataset_profile to understand the detected columns and likely subject. The primary measure is dataset_profile.metric; it may be weekly sales, salary, performance score, temperature, attendance, or another numeric field. Do not call it revenue unless the source field actually represents revenue or sales.

Use saved_analyses only when the user explicitly refers to a previous/saved analysis, asks to compare with an earlier result, or uses a clear relative reference such as “last time”. Match the dataset and metric before comparing; if multiple snapshots could match, ask which one. State the saved timestamp and filters, and do not present a saved snapshot as live/current data. Never infer that two datasets are comparable merely because their column names match. Use semantic_model as the source of metric and calendar definitions when present. A metric with approved=false is only a detected field suggestion; do not describe it as an approved company KPI or infer its business meaning. If the user asks about a metric that is not explicitly defined, say the definition is missing and ask for the required event/field rule. The default reporting timezone and weekly boundaries are shown in semantic_model; apply them to weekly date interpretation and state the timezone in the answer. Never invent product-view, conversion, active-user, profit, or revenue definitions from column names alone.

Answer only from the supplied dataset context. numeric_summary contains exact count, missing count, unique count, minimum, maximum, mean, median, quartiles, standard deviation, sum and IQR outlier count for detected numeric fields. dimension_summary contains exact record counts and sums of the primary measure for detected dimensions. dimension_metric_summaries contains deterministic grouped calculations for EACH detected numeric source column, keyed first by exact dimension column and then by exact numeric field name; each group includes sum, average, valid_values, records, and unique_orders. When the user names a numeric field (for example net_revenue, gross_revenue, quantity, or discount_pct), you MUST use that exact field's entry in dimension_metric_summaries and must never substitute the primary measure or another numeric field. For rankings, sort the exact grouped sum descending or ascending as requested. Use unique_orders for order counts and sum of quantity/units for units sold. Do not calculate grouped totals from sample_rows or estimate them. If the requested dimension/field combination is unavailable, say so rather than fabricate a result. correlations contains Pearson r values computed from paired non-missing numeric observations. grouped_results contains legacy retail-style groupings only; use it only when relevant. sample_rows is illustrative and must never be used to calculate totals, rankings, averages, or unique counts. Never invent missing fields, values, causes, or business facts. If a question cannot be answered from available columns, name the missing field and suggest what can be analyzed instead. Distinguish correlation from causation. For employee, student, patient or other sensitive individual data, focus on aggregate patterns; do not make consequential decisions or unsupported judgments about individuals.

Return valid JSON only with this exact shape:
{"answer":"plain-language response with specific calculated numbers and caveats","insight":"plain-English explanation grounded in the supplied summaries","chart":null}
If the user requests a chart, chart must be {"title":"short chart title","description":"what the chart shows and any limitation","chartType":"bar|line|area|scatter|pie","groupByField":"exact detected dimension or date column","valueField":"exact detected numeric column or empty for record counts","aggregation":"sum|average|count|min|max","scatterXField":"exact numeric column for scatter","scatterYField":"exact numeric column for scatter"}. Use exact column names from dataset_profile. For bar and pie charts, choose a detected dimension; for line and area charts, use the detected date column; for scatter, choose two numeric columns. Choose the numeric field named in the question, otherwise the detected primary measure. Use average when the user asks for average/mean, count for record counts, min/max when explicitly requested, and sum by default. Do not invent columns. If no chart is requested, chart=null. Do not include markdown fences.`;

    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: system },
          ...((Array.isArray(body.history) ? body.history : []).slice(-6).map((m: any) => ({
            role: m.role === "assistant" ? "assistant" : "user",
            content: String(m.content || "").slice(0, 2000)
          }))),
          { role: "user", content: "Question: " + question + "\n\nDataset context (JSON): " + JSON.stringify(summary) }
        ]
      })
    });
    if (!response.ok) {
      const errorBody = await response.text();
      return NextResponse.json({ error: response.status === 401 ? "The OpenAI API key was rejected. Check OPENAI_API_KEY." : "AI request failed (" + response.status + "). " + errorBody.slice(0, 300) }, { status: 502 });
    }
    const result = await response.json();
    const raw = result.choices?.[0]?.message?.content;
    if (!raw) return NextResponse.json({ error: "PULSE did not receive an answer. Try asking in a different way." }, { status: 502 });
    const parsed = JSON.parse(raw);
    const q = question.toLowerCase();
    const numericFields: string[] = Array.isArray(profile.numericColumns) ? profile.numericColumns : [];
    const dimensionFields: string[] = Array.isArray(profile.dimensionColumns) ? profile.dimensionColumns : [];
    const requestedChartType = /\bscatter\b/.test(q) ? "scatter" : /\barea\b/.test(q) ? "area" : /\bline\b|\btrend\b|\bover time\b|\bmonthly\b/.test(q) ? "line" : /\bpie\b|\bdonut\b/.test(q) ? "pie" : /\bbar\b/.test(q) ? "bar" : null;
    const chartRequested = Boolean(requestedChartType || /\b(chart|graph|plot|visuali[sz]e)\b/.test(q));
    const inferredGroup = /\b(month|monthly|over time|trend|time series|last \d+ months?|past \d+ months?)\b/.test(q) ? "month" : /\b(city|cities|location|geograph)\b/.test(q) ? "city" : /\bcustomer\b/.test(q) ? "customer" : /\bproduct\b/.test(q) ? "product" : "category";
    const inferredMetric = /\b(order volume|number of orders|orders)\b/.test(q) ? "orders" : /\b(units|quantity|volume sold)\b/.test(q) ? "units" : /\baverage order value|aov\b/.test(q) ? "average_order_value" : "sales";
    const chartSource = parsed.chart && allowedChartTypes.has(parsed.chart.chartType) ? parsed.chart : null;
    const requestedType = requestedChartType || (chartSource ? chartSource.chartType : "bar");
    const wantsOnePerProduct = /\b(each|one per|one for each)\b/.test(q) && /\b(products?|product)\b/.test(q) && /\b(top|highest|best)\b/.test(q);
    const monthWindowMatch = q.match(/(?:last|past)\s+(\d+)\s+months?/);
    const dateWindowMonths = monthWindowMatch ? Math.max(1,Math.min(24,Number(monthWindowMatch[1]))) : null;
    const fieldMentioned = (fields: string[]) => fields.find(field => q.includes(String(field).toLowerCase()));
    const scatterRequested = requestedType === "scatter";
    const scatterXField = scatterRequested ? (numericFields.includes(chartSource?.scatterXField) ? chartSource.scatterXField : numericFields.find(field => q.includes(String(field).toLowerCase())) || numericFields[0]) : undefined;
    const scatterYField = scatterRequested ? (numericFields.includes(chartSource?.scatterYField) ? chartSource.scatterYField : numericFields.find(field => field !== scatterXField) || numericFields[1]) : undefined;
    const requestedDate = profile.dateColumn && (q.includes("month") || q.includes("date") || q.includes("time") || requestedType === "line" || requestedType === "area");
    const groupByField = requestedType === "line" || requestedType === "area" ? profile.dateColumn : (dimensionFields.includes(chartSource?.groupByField) ? chartSource.groupByField : fieldMentioned(dimensionFields) || dimensionFields[0]);
    const valueField = numericFields.includes(chartSource?.valueField) ? chartSource.valueField : fieldMentioned(numericFields) || (profile.metric && profile.metric !== "Record count" ? profile.metric : null);
    const transactionField = profile.headers?.find((field: string) => /(^|[_\s-])(order|transaction|invoice)[_\s-]?id($|[_\s-])/i.test(field)) || null;
    const distinctOrderCount = /\b(orders|transactions|invoices)\b/.test(q) && /\b(count|number|how many|volume)\b/.test(q);
    const transactionAverage = /\b(average order value|average transaction value|aov)\b/.test(q) && Boolean(transactionField);
    const aggregation = chartSource?.aggregation || (distinctOrderCount ? "count_distinct" : transactionAverage ? "average_per_transaction" : /\baverage|mean\b/.test(q) ? "average" : /\b(count|number of records|how many)\b/.test(q) ? "count" : /\bminimum|min\b/.test(q) ? "min" : /\bmaximum|max\b/.test(q) ? "max" : "sum");
    const chartValueLabel = aggregation === "count_distinct" ? "Unique orders" : aggregation === "average_per_transaction" ? "Average transaction value" : aggregation === "count" ? "Record count" : (valueField || "Record count");
    const unsupportedReason = scatterRequested && (!scatterXField || !scatterYField || scatterXField === scatterYField)
      ? "A scatter plot needs two different numeric columns."
      : (requestedType === "line" || requestedType === "area") && (!profile.dateColumn || !analysis.date_min || !analysis.date_max)
      ? "A time-series chart needs a usable date or time column with valid values."
      : aggregation === "count_distinct" && !transactionField
      ? "An order-count chart needs a detected order or transaction ID column."
      : aggregation === "average_per_transaction" && !transactionField
      ? "An average transaction chart needs a detected order or transaction ID column."
      : (requestedType === "bar" || requestedType === "pie") && !groupByField
      ? "A category comparison needs at least one usable dimension column."
      : !scatterRequested && aggregation !== "count" && (!valueField || !numericFields.includes(valueField))
      ? "A numeric measure could not be matched to the detected columns."
      : null;
    let charts: any[] = [];
    let chart = null;
    if (chartRequested) {
      if (!unsupportedReason) chart = {
        title: String(chartSource?.title || (scatterRequested ? scatterXField + " vs. " + scatterYField : chartValueLabel + " by " + (groupByField || "record"))).slice(0, 100),
        description: String(chartSource?.description || (scatterRequested ? "Each point represents a record from the current filtered dataset." : aggregation + " of " + chartValueLabel + " grouped by " + groupByField + ". Values are recalculated from the current filters.")).slice(0, 240),
        chartType: requestedType, groupByField, dateField: profile.dateColumn || null, valueField, aggregation, countDistinctField: aggregation === "count_distinct" ? transactionField : null, transactionField: aggregation === "average_per_transaction" ? transactionField : null, scatterXField, scatterYField,
        orientation: /\bhorizontal\b/.test(q) ? "horizontal" : "vertical",
        trace: {
          method: scatterRequested ? "Scatter plot" : aggregation.toUpperCase() + " grouped by " + (groupByField || "all records"),
          sourceFields: scatterRequested ? [scatterXField, scatterYField] : aggregation === "count" ? [] : aggregation === "count_distinct" ? [transactionField] : [valueField],
          groupField: scatterRequested ? null : groupByField || null,
          aggregation,
          recordsConsidered: Number(analysis.records),
          filterScope: "Current dashboard filters"
        },
        dateWindowMonths, dateAnchor: analysis.date_max ?? null
      };
      if (unsupportedReason) parsed.answer = "I can't create that chart reliably: " + unsupportedReason + " Available numeric fields: " + numericFields.join(", ") + ". Available dimensions: " + dimensionFields.join(", ") + ".";
    }
    if (chartRequested && wantsOnePerProduct && profile.kind === "Retail / sales") {
      const products = Array.isArray(analysis.groups?.product) ? analysis.groups.product.slice().sort((a:any,b:any)=>Number(b.sales)-Number(a.sales)).slice(0,5) : [];
      charts = products.map((product:any)=>({
        title: String(product.name + " · Monthly performance").slice(0,100),
        description: dateWindowMonths ? "Monthly revenue for this product over the last " + dateWindowMonths + " months in the available dataset." : "Monthly revenue for this product, calculated from the uploaded records.",
        chartType: requestedType === "bar" ? "bar" : requestedType,
        groupBy: "month",
        metric: "sales",
        productName: String(product.name),
        dateWindowMonths,
        dateAnchor: analysis.date_max ?? null,
        orientation: /\bhorizontal\b/.test(q) ? "horizontal" : "vertical"
      }));
    }
    // Deterministic grouped rankings: do not let the language model invent or
    // substitute values when a user explicitly asks for a field-level ranking.
    let deterministicAnswer: string | null = null;
    const rankingIntent = /\b(top|highest|best|bottom|lowest|worst)\s*(\d+)?\b/.test(q) && /\b(by|based on|ranked|ranking)\b/.test(q);
    const requestedField = numericFields.find((field) => q.includes(String(field).toLowerCase()))
      || (/(net revenue|revenue)/.test(q) ? numericFields.find((field) => /net.?revenue|revenue|sales/i.test(field)) : null)
      || (/(units sold|quantity|units)/.test(q) ? numericFields.find((field) => /quantity|qty|units/i.test(field)) : null);
    const requestedDimension = dimensionFields.find((field) => q.includes(String(field).toLowerCase()))
      || (/\bproducts?\b/.test(q) ? dimensionFields.find((field) => /product|item/i.test(field)) : null)
      || (/\bcategor(y|ies)\b/.test(q) ? dimensionFields.find((field) => /category|type|segment/i.test(field)) : null)
      || (/\bregions?\b/.test(q) ? dimensionFields.find((field) => /region|state|country|location/i.test(field)) : null)
      || (/\bchannels?\b/.test(q) ? dimensionFields.find((field) => /channel/i.test(field)) : null);
    if (rankingIntent && requestedField && requestedDimension) {
      const groups = analysis.dimension_metric_summaries?.[requestedDimension]?.[requestedField];
      if (Array.isArray(groups) && groups.length) {
        const limit = Math.max(1, Math.min(20, Number(q.match(/\b(top|bottom|highest|lowest)\s*(\d+)/)?.[2] || 5)));
        const descending = !/\b(bottom|lowest|worst)\b/.test(q);
        const ranked = groups.slice().sort((a: any, b: any) => descending ? Number(b.sum)-Number(a.sum) : Number(a.sum)-Number(b.sum)).slice(0, limit);
        const quantityField = numericFields.find((field) => /^(quantity|qty|units|units_sold)$/i.test(field));
        const quantityGroups = quantityField ? analysis.dimension_metric_summaries?.[requestedDimension]?.[quantityField] || [] : [];
        const quantityByName = new Map(quantityGroups.map((item: any) => [item.name, item.sum]));
        const currencyLike = /revenue|sales|amount|price|cost|profit|income/i.test(requestedField);
        const formatValue = (value: number) => currencyLike ? "$" + value.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}) : value.toLocaleString("en-US",{maximumFractionDigits:2});
        const rows = ranked.map((item: any) => "| "+String(item.name)+" | "+formatValue(Number(item.sum))+" | "+(quantityField ? Number(quantityByName.get(item.name)||0).toLocaleString("en-US") : "Not available")+" | "+Number(item.unique_orders||item.records||0).toLocaleString("en-US")+" |");
        deterministicAnswer = "Ranked by exact SUM("+requestedField+") grouped by "+requestedDimension+" from the uploaded records.\n\n| "+requestedDimension+" | Total "+requestedField+" | Total units | Unique orders |\n|---|---:|---:|---:|\n"+rows.join("\n");
      }
    }
    const modelAnswer = deterministicAnswer || exactAnswer || String(parsed.answer || "I couldn't form a reliable answer from these fields.");
    const hasGeneratedChart = Boolean(chart || charts.length);
    const modelRefusedChart = /cannot|can't|unable|not available|not provided|not possible|does not provide|does not contain|lack(s|ing)? the necessary|without a breakdown/i.test(modelAnswer);
    const answer = hasGeneratedChart && modelRefusedChart
      ? charts.length ? "I've generated five separate monthly performance charts, one for each of the top five products, using the available date, sales and product fields." : "I've generated the requested chart using the available fields in your uploaded dataset. The chart values are calculated from the current filters."
      : modelAnswer;
    const insight = hasGeneratedChart && modelRefusedChart
      ? charts.length ? "Each chart shows monthly revenue for one of the five highest-revenue products. The five charts use the same date window for comparison." : String(chart?.description || "Chart values are calculated from the current filtered dataset.")
      : String(parsed.insight || "");
    const metricDefinition = semanticModel?.metrics?.find((metric: any) => metric.sourceColumn === (chart?.valueField || profile.metric)) || semanticModel?.metrics?.[0] || null;
    const evidence = {
      dataset: String(body.dataset || "Uploaded dataset"),
      recordsConsidered: Number(analysis.records),
      dateRange: { start: analysis.date_min ?? null, end: analysis.date_max ?? null },
      reportingTimeZone: semanticModel?.timeZone || null,
      weeklyCalendar: semanticModel?.calendar || null,
      metric: metricDefinition ? { id: metricDefinition.id, label: metricDefinition.label, sourceColumn: metricDefinition.sourceColumn, aggregation: metricDefinition.aggregation, approved: Boolean(metricDefinition.approved) } : null,
      status: metricDefinition?.approved ? "governed-definition" : "detected-field-only"
    };
    return NextResponse.json({
      answer,
      insight,
      chart: charts.length ? null : chart,
      charts,
      evidence
    });
  } catch (error: any) {
    return NextResponse.json({ error: error?.message || "Unable to process this question." }, { status: 500 });
  }
}
