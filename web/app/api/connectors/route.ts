import { NextRequest, NextResponse } from "next/server";
import { Pool } from "pg";
import { auth } from "../../../lib/auth";
import { getDb } from "../../../lib/db";
import { profileDataset } from "../../../lib/profile";
import { getConnectorCatalog } from "../../../lib/connector-registry";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const quoteIdentifier=(value:string)=>'"'+value.replace(/"/g,'""')+'"';

async function requireUser(request:NextRequest){
 const session=await auth.api.getSession({headers:request.headers});
 return session?.user||null;
}
async function isWorkspaceOwner(userId:string){const sql=getDb();const rows=await sql`SELECT id FROM pulse_workspace_memberships WHERE user_id = ${userId} AND role = 'owner' LIMIT 1`;return Boolean(rows[0]?.id);}
async function withSource<T>(work:(client:any)=>Promise<T>):Promise<T>{
 const connectionString=process.env.SOURCE_DATABASE_URL;
 if(!connectionString)throw new Error("PostgreSQL source is not configured. Add SOURCE_DATABASE_URL to the server environment.");
 const pool=new Pool({connectionString,max:1,connectionTimeoutMillis:5000,idleTimeoutMillis:1000,statement_timeout:5000,query_timeout:7000,allowExitOnIdle:true});
 let client:any;
 try{client=await pool.connect();await client.query("BEGIN READ ONLY");const result=await work(client);await client.query("ROLLBACK");return result;}
 catch(error){if(client){try{await client.query("ROLLBACK");}catch{}}throw error;}
 finally{client?.release();await pool.end();}
}
export async function GET(request:NextRequest){
 try{
  if(!process.env.DATABASE_URL||!process.env.BETTER_AUTH_SECRET)return NextResponse.json({error:"Authentication is not configured."},{status:503});
  const user=await requireUser(request);if(!user)return NextResponse.json({error:"Please sign in to view data connectors."},{status:401});
  if(!await isWorkspaceOwner(user.id))return NextResponse.json({error:"Only a workspace owner can inspect configured external data sources."},{status:403});
  const catalog=getConnectorCatalog(process.env);
  if(process.env.SOURCE_DATABASE_URL){
   try{
    const tables=await withSource(async client=>(await client.query("SELECT table_schema, table_name FROM information_schema.tables WHERE table_type='BASE TABLE' AND table_schema NOT IN ('pg_catalog','information_schema') ORDER BY table_schema,table_name LIMIT 200")).rows);
    return NextResponse.json({connectors:catalog,postgresql:{connected:true,tables}});
   }catch{return NextResponse.json({connectors:catalog,postgresql:{connected:false,tables:[],error:"The configured PostgreSQL source could not be reached. Check the server-side connection settings."}});}
  }
  return NextResponse.json({connectors:catalog,postgresql:{connected:false,tables:[],error:"Add SOURCE_DATABASE_URL to enable PostgreSQL imports."}});
 }catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Unable to load connector status."},{status:500});}
}
export async function POST(request:NextRequest){
 try{
  if(!process.env.DATABASE_URL||!process.env.BETTER_AUTH_SECRET)return NextResponse.json({error:"Authentication is not configured."},{status:503});
  const user=await requireUser(request);if(!user)return NextResponse.json({error:"Please sign in to import from a source."},{status:401});
  if(!await isWorkspaceOwner(user.id))return NextResponse.json({error:"Only a workspace owner can import from configured external sources."},{status:403});
  const body=await request.json();const schema=String(body.schema||"public");const table=String(body.table||"");
  if(!/^[a-zA-Z_][a-zA-Z0-9_$]{0,62}$/.test(schema)||!/^[a-zA-Z_][a-zA-Z0-9_$]{0,62}$/.test(table))return NextResponse.json({error:"Choose a valid schema and table from the source catalog."},{status:400});
  const result=await withSource(async client=>{
   const exists=await client.query("SELECT 1 FROM information_schema.tables WHERE table_schema=$1 AND table_name=$2 AND table_type='BASE TABLE' LIMIT 1",[schema,table]);
   if(!exists.rowCount)return null;
   const rows=await client.query("SELECT * FROM "+quoteIdentifier(schema)+"."+quoteIdentifier(table)+" LIMIT 25000");
   return rows.rows;
  });
  if(!result)return NextResponse.json({error:"The selected table was not found."},{status:404});
  if(!result.length)return NextResponse.json({error:"The selected table has no rows."},{status:422});
  const profile=profileDataset(result,schema+"."+table);
  return NextResponse.json({provider:"postgresql",schema,table,records:result,profile,rowCount:result.length,limit:25000,readOnly:true,refreshMode:"manual"});
 }catch(error){return NextResponse.json({error:error instanceof Error?error.message:"Unable to read from the configured source."},{status:500});}
}
