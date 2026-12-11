const test=require("node:test");
const assert=require("node:assert/strict");
const {detectJoinKeys,joinDatasets}=require("./joins");
test("detects a shared key and estimates join cardinality",()=>{
 const left=[{customer_id:"A"},{customer_id:"B"},{customer_id:"C"}];
 const right=[{customer_id:"A",tier:"Gold"},{customer_id:"B",tier:"Silver"},{customer_id:"C",tier:"Bronze"}];
 const candidates=detectJoinKeys(left,right);assert.equal(candidates[0].leftKey,"customer_id");assert.equal(candidates[0].cardinality,"one-to-one");
});
test("performs a many-to-one inner join and prefixes colliding columns",()=>{
 const left=[{order_id:1,customer_id:"A",status:"paid"},{order_id:2,customer_id:"A",status:"open"}];
 const right=[{customer_id:"A",status:"Gold"}];
 const result=joinDatasets(left,right,{leftKey:"customer_id",rightKey:"customer_id",joinType:"inner"});
 assert.equal(result.records.length,2);assert.equal(result.records[0].right_status,"Gold");assert.equal(result.stats.matchedLeftRows,2);
});
test("left join preserves unmatched left rows with null right fields",()=>{
 const result=joinDatasets([{id:"A"},{id:"B"}],[{id:"A",name:"Alpha"}],{leftKey:"id",rightKey:"id",joinType:"left"});
 assert.equal(result.records.length,2);assert.equal(result.records[1].name,null);assert.equal(result.stats.unmatchedLeftRows,1);
});
test("inner join excludes unmatched rows",()=>{
 const result=joinDatasets([{id:"A"},{id:"B"}],[{id:"A",name:"Alpha"}],{leftKey:"id",rightKey:"id"});
 assert.equal(result.records.length,1);assert.equal(result.stats.unmatchedLeftRows,1);
});
test("rejects joins that exceed the configured row cap",()=>{
 assert.throws(()=>joinDatasets([{id:"A"},{id:"A"}],[{id:"A",x:1},{id:"A",x:2}],{leftKey:"id",rightKey:"id",maxRows:3}),/safety limit/);
});

test("does not suggest direct personal contact fields as join keys",()=>{
 const left=[{email:"a@example.com"},{email:"b@example.com"}],right=[{email:"a@example.com"},{email:"b@example.com"}];
 assert.equal(detectJoinKeys(left,right).length,0);
});
