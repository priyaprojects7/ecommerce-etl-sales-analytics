const test=require("node:test");
const assert=require("node:assert/strict");
const {discoverInsights,pearson}=require("./insights");
test("flags extreme values as review signals with explicit fences",()=>{
 const rows=Array.from({length:20},(_,i)=>({value:i+1,group:"A"}));rows.push({value:500,group:"A"});
 const x=discoverInsights(rows);const item=x.find(v=>v.type==="outlier");
 assert.ok(item);assert.equal(item.evidence.outlierCount,1);assert.match(item.caveat,/not confirmed/);
});
test("identifies concentration by segment",()=>{
 const rows=[{value:90,group:"North"},{value:5,group:"South"},{value:5,group:"West"}];
 const x=discoverInsights(rows);assert.equal(x.find(v=>v.type==="concentration").evidence.segment,"North");
});
test("compares the latest three months with the preceding three",()=>{
 const rows=[];for(let m=0;m<6;m++)for(let i=0;i<4;i++)rows.push({date:new Date(2025,m,10),value:m<3?10:20,group:"A"});
 const x=discoverInsights(rows,{valueAccessor:r=>r.value,dateAccessor:r=>r.date});
 const trend=x.find(v=>v.type==="trend");assert.ok(trend);assert.equal(trend.evidence.changePercent,100);
});
test("reports strong correlation without claiming causation",()=>{
 const rows=Array.from({length:12},(_,i)=>({raw:{a:i,b:i*2}}));
 const x=discoverInsights(rows,{numericColumns:["a","b"]});
 const rel=x.find(v=>v.type==="relationship");assert.ok(rel);assert.match(rel.caveat,/does not show/);
});
test("requires enough paired observations for correlation",()=>assert.equal(pearson([1,2,3],[2,4,6]),null));

test("flags a monthly deviation from a linear trend using robust residual scoring",()=>{
 const rows=Array.from({length:12},(_,m)=>({date:new Date(2025,m,15),value:100+m*10+(m===8?500:0),group:"A"}));
 const x=discoverInsights(rows,{dateAccessor:r=>r.date,valueAccessor:r=>r.value});
 const item=x.find(v=>v.type==="time-series-anomaly");
 assert.ok(item);assert.equal(item.evidence.anomalies[0].period,"2025-09");
 assert.match(item.caveat,/not confirmed/);
});
