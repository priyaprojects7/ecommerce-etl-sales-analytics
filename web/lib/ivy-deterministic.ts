type Analysis = Record<string, any>;
const money=(value:number)=>"$"+value.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const number=(value:number)=>value.toLocaleString("en-US",{maximumFractionDigits:2});
const fieldMatch=(fields:string[],patterns:RegExp[])=>fields.find(field=>patterns.some(pattern=>pattern.test(field)));
export function answerFromAnalysis(question:string,analysis:Analysis,profile:Analysis):string|null{
 const q=question.toLowerCase(),headers=Array.isArray(profile.headers)?profile.headers:[],numeric=Array.isArray(profile.numericColumns)?profile.numericColumns:[];
 const stats=analysis.numeric_summary||{},quality=analysis.column_quality||{};
 const transactionField=analysis.duplicate_ids?.order_field||fieldMatch(headers,[/(^|[_\s-])(order|transaction|invoice)[_\s-]?id($|[_\s-])/i]);
 const customerField=analysis.duplicate_ids?.customer_field||fieldMatch(headers,[/(^|[_\s-])(customer|client|buyer|user)[_\s-]?id($|[_\s-])/i]);
 const normalizedQuestion=q.replace(/[^a-z0-9]+/g," ");
 const requestedMetric=numeric.find(field=>normalizedQuestion.includes(field.toLowerCase().replace(/[^a-z0-9]+/g," ")));
 const metric=requestedMetric||(profile.metric&&profile.metric!=="Record count"?profile.metric:fieldMatch(numeric,[/revenue|sales|amount|total|spend|salary|score|value/i]));
 const quantity=fieldMatch(numeric,[/^(quantity|qty|units|units_sold)$/i]);
 if(/\b(all columns|column names|what columns|data types of each|types of columns)\b/.test(q))return null;
 if(/\b(missing values|missing cells|missing data|null values)\b/.test(q)){
  const fields=headers.map(field=>({field,missing:Number(quality[field]?.missing||0)})).filter(x=>x.missing>0).sort((a,b)=>b.missing-a.missing);
  if(!fields.length)return "No missing cells were found in the current filtered records.";
  const total=fields.reduce((s,x)=>s+x.missing,0);
  return "Missing values in the current filtered records:\n\n| Column | Missing | % of records |\n|---|---:|---:|\n"+fields.map(x=>"| "+x.field+" | "+number(x.missing)+" | "+(analysis.records?(100*x.missing/analysis.records).toFixed(1)+"%":"n/a")+" |").join("\n")+"\n\nTotal missing cells: "+number(total)+". Each percentage uses the filtered record count as its denominator.";
 }
 if(/\bduplicate|repeated\b/.test(q)){
  if(/\b(id|identifier|order|transaction|invoice|customer|client|buyer|user)\b/.test(q)){
   const asksCustomer=/\b(customer|client|buyer|user)\b/.test(q);
   const field=asksCustomer?customerField:transactionField;
   const count=asksCustomer?analysis.duplicate_ids?.customer_repeats:analysis.duplicate_ids?.order_repeats;
   const label=asksCustomer?"customer":"transaction/order";
   if(!field)return "I couldn't identify a "+label+" ID column, so I can't report repeated "+label+" IDs.";
   return count===null||count===undefined?"Repeated "+label+" IDs were not calculated.":"Repeated non-empty values in **"+field+"**: **"+number(Number(count))+"**. This counts extra occurrences beyond the first, not distinct duplicated IDs.";
  }
  return "Exact duplicate rows in the current filtered records: **"+number(Number(analysis.duplicate_rows||0))+"**. Rows are compared across all source columns.";
 }
 if(/\b(unique|distinct)\b/.test(q)&&/\b(customer|client|transaction|order|invoice)s?\b/.test(q)){
  const parts:string[]=[];
  if(/customer|client/.test(q))parts.push(customerField?"**Unique customers ("+customerField+"):** "+number(Number(quality[customerField]?.unique||0)):"A customer ID column was not detected, so unique customers cannot be counted reliably.");
  if(/transaction|order|invoice/.test(q))parts.push(transactionField?"**Unique transactions/orders ("+transactionField+"):** "+number(Number(quality[transactionField]?.unique||0)):"A transaction/order ID column was not detected, so unique transactions cannot be counted reliably.");
  return parts.join("\n\n")+"\n\nCounts use the current filtered records and exclude blank identifiers.";
 }
 if(/\b(total revenue|total sales|revenue total|sales total|total amount)\b/.test(q)&&metric&&!/\b(by|per|across|trend|monthly|yearly|category|customer|payment|location)\b/.test(q)){
  const v=Number(stats[metric]?.sum);if(Number.isFinite(v))return "Total **"+metric+"**: **"+money(v)+"** across "+number(Number(analysis.records||0))+" filtered records. Valid numeric values: "+number(Number(stats[metric]?.count||0))+"; missing or unparseable: "+number(Number(analysis.records||0)-Number(stats[metric]?.count||0))+".";
 }
 if(/\b(average transaction value|average order value|aov|median transaction value)\b/.test(q)&&metric){
  const grouped=analysis.transaction_totals?.[metric];
  if(transactionField&&grouped&&Number(grouped.count)>0){
   const v=/median/.test(q)?grouped.median:grouped.mean;
   return (/median/.test(q)?"Median":"Average")+" "+metric+" per transaction/order **"+money(Number(v))+"** across "+number(Number(grouped.count))+" identified transactions, summing "+metric+" within each ID first.";
  }
  const v=Number(stats[metric]?.mean);if(!Number.isFinite(v))return null;
  return "Average **"+metric+" per record**: **"+money(v)+"** across "+number(Number(stats[metric]?.count||0))+" valid records. I can't call this average order value because "+(transactionField?"transaction-level totals are unavailable.":"no transaction ID column was detected.");
 }
 if(/\b(total quantity|total units|units sold|quantity total)\b/.test(q)&&quantity){const v=Number(stats[quantity]?.sum);if(Number.isFinite(v))return "Total **"+quantity+"**: **"+number(v)+"** across "+number(Number(stats[quantity]?.count||0))+" valid records.";}
 if(/\b(top|highest|most|largest)\b/.test(q)&&/\bcustomer/.test(q)){
  const grouped=analysis.customer_totals?.[metric||"record_count"];
  if(!customerField||!Array.isArray(grouped)||!grouped.length)return "A customer-level ranking can't be produced because a customer ID and complete grouped metric are not available.";
  const limit=Math.max(1,Math.min(20,Number(q.match(/top\s+(\d+)/)?.[1]||5)));
  return "Top customers ranked by total "+(metric||"record count")+" from all filtered rows:\n\n| "+customerField+" | Total | Records |\n|---|---:|---:|\n"+grouped.slice(0,limit).map((x:any)=>"| "+x.name+" | "+(metric?money(Number(x.total)):number(Number(x.records)))+" | "+number(Number(x.records))+" |").join("\n");
 }
 if(/\bnegative|zero|outlier|invalid date|unusual amount\b/.test(q)){
  const parts:string[]=[];
  if(/negative/.test(q)){const selected=requestedMetric||(/quantity/.test(q)?fieldMatch(numeric,[/quantity|qty|units/i]):metric);if(selected)parts.push("Negative values in **"+selected+"**: **"+number(Number(stats[selected]?.negative_count||0))+"**.");else parts.push("No numeric field matching the requested negative-value check was detected.");}
  if(/zero/.test(q)){const selected=requestedMetric||fieldMatch(numeric,[/price|amount|revenue|sales/i])||metric;if(selected)parts.push("Zero values in **"+selected+"**: **"+number(Number(stats[selected]?.zero_count||0))+"**.");}
  if(/outlier|unusual/.test(q)){const selected=requestedMetric||fieldMatch(numeric,[/amount|revenue|sales|price|value|score|salary/i])||metric;if(selected)parts.push("IQR outliers in **"+selected+"**: **"+number(Number(stats[selected]?.iqr_outliers||0))+"**. These are statistical flags, not confirmed data errors.");}
  if(/invalid date/.test(q)){const dateField=profile.dateColumn;parts.push(dateField?"Non-empty invalid dates in **"+dateField+"**: **"+number(Number(quality[dateField]?.invalid_date||0))+"**.":"No date column was detected.");}
  return parts.join("\n\n")||null;
 }
 return null;
}
