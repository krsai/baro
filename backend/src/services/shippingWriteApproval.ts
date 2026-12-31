import {shipmentSource} from './orderShipments';
import {resolveSrDocuments,bindSrDocuments} from './srDocuments';
import {createHash} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {freightForwarder,validateFreightJob,saveFreight} from './freightOperations';
import {prepareTransportJobInput} from './freightJobs';
import {validateShippingRequestWrite,submitShippingRequest,actOnShippingRequest} from './shippingRequests';
import {transportSnapshot} from './transportExchange';
import {canDraftApprovalPolicy} from './approvalDrafterScope';

const canonical=(value:any):any=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'&&!(value instanceof Date)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,canonical(value[key])])):value;
const digest=(value:any)=>createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');
const fail=(message:string,status=409):never=>{throw createHttpError(status,message);};
const transaction=(tx:any)=>new Proxy(tx,{get(target,key){return key==='$transaction'?async(run:any)=>run(tx):target[key];}});

// Operational writers remain independent. Header creation/editing cannot bypass
// a configured approval line through an internal service call either.
export async function assertShippingWriteApproval(tx:any,orgId:number,actorId:number,operation:string,input:any,id?:string){
 const [ready]=await tx.$queryRawUnsafe("SELECT to_regprocedure('baro_shipping_write_approval_ready()') IS NOT NULL AS ready");
 if(!ready?.ready)return;
 const [receipt]=await tx.$queryRawUnsafe('SELECT id FROM "ChangeApprovalRequest" WHERE id=current_setting(\'baro.change_request_id\',true) AND "orgId"=$1 AND menu=\'SHIPPING\' AND operation=$2 AND status=\'APPROVED\' AND "requestedByEmployeeId"=$3 AND "sourceId"=$4 AND ($2=\'CREATE\' OR "sourceVersion"=$5) AND "decidedByEmployeeId"::text=current_setting(\'baro.change_approver\',true)',orgId,operation,actorId,id||input.clientKey,input.version??null);
 if(receipt)return;
 const [setting]=await tx.$queryRawUnsafe("SELECT baro_approval_effective($1::integer,'SHIPPING'::text,$2::text) AS policy",orgId,operation);
 const actor=await tx.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE'}});
 if(setting?.policy&&!await canDraftApprovalPolicy(tx,orgId,actor,setting.policy))fail('EXPENSE_DRAFTER_NOT_ALLOWED');
 if(!setting?.policy?.stages?.length)return;
 fail('SHIPPING_APPROVAL_REQUIRED');
}

