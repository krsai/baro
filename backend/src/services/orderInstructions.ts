import {randomUUID} from 'node:crypto';
import {createHttpError} from '../utils/http';

const types:Record<string,string>={
 pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',
 xls:'application/vnd.ms-excel',xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};
const signatures:Record<string,string>={pdf:'255044462d',jpg:'ffd8ff',jpeg:'ffd8ff',png:'89504e470d0a1a0a',xls:'d0cf11e0a1b11ae1',xlsx:'504b0304'};
export function instructionFile(body:any){
 const name=String(body?.fileName||'').trim(),ext=name.split('.').pop()!.toLowerCase();
 const data=body?.base64;
 if(!name||name.length>200||/[\\/\x00-\x1f]/.test(name)||!Object.hasOwn(types,ext)||typeof data!=='string'||data.length>8*1024*1024)throw createHttpError(400,'INVALID_INSTRUCTION');
 const content=Buffer.from(data,'base64');
 if(content.toString('base64')!==data||!content.subarray(0,8).toString('hex').startsWith(signatures[ext]!))throw createHttpError(400,'INVALID_INSTRUCTION');
 return {name,mime:types[ext],content};
}

export function registerOrderInstructions(app:any,db:any,access:any){
 app.post('/orders/instructions/upload',async(req:any,res:any)=>{
  const scope=await access(req,res);if(!scope)return;
  const {name,mime,content}=instructionFile(req.body),id=randomUUID();
  const status=req.body.analyze===true?'PENDING':'ATTACHED';
  await db.$executeRawUnsafe(`INSERT INTO "OrderInstruction"(id,"orgId","employeeId","fileName",mime,content,status) VALUES($1,$2,$3,$4,$5,$6,$7)`,id,scope.orgId,scope.actor,name,mime,content,status);
  res.json({id,fileName:name,status});
 });
 app.get('/orders/instructions/files',async(req:any,res:any)=>{
  const scope=await access(req,res);if(!scope)return;
  const {orgId,actor}=scope;
  const ids=String(req.query.ids||'').split(',').filter(Boolean).slice(0,50);
  const orderId=Number(req.query.order)||0;
  const rows=await db.$queryRawUnsafe(`SELECT d.id,d."fileName" AS "originalFileName",
    coalesce(baro_document_name(d."orgId",'OrderInstruction',d.id),d."fileName") AS "fileName",d.status,d.result,d."errorCode" FROM "OrderInstruction" d
    WHERE d."orgId"=$1 AND ((d."employeeId"=$2 AND d."workOrderId" IS NULL AND d.id=ANY($3::text[]))
    OR (d."workOrderId"=$4 AND EXISTS(SELECT 1 FROM "WorkOrder" o WHERE o.id=$4 AND $1 IN (o."orgId",o."buyerOrgId",o."sellerOrgId")))) ORDER BY d."createdAt",d.id`,orgId,actor,ids,orderId);
  res.setHeader('Cache-Control','no-store');res.json(rows);
 });
 app.get('/orders/instructions/files/:id',async(req:any,res:any)=>{
  const scope=await access(req,res);if(!scope)return;
  const [file]=await db.$queryRawUnsafe(`SELECT d.content,d.mime FROM "OrderInstruction" d WHERE d."orgId"=$1 AND d.id=$2 AND
    ((d."workOrderId" IS NULL AND d."employeeId"=$3) OR EXISTS(SELECT 1 FROM "WorkOrder" o WHERE o.id=d."workOrderId" AND $1 IN (o."orgId",o."buyerOrgId",o."sellerOrgId")))`,scope.orgId,req.params.id,scope.actor);
  if(!file)throw createHttpError(404,'INSTRUCTION_NOT_FOUND');
  res.setHeader('Cache-Control','no-store');res.json({mime:file.mime,base64:Buffer.from(file.content).toString('base64')});
 });
}

export async function attachInstructions(tx:any,order:any,orgId:number,actor:number|null,ids:unknown,reuse=false){
 if(ids===undefined)return;
 if(!actor||!Array.isArray(ids)||ids.length>50||ids.some(id=>typeof id!=='string'||id.length>64)||!([order.buyerOrgId,order.sellerOrgId,order.orgId].includes(orgId)))throw createHttpError(400,'INVALID_INSTRUCTION');
 if(!ids.length)return;
 const n=await tx.$executeRawUnsafe(`UPDATE "OrderInstruction" SET "workOrderId"=$1,
 status=CASE WHEN status IN ('PENDING','PROCESSING') THEN 'ATTACHED' ELSE status END,"leaseToken"=NULL,"leaseUntil"=NULL
 WHERE "orgId"=$2 AND "employeeId"=$3 AND id=ANY($4::text[]) AND ("workOrderId"=$1 OR ("workOrderId" IS NULL AND NOT $5))`,order.id,orgId,actor,ids,reuse);
 if(n!==ids.length)throw createHttpError(409,'INSTRUCTION_CONFLICT');
}

export async function claimInstruction(tx:any,orgId:number){
 const [row]=await tx.$queryRawUnsafe(`UPDATE "OrderInstruction" SET status='PROCESSING',"leaseToken"=$2,"leaseUntil"=now()+interval '15 minutes'
 WHERE id=(SELECT id FROM "OrderInstruction" WHERE "orgId"=$1 AND "workOrderId" IS NULL AND status='PENDING' ORDER BY "createdAt" FOR UPDATE SKIP LOCKED LIMIT 1)
 RETURNING id,mime,content,"leaseToken"`,orgId,randomUUID());
 return row?{id:'instruction:'+row.id,type:'ORDER_INSTRUCTION',mime:row.mime,base64:Buffer.from(row.content).toString('base64'),leaseToken:row.leaseToken}:null;
}
export function instructionResult(value:any){
 const field=(v:any)=>typeof v==='string'?v.trim().slice(0,150):'';
 if(!Array.isArray(value?.rows)||value.rows.length>500)return null;
 const rows=value.rows.map((r:any)=>({style:field(r?.style),color:field(r?.color),gender:field(r?.gender),size:field(r?.size),quantity:r?.quantity}));
 if(rows.some((r:any)=>!Number.isSafeInteger(r.quantity)||r.quantity<1||r.quantity>99999999))return null;
 const orderNumber=field(value.orderNumber),buyer=field(value.buyer),dueDate=field(value.dueDate);
 return orderNumber||buyer||dueDate||rows.length?{orderNumber,buyer,dueDate,rows}:null;
}
export async function finishInstruction(db:any,id:string,body:any,check:any){
 const [file]=await db.$queryRawUnsafe('SELECT "orgId" FROM "OrderInstruction" WHERE id=$1',id);
 if(!file)throw createHttpError(404,'INSTRUCTION_NOT_FOUND');
 await check(file.orgId);
 const result=body?.errorCode?null:instructionResult(body?.result);
 const n=await db.$executeRawUnsafe(`UPDATE "OrderInstruction" SET status=$3,result=$4::jsonb,"errorCode"=$5,"leaseUntil"=NULL
 WHERE id=$1 AND "leaseToken"=$2 AND status='PROCESSING' AND "leaseUntil">now()`,id,String(body?.leaseToken||''),result?'READY':'FAILED',result?JSON.stringify(result):null,result?null:'INSTRUCTION_FAILED');
 if(!n)throw createHttpError(409,'LOCAL_AI_LEASE_EXPIRED');
 return {ok:true};
}
