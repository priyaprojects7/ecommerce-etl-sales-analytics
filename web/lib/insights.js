function number(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (value == null || String(value).trim() === "") return null;
  const text = String(value).trim();
  const normalized = text.startsWith("(") && text.endsWith(")") ? "-" + text.slice(1, -1) : text;
  const n = Number(normalized.replace(/[$,%\s,]/g, ""));
  return Number.isFinite(n) ? n : null;
}
function quantile(sorted, q) {
  if (!sorted.length) return null;
  const pos = (sorted.length - 1) * q;
  const lower = Math.floor(pos), upper = Math.ceil(pos);
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (pos - lower);
}
function pearson(xs, ys) {
  const n = xs.length;
  if (n < 8) return null;
  const mx = xs.reduce((a,b)=>a+b,0)/n, my = ys.reduce((a,b)=>a+b,0)/n;
  let numerator=0, dx=0, dy=0;
  for(let i=0;i<n;i++){const x=xs[i]-mx,y=ys[i]-my;numerator+=x*y;dx+=x*x;dy+=y*y;}
  return dx&&dy ? numerator/Math.sqrt(dx*dy) : null;
}
function discoverInsights(rows, options = {}) {
  const source = Array.isArray(rows) ? rows : [];
  const valueAccessor = options.valueAccessor || (r => r.value);
  const dateAccessor = options.dateAccessor || (r => r.date);
  const groupAccessor = options.groupAccessor || (r => r.group);
  const metric = options.metricLabel || "Primary measure";
  const findings = [];
  const values = source.map(r=>number(valueAccessor(r))).filter(v=>v!==null);
  if(values.length>=8){
    const sorted=values.slice().sort((a,b)=>a-b),q1=quantile(sorted,.25),q3=quantile(sorted,.75),iqr=q3-q1;
    const low=q1-1.5*iqr,high=q3+1.5*iqr;
    const outliers=values.filter(v=>v<low||v>high);
    if(outliers.length) findings.push({type:"outlier",severity:outliers.length/values.length>.1?"high":"medium",title:"Unusual values need review",summary:outliers.length+" of "+values.length+" records fall outside the 1.5×IQR review fences for "+metric+".",evidence:{outlierCount:outliers.length,records:values.length,lowerFence:low,upperFence:high,examples:outliers.slice(0,5)},caveat:"Statistical outliers are review signals, not confirmed data errors or fraud."});
  }
  const groups=new Map();
  for(const row of source){const name=String(groupAccessor(row)??"Unspecified").trim()||"Unspecified";const v=number(valueAccessor(row));if(v===null)continue;groups.set(name,(groups.get(name)||0)+v);}
  const total=[...groups.values()].reduce((a,b)=>a+b,0);
  const ranked=[...groups.entries()].sort((a,b)=>Math.abs(b[1])-Math.abs(a[1]));
  if(total>0&&ranked.length>=2){
    const share=ranked[0][1]/total;
    if(share>=.6)findings.push({type:"concentration",severity:share>=.8?"high":"medium",title:"Performance is concentrated in one segment",summary:ranked[0][0]+" accounts for "+(share*100).toFixed(1)+"% of the selected "+metric+".",evidence:{segment:ranked[0][0],share,segmentValue:ranked[0][1],total,otherSegments:ranked.length-1},caveat:"High concentration can create dependency risk; it does not establish why the segment performs this way."});
  }
  const monthly=new Map();
  for(const row of source){const d=new Date(dateAccessor(row));const v=number(valueAccessor(row));if(!Number.isFinite(d.getTime())||v===null)continue;const key=d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0");monthly.set(key,(monthly.get(key)||0)+v);}
  const months=[...monthly.entries()].sort((a,b)=>a[0].localeCompare(b[0]));
  if(months.length>=6){
    const previous=months.slice(-6,-3),recent=months.slice(-3);
    const a=previous.reduce((s,x)=>s+x[1],0),b=recent.reduce((s,x)=>s+x[1],0);
    if(a!==0){const change=(b-a)/Math.abs(a);if(Math.abs(change)>=.15)findings.push({type:"trend",severity:Math.abs(change)>=.35?"high":"medium",title:change<0?"Recent performance is declining":"Recent performance is increasing",summary:metric+" changed "+(change>0?"+":"")+(change*100).toFixed(1)+"% across the latest three available months versus the prior three.",evidence:{previousPeriods:previous.map(x=>x[0]),recentPeriods:recent.map(x=>x[0]),previousTotal:a,recentTotal:b,changePercent:change*100},caveat:"This is a descriptive comparison of available months, not a forecast or causal explanation."});}
  }
  const keys=options.numericColumns||[];
  for(let i=0;i<Math.min(keys.length,8);i++)for(let j=i+1;j<Math.min(keys.length,8);j++){
    const pairs=source.map(r=>[number(r.raw?.[keys[i]]),number(r.raw?.[keys[j]])]).filter(p=>p[0]!==null&&p[1]!==null);
    const corr=pearson(pairs.map(p=>p[0]),pairs.map(p=>p[1]));
    if(corr!==null&&Math.abs(corr)>=.8)findings.push({type:"relationship",severity:Math.abs(corr)>=.95?"high":"medium",title:"Strong relationship between "+keys[i]+" and "+keys[j],summary="These fields move together in the selected records (correlation "+corr.toFixed(2)+").",evidence:{fieldA:keys[i],fieldB:keys[j],correlation:corr,pairs:pairs.length},caveat:"Correlation describes association; it does not show that one field causes the other."});
  }
  const rank={high:0,medium:1,low:2};
  return findings.sort((a,b)=>rank[a.severity]-rank[b.severity]).slice(0,10);
}
module.exports={discoverInsights,pearson,quantile};