export async function shippingWriteSource(db:any,orgId:number,actorId:number,input:any,lock=false){
 const create=input.operation==='CREATE',entry=input.payload?.entry,raw=input.payload?.input;
 if(!['CREATE','UPDATE'].includes(input.operation)||!['CUSTOMER','FORWARDER'].includes(entry)||!raw||typeof raw!=='object'||Array.isArray(raw))fail('CHANGE_INVALID_SOURCE');
 if(input.sourceKind!==(create?'shippingDraft':'shipping'))fail('CHANGE_INVALID_SOURCE');
 if(lock)await db.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
 let previous:any=null;
 if(!create){
  [previous]=await db.$queryRawUnsafe('SELECT * FROM "FreightJob" WHERE id=$1 AND ("orgId"=$2 OR "requesterOrgId"=$2) AND baro_shipping_active(id)'+(lock?' FOR UPDATE':''),input.sourceId,orgId);
  if(!previous)fail('SHIPPING_NOT_FOUND',404);
  if(raw.version!==previous.version)fail('CHANGE_SOURCE_CHANGED');
 }
 const data={...raw.data};
 for(const role of ['shipper','consignee','notify'])if(data[role+'Party'])data[role]=['name','address','contactName','phone','email'].map(key=>data[role+'Party'][key]).filter(Boolean).join('\n');
 let value:any,write:any;
 if(entry==='FORWARDER'){
  await freightForwarder(db,orgId,actorId);
  if(previous&&previous.orgId!==orgId)fail('SHIPPING_ACCESS_DENIED',403);
  write=prepareTransportJobInput({...raw,data},previous);
  if(!create)write.clientKey=digest({id:input.sourceId,version:previous.version,input:raw});
  value=await validateFreightJob(db,orgId,actorId,write,previous);
 }else{
  write={mode:raw.mode,data,...(create?{clientKey:raw.clientKey,forwarderOrgId:raw.forwarderOrgId}:{})};
  value=await validateShippingRequestWrite(db,orgId,actorId,write,previous);
 }
 if(create){
  if(typeof raw.clientKey!=='string'||!/^[-\w]{8,80}$/.test(raw.clientKey)||raw.clientKey!==input.sourceId)fail('INVALID_TRANSACTION_KEY');
  const key=entry==='CUSTOMER'?`shipping:${orgId}:${raw.clientKey}`:raw.clientKey;
  const target=entry==='CUSTOMER'?raw.forwarderOrgId:orgId;
  if((await db.$queryRawUnsafe('SELECT id FROM "FreightJob" WHERE "orgId"=$1 AND "clientKey"=$2',target,key)).length)fail('CHANGE_SOURCE_CHANGED');
 }
 if(!create&&input.payload.srDocuments!==undefined)fail('SR_DOCUMENT_INVALID');
 const docs=await resolveSrDocuments(db,orgId,actorId,entry==='CUSTOMER'?raw.forwarderOrgId:orgId,input.payload.srDocuments,input.id,lock);
 const sr=docs.length?{srDocuments:docs}:{};
 const outbound=create&&entry==='CUSTOMER'&&raw.clientKey.startsWith('out_')?await shipmentSource(db,orgId,actorId,raw.clientKey,lock):undefined;
 const proposed=transportSnapshot({...previous,...value,data:value.data});
 return {menu:'SHIPPING',operation:input.operation,kind:input.sourceKind,id:input.sourceId,version:previous?.version??null,
  revision:digest(previous||{entry,input:raw,...sr,...(outbound?{outbound}:{})}),snapshot:{...sr,...(previous?{shipping:{id:previous.id,number:previous.number,version:previous.version,...transportSnapshot(previous)}}:{}),proposedShipping:{id:previous?.id??null,number:previous?.number??'',...proposed}},items:[],write,entry};
}

export async function applyShippingWrite(tx:any,orgId:number,actorId:number,row:any,source:any){
 const db=transaction(tx);
 if(row.operation==='CREATE'){
  const job=source.entry==='FORWARDER'?await saveFreight(db,orgId,actorId,'jobs',source.write,undefined,true):await submitShippingRequest(db,orgId,actorId,source.write);
  if(source.snapshot.srDocuments)return bindSrDocuments(tx,orgId,actorId,job,source.snapshot.srDocuments);
  return job;
 }
 if(source.entry==='FORWARDER')return saveFreight(db,orgId,actorId,'jobs',source.write,row.operation==='UPDATE'?row.sourceId:undefined,true);

 return actOnShippingRequest(db,orgId,actorId,row.sourceId,{action:'EDIT',version:row.sourceVersion,mode:source.write.mode,data:source.write.data});
}

// Compatibility endpoints submit through the same request API as the editor.
export async function submitShippingWrite(db:any,orgId:number,actorId:number,entry:string,body:any,id?:string){
 const {approval,...input}=body||{};
 if(!input.clientKey&&!id)fail('INVALID_TRANSACTION_KEY');
 const operation=id?'UPDATE':'CREATE',payload={entry,input};
 const clientKey=approval?.clientKey||digest({orgId,actorId,operation,id,payload});
 const {requestChangeApproval}=await import('./changeApprovals.js');
 const result:any=await requestChangeApproval(db,orgId,actorId,{menu:'SHIPPING',operation,sourceKind:id?'shipping':'shippingDraft',sourceId:id||input.clientKey,version:id?input.version:undefined,clientKey,reason:approval?.reason||'',selection:approval?.selection||{},payload});
 return result.status==='APPROVED'?result.result:{approvalPending:true,approvalId:result.id,status:result.status};
}
