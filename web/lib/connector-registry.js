const PROVIDERS=[
 {id:"csv",label:"CSV files",kind:"file",implemented:true,refresh:"manual-upload",description:"Upload CSV files from your device."},
 {id:"excel",label:"Excel workbooks",kind:"file",implemented:true,refresh:"manual-upload",description:"Upload XLSX and XLS workbooks."},
 {id:"json",label:"JSON files",kind:"file",implemented:true,refresh:"manual-upload",description:"Upload tabular JSON files."},
 {id:"neon",label:"InsightPeer workspace storage",kind:"database",implemented:true,refresh:"application-managed",description:"Private datasets and versions stored in the configured Neon database."},
 {id:"postgresql",label:"PostgreSQL source",kind:"database",implemented:true,refresh:"daily-opt-in",description:"Read-only PostgreSQL imports with optional daily refresh when the Vercel cron secret is configured."},
 {id:"mysql",label:"MySQL",kind:"database",implemented:false,refresh:"unavailable",description:"Provider adapter not implemented yet."},
 {id:"snowflake",label:"Snowflake",kind:"warehouse",implemented:false,refresh:"unavailable",description:"Provider adapter and credentials are not configured."},
 {id:"google-sheets",label:"Google Sheets",kind:"saas",implemented:false,refresh:"unavailable",description:"OAuth connection and provider adapter are not implemented yet."},
 {id:"s3",label:"Amazon S3",kind:"object-storage",implemented:false,refresh:"unavailable",description:"AWS role/credential configuration and object adapter are not implemented yet."}
];
function getConnectorCatalog(env={}){
 return PROVIDERS.map(p=>{
  let status="unavailable";
  if(p.id==="csv"||p.id==="excel"||p.id==="json")status="available";
  else if(p.id==="neon")status=env.DATABASE_URL?"connected":"not_configured";
  else if(p.id==="postgresql")status=!p.implemented?"unavailable":env.SOURCE_DATABASE_URL?"configured":"requires_server_configuration";
  return {...p,status};
 });
}
module.exports={PROVIDERS,getConnectorCatalog};
