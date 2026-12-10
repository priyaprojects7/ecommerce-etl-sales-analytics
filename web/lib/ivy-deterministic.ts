type Analysis = Record<string, any>;

const money = (value: number) => "$" + value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const number = (value: number) => value.toLocaleString("en-US", { maximumFractionDigits: 2 });
const fieldMatch = (fields: string[], patterns: RegExp[]) => fields.find((field) => patterns.some((pattern) => pattern.test(field)));

export function answerFromAnalysis(question: string, analysis: Analysis, profile: Analysis): string | null {
  const q = question.toLowerCase();
  const numeric = Array.isArray(profile.numericColumns) ? profile.numericColumns : [];
  const dimensions = Array.isArray(profile.dimensionColumns) ? profile.dimensionColumns : [];
  const headers = Array.isArray(profile.headers) ? profile.headers : [];
  const stats = analysis.numeric_summary || {};
  const transactionField = fieldMatch(headers, [/^transaction\s*id$/i, /^order\s*id$/i, /^invoice\s*id$/i]);
  const customerField = fieldMatch(headers, [/^customer\s*id$/i, /^client\s*id$/i]);
  const revenueField = fieldMatch(numeric, [/^total\s*spent$/i, /^revenue$/i, /^sales$/i, /net.?revenue/i, /gross.?revenue/i, /amount/i]);
  const quantityField = fieldMatch(numeric, [/^quantity$/i, /^units?$/i, /units.?sold/i, /^qty$/i]);
  const dateField = profile.dateColumn;

  if (/\b(all columns|column names|what columns|data types of each|types of columns)\b/.test(q)) return null;

  if (/\b(missing values|missing cells|missing data|null values)\b/.test(q)) {
    const rows = headers.map((field) => ({ field, missing: Number(stats[field]?.missing || 0), count: Number(stats[field]?.count || 0) }))
      .filter((item) => item.missing > 0)
      .sort((a,b) => b.missing-a.missing);
    if (!rows.length) return "No missing values were detected in the current filtered records.";
    const total = rows.reduce((sum,item)=>sum+item.missing,0);
    return "Missing values in the current filtered dataset (denominator: " + number(Number(analysis.records || 0)) + " records):\n\n| Column | Missing | % of records |\n|---|---:|---:|\n" +
      rows.map((item)=>"| "+item.field+" | "+number(item.missing)+" | "+(analysis.records ? (100*item.missing/analysis.records).toFixed(1)+"%" : "n/a")+" |").join("\n")+
      "\n\nTotal missing cells across these columns: "+number(total)+". Percentages are calculated per column, not as a share of all cells.";
  }

  if (/\b(unique|distinct)\b/.test(q) && /\b(customer|transaction|order)s?\b/.test(q)) {
    const parts:string[]=[];
    if (/\b(customer|customers)\b/.test(q)) parts.push("**Unique customers:** "+number(Number(analysis.distinct_customers || 0))+(customerField ? " ("+customerField+")" : ""));
    if (/\b(transaction|transactions|order|orders)\b/.test(q)) parts.push("**Unique transactions/orders:** "+number(Number(analysis.distinct_orders || 0))+(transactionField ? " ("+transactionField+")" : ""));
    return parts.length ? parts.join("\n\n")+"\n\nThese counts use the current dashboard filters." : null;
  }

  if (/\b(total revenue|total sales|revenue total|sales total)\b/.test(q) && revenueField && !/\b(by|per|across|trend|monthly|yearly|category|customer|payment|location)\b/.test(q)) {
    const value = Number(stats[revenueField]?.sum);
    if (Number.isFinite(value)) return "Total "+revenueField+" is **"+money(value)+"** across "+number(Number(analysis.records||0))+" records in the current filtered selection. "+number(Number(stats[revenueField]?.count||0))+" records have a valid numeric value; "+number(Number(stats[revenueField]?.missing||0))+" are missing it.";
  }

  if (/\b(average transaction value|average order value|median transaction value)\b/.test(q) && revenueField) {
    const valueStats=stats[revenueField]||{};
    const count=Number(analysis.distinct_orders||0);
    if (/\bmedian\b/.test(q)) return valueStats.median===null || valueStats.median===undefined ? "A median cannot be calculated because there are no valid "+revenueField+" values." : "Median "+revenueField+" per record is **"+money(Number(valueStats.median))+"**. This is the median transaction amount only when each row represents one transaction.";
    const mean=Number(valueStats.mean);
    if (!Number.isFinite(mean)) return null;
    return "Average "+revenueField+" per record is **"+money(mean)+"** across "+number(Number(valueStats.count||0))+" non-missing records. This is an average transaction value only if each row represents one transaction; distinct transaction count is "+number(count)+".";
  }

  if (/\b(total quantity|total units|units sold|quantity total)\b/.test(q) && quantityField) {
    const value=Number(stats[quantityField]?.sum);
    if(Number.isFinite(value)) return "Total "+quantityField+" is **"+number(value)+"** across "+number(Number(stats[quantityField]?.count||0))+" non-missing records in the current filters.";
  }

  if (/\b(duplicate rows|duplicate records|duplicate transaction|duplicate ids)\b/.test(q)) {
    return "The current dashboard summary does not include a verified duplicate-row or duplicate-ID count. I won't infer that there are no duplicates. A duplicate check must compare all source columns for exact-row duplicates and count repeated non-empty values in the detected transaction identifier column"+(transactionField?" ("+transactionField+")":"")+".";
  }

  if (/\b(top|highest|most|largest)\b/.test(q) && /\bcustomer/.test(q)) {
    return "Customer-level rankings are not included in the current analysis summary. I can't reliably name the highest-spending customers from the supplied aggregates. The analysis needs a grouped SUM("+ (revenueField || "revenue field") +") by "+(customerField || "customer identifier")+" computed from the full filtered records.";
  }

  if (/\b(negative quantities|negative values|zero prices|invalid dates|outliers|unusual transaction amounts)\b/.test(q)) {
    const parts:string[]=[];
    if(quantityField && /negative quantities|negative values/.test(q)) {
      const n=Number(stats[quantityField]?.negative_count);
      if(Number.isFinite(n)) parts.push("Negative "+quantityField+": "+number(n));
      else parts.push("Negative "+quantityField+": not calculated in the current profile");
    }
    if(quantityField && /outliers|unusual/.test(q)) parts.push("IQR outliers in "+quantityField+": "+number(Number(stats[quantityField]?.iqr_outliers||0))+" (statistical flags, not confirmed errors).");
    if(dateField && /invalid dates/.test(q)) parts.push("Invalid dates: not counted in the current analysis summary.");
    if(/zero prices/.test(q)) parts.push("Zero-price rows: not counted in the current analysis summary.");
    return parts.length ? parts.join("\n\n") : null;
  }

  return null;
}
