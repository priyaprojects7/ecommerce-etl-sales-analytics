function normalize(value){return String(value||"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();}
function planNaturalLanguageQuery(question,profile={}){
 const q=normalize(question);
 if(!q)return {ok:false,error:"Enter a question first."};
 const headers=Array.isArray(profile.headers)?profile.headers:[];
 const dimensions=Array.isArray(profile.dimensionColumns)?profile.dimensionColumns.filter(x=>headers.includes(x)):[];
 const numeric=Array.isArray(profile.numericColumns)?profile.numericColumns.filter(x=>headers.includes(x)):[];
 const aggregation=/\b(how many|count|number of|record count|row count)\b/.test(q)?"count":/\b(average|avg|mean)\b/.test(q)?"avg":"sum";
 const mentionedMetric=numeric.filter(column=>q.includes(normalize(column))).sort((a,b)=>normalize(b).length-normalize(a).length)[0];
 const metric=mentionedMetric||(profile.metric&&headers.includes(profile.metric)?profile.metric:numeric.length===1?numeric[0]:null);
 if(aggregation!=="count"&&!metric)return {ok:false,error:"I need one unambiguous numeric measure. Select a metric in the dataset profile first."};
 const mentioned=dimensions.filter(d=>q.includes(normalize(d))).sort((a,b)=>normalize(b).length-normalize(a).length);
 const groupColumn=mentioned[0]||null;
 if(/\bby\b/.test(q)&&!groupColumn)return {ok:false,error:"I couldn't match the requested breakdown to a detected dimension. Try naming one of: "+dimensions.slice(0,8).join(", ")+ "."};
 const topMatch=q.match(/\btop\s+(\d{1,2})\b/);
 const limit=topMatch?Math.min(50,Math.max(1,Number(topMatch[1]))):25;
 const label=aggregation==="count"?"Record count":aggregation==="avg"?"Average "+metric:"Total "+metric;
 return {ok:true,question:String(question).trim(),aggregation,metricColumn:metric,groupColumn,limit,label,
 sqlPreview:"SELECT COALESCE(record ->> :dimension, 'All records') AS group, CASE WHEN :aggregation = 'count' THEN COUNT(*) ELSE "+(aggregation==="avg"?"AVG":"SUM")+"(numeric_value) END AS value, COUNT(*) AS records FROM selected_dataset_rows GROUP BY 1 ORDER BY value DESC LIMIT "+limit+";"};
}
module.exports={planNaturalLanguageQuery,normalize};
