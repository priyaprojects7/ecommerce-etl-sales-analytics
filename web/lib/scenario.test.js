const test=require("node:test");
const assert=require("node:assert/strict");
const {simulateScenario}=require("./scenario");
test("projects revenue, cost, profit and margin with demand response",()=>{
 const x=simulateScenario({revenue:10000,cost:6000,costAvailable:true,units:100,priceChangePct:10,costChangePct:5,demandElasticity:-1});
 assert.ok(x.projected.units<100);
 assert.ok(x.projected.revenue>0);
 assert.ok(x.projected.cost>0);
 assert.equal(x.projected.profit,x.projected.revenue-x.projected.cost);
 assert.ok(x.projected.margin!==null);
});
test("returns null profit when cost data is unavailable",()=>{
 const x=simulateScenario({revenue:1000,units:10,costAvailable:false,priceChangePct:0});
 assert.equal(x.projected.cost,null);assert.equal(x.projected.profit,null);assert.equal(x.projected.margin,null);
});
test("clamps extreme inputs and demand response",()=>{
 const x=simulateScenario({revenue:100,units:1,priceChangePct:900,discountChangePct:900,demandElasticity:-9});
 assert.ok(x.assumptions.priceChangePct<=200);assert.ok(x.assumptions.discountChangePct<=50);assert.ok(x.projected.units>=0);
});
test("documents that outputs are scenarios rather than forecasts",()=>{
 const x=simulateScenario({revenue:100,units:1});assert.ok(x.limitations.some(v=>v.includes("not a forecast")));
});
