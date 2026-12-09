const test=require("node:test");
const assert=require("node:assert/strict");
const {getConnectorCatalog}=require("./connector-registry");
test("marks local file formats as available",()=>{
 const c=getConnectorCatalog({});assert.equal(c.find(x=>x.id==="csv").status,"available");assert.equal(c.find(x=>x.id==="excel").status,"available");
});
test("reports internal Neon status without exposing its connection string",()=>{
 const c=getConnectorCatalog({DATABASE_URL:"postgres://private-secret"});const neon=c.find(x=>x.id==="neon");assert.equal(neon.status,"connected");assert.equal(JSON.stringify(neon).includes("private-secret"),false);
});
test("enables PostgreSQL only when a server-side source URL is configured",()=>{
 assert.equal(getConnectorCatalog({}).find(x=>x.id==="postgresql").status,"requires_server_configuration");
 assert.equal(getConnectorCatalog({SOURCE_DATABASE_URL:"postgres://secret"}).find(x=>x.id==="postgresql").status,"configured");
});
test("clearly marks unimplemented providers instead of implying they work",()=>{
 const c=getConnectorCatalog({});for(const id of ["mysql","snowflake","google-sheets","s3"]){const p=c.find(x=>x.id===id);assert.equal(p.implemented,false);assert.equal(p.status,"unavailable");}
});

test("PostgreSQL remains configured separately from its scheduler",()=>{
 const p=getConnectorCatalog({SOURCE_DATABASE_URL:"postgres://source"}).find(x=>x.id==="postgresql");
 assert.equal(p.status,"configured");assert.equal(p.refresh,"daily-opt-in");
});
