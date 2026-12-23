import {createHttpError} from '../utils/http';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
const searchPolicy:{codes:string[],aliases?:Record<string,string[]>}=JSON.parse(readFileSync(join(__dirname,'../../data/shipping-ports-search-scope.json'),'utf8'));
const searchScope=searchPolicy.codes;
const aliasQuery=(value:string)=>value.replace(/[\s,]+/g,'').toLocaleLowerCase('en-US');

// Only terminal names are reusable. Customer viewers read their request
// snapshots, never the forwarder's internal operation/audit JSON.
export async function shippingPortTerminals(db:any,orgId:number,code:unknown){
 if(typeof code!=='string'||! /^[A-Z]{2}[A-Z0-9]{3}$/.test(code))throw createHttpError(400,'SHIPPING_INVALID');
 const rows=await db.$queryRawUnsafe(`WITH records AS (
 SELECT data FROM "FreightJob" WHERE baro_shipping_active(id) AND "orgId"=$1 AND mode='SEA'
 UNION ALL SELECT "requestSnapshot"->'data' FROM "FreightJob" WHERE baro_shipping_active(id) AND "requesterOrgId"=$1 AND "orgId"<>$1 AND mode='SEA'
 UNION ALL SELECT snapshot->'data' FROM "FreightAudit" a JOIN "FreightJob" j ON baro_shipping_active(j.id) AND j.id=a."sourceId" AND j."orgId"=a."orgId"
 CROSS JOIN LATERAL (VALUES (a."before"),(a."after")) history(snapshot)
 WHERE a."orgId"=$1 AND a.entity IN ('jobs','operation-details') AND j.mode='SEA'
 ), names AS (
 SELECT trim(saved.data->'routeLocationDetails'->node->>'label') AS name
 FROM records r CROSS JOIN LATERAL (VALUES (r.data,false),(r.data||coalesce(r.data->'workDetails','{}'::jsonb),true)) saved(data,working)
 CROSS JOIN (VALUES ('originPortCode','ORIGIN_TERMINAL'),('destinationPortCode','DESTINATION_TERMINAL')) nodes(port,node)
 WHERE saved.data->>port=$2 AND (NOT saved.working OR r.data->'workDetails'->'routeLocationDetails'->node->>'label' IS NOT NULL)
 ) SELECT DISTINCT name FROM names WHERE length(name) BETWEEN 1 AND 200 ORDER BY name`,orgId,code);
 const catalog=await db.$queryRawUnsafe('SELECT id,name,data FROM "ShippingPortTerminal" WHERE "orgId"=$1 AND "portCode"=$2 ORDER BY name,id',orgId,code);
 const named=new Set(catalog.map((row:any)=>row.name));
 return {rows:[...catalog,...rows.filter((row:any)=>!named.has(row.name)).map((row:any)=>({name:row.name}))]};
}
export async function searchShippingPorts(db:any,query:unknown){
 if(typeof query!=='string'||query.length>160)throw createHttpError(400,'SHIPPING_INVALID');
 // Literal substring search; user %/_ must not become SQL wildcards.
 const q=query.trim().replace(/[\\%_]/g,'\\$&'),pattern=`%${q}%`;
 const alias=aliasQuery(query.trim()),aliasCodes=alias?Object.entries(searchPolicy.aliases||{}).filter(([,names])=>names.some(name=>aliasQuery(name).includes(alias))).map(([code])=>code):[];
 const rows=await db.$queryRawUnsafe(`SELECT code,country,upper(name) AS name,upper("asciiName") AS "asciiName",subdivision,iata,"sourceVersion" FROM "ShippingPort"
 WHERE "isActive" AND "deletedAt" IS NULL AND code = ANY($4::text[]) AND (code ILIKE $1 OR name ILIKE $1 OR "asciiName" ILIKE $1 OR country ILIKE $1 OR replace(code,' ','') ILIKE $2 OR code = ANY($5::text[]))
 ORDER BY (code=$3) DESC, country,name,code LIMIT 201`,pattern,`%${q.replace(/\s/g,'')}%`,query.trim().replace(/\s/g,'').toUpperCase(),searchScope,aliasCodes);
 return {rows:rows.slice(0,200),hasMore:rows.length>200};
}
export function shippingPortFields(data:any,mode:string){
 if(data.cargoSchemaVersion!==1&&data.routeLocations===undefined)return {};
 const result:any={};
 for(const key of ['originPortCode','destinationPortCode'])if(data[key]!=null&&data[key]!==''){
  if(mode!=='SEA'||typeof data[key]!=='string'||! /^[A-Z]{2}[A-Z0-9]{3}$/.test(data[key]))throw createHttpError(400,'SHIPPING_INVALID');
  result[key]=data[key];
 }
 return result;
}
export async function validateShippingPorts(db:any,data:any,previous:any={}){
 for(const key of ['originPortCode','destinationPortCode'])if(data[key]){
  const rows=await db.$queryRawUnsafe('SELECT code,"isActive","deletedAt" FROM "ShippingPort" WHERE code=$1 FOR SHARE',data[key]);
  if(!rows.length)throw createHttpError(400,'SHIPPING_INVALID');
  if((!rows[0].isActive||rows[0].deletedAt)&&previous?.[key]!==data[key])throw createHttpError(409,'SHIPPING_PORT_UNAVAILABLE');
 }
}
