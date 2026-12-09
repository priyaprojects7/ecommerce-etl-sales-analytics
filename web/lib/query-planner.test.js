const test=require("node:test");
const assert=require("node:assert/strict");
const {planNaturalLanguageQuery}=require("./query-planner");
const profile={headers:["Weekly_Sales","Store","Date"],metric:"Weekly_Sales",numericColumns:["Weekly_Sales"],dimensionColumns:["Store"]};
test("plans a grouped sum with a detected dimension",()=>{
 const p=planNaturalLanguageQuery("show total sales by Store",profile);assert.equal(p.ok,true);assert.equal(p.aggregation,"sum");assert.equal(p.groupColumn,"Store");assert.equal(p.metricColumn,"Weekly_Sales");
});
test("plans average and count questions",()=>{
 assert.equal(planNaturalLanguageQuery("average sales by Store",profile).aggregation,"avg");
 assert.equal(planNaturalLanguageQuery("how many records by Store",profile).aggregation,"count");
});
test("caps requested result count",()=>assert.equal(planNaturalLanguageQuery("top 99 sales by Store",profile).limit,50));
test("rejects ambiguous breakdowns and missing measures",()=>{
 assert.equal(planNaturalLanguageQuery("total sales by country",profile).ok,false);
 assert.equal(planNaturalLanguageQuery("total sales",{headers:["Store"],dimensionColumns:["Store"],numericColumns:[]}).ok,false);
});
test("rejects empty questions",()=>assert.equal(planNaturalLanguageQuery("",profile).ok,false));

test("prefers the numeric field explicitly named in the question",()=>{
 const p=planNaturalLanguageQuery("average unit price by Store",{headers:["Sales","Unit_Price","Store"],metric:"Sales",numericColumns:["Sales","Unit_Price"],dimensionColumns:["Store"]});
 assert.equal(p.metricColumn,"Unit_Price");
});
