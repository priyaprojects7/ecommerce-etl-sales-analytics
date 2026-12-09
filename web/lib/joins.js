function normalizeHeader(value){return String(value||"").toLowerCase().replace(/[^a-z0-9]/g,"");}
function normalizeValue(value){return value===null||value===undefined||String(value).trim()===""?"":String(value).trim().toLowerCase();}
function detectJoinKeys(leftRows,rightRows){
 const left=Array.isArray(leftRows)?leftRows:[],right=Array.isArray(rightRows)?rightRows:[];
 if(!left.length||!right.length)return [];
 const leftHeaders=Object.keys(left[0]||{}),rightHeaders=Object.keys(right[0]||{}),candidates=[];
 for(const leftKey of leftHeaders)for(const rightKey of rightHeaders){
  const same=normalizeHeader(leftKey)===normalizeHeader(rightKey);
  if(!same||/(email|phone|address|ssn|socialsecurity|dateofbirth|fullname)/i.test(leftKey+" "+rightKey))continue;
  const leftValues=new Set(left.map(r=>normalizeValue(r[leftKey])).filter(Boolean));
  const rightValues=new Set(right.map(r=>normalizeValue(r[rightKey])).filter(Boolean));
  const matched=[...leftValues].filter(v=>rightValues.has(v)).length;
  const matchRate=leftValues.size?matched/leftValues.size:0;
  if(matched<1||matchRate<.25)continue;
  const leftUnique=leftValues.size/left.length>=.98,rightUnique=rightValues.size/right.length>=.98;
  const cardinality=leftUnique&&rightUnique?"one-to-one":leftUnique?"one-to-many":rightUnique?"many-to-one":"many-to-many";
  candidates.push({leftKey,rightKey,matchedValues:matched,leftDistinct:leftValues.size,rightDistinct:rightValues.size,matchRate,cardinality,score:matchRate+(rightUnique?1:0)+(leftUnique?0.5:0)});
 }
 return candidates.sort((a,b)=>b.score-a.score);
}
function joinDatasets(leftRows,rightRows,options={}){
 const left=Array.isArray(leftRows)?leftRows:[],right=Array.isArray(rightRows)?rightRows:[];
 const leftKey=String(options.leftKey||""),rightKey=String(options.rightKey||""),joinType=options.joinType||"inner",maxRows=Math.max(1,Math.min(50000,Number(options.maxRows)||25000));
 if(!left.length||!right.length)throw new Error("Both datasets need at least one record.");
 if(!["inner","left"].includes(joinType))throw new Error("Only inner and left joins are supported.");
 if(!Object.prototype.hasOwnProperty.call(left[0],leftKey)||!Object.prototype.hasOwnProperty.call(right[0],rightKey))throw new Error("Choose join keys that exist in both dataset schemas.");
 const index=new Map();
 for(const row of right){const key=normalizeValue(row[rightKey]);if(!key)continue;const list=index.get(key)||[];list.push(row);index.set(key,list);}
 const rightHeaders=Object.keys(right[0]),records=[],matchedLeft=new Set();let unmatchedLeftRows=0;
 for(let i=0;i<left.length;i++){
  const row=left[i],key=normalizeValue(row[leftKey]),matches=key?(index.get(key)||[]):[];
  if(matches.length)matchedLeft.add(i);else unmatchedLeftRows++;
  if(!matches.length&&joinType==="left")matches.push(null);
  for(const match of matches){
   const combined={...row};
   if(match)for(const [field,value] of Object.entries(match)){const target=Object.prototype.hasOwnProperty.call(combined,field)?"right_"+field:field;combined[target]=value;}
   else for(const field of rightHeaders){const target=Object.prototype.hasOwnProperty.call(combined,field)?"right_"+field:field;combined[target]=null;}
   records.push(combined);
   if(records.length>maxRows)throw new Error("The join would exceed the "+maxRows.toLocaleString()+"-row safety limit. Narrow the source datasets or use a more selective key.");
  }
 }
 return {records,stats:{leftRows:left.length,rightRows:right.length,outputRows:records.length,matchedLeftRows:matchedLeft.size,unmatchedLeftRows,joinType,leftKey,rightKey,duplicateMatches:records.length-matchedLeft.size-(joinType==="left"?unmatchedLeftRows:0)}};
}
module.exports={detectJoinKeys,joinDatasets,normalizeHeader,normalizeValue};
