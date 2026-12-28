import {validateApprovalReason} from './approvalReason';
import {approvalParticipant} from './approvalParticipation';
import {approvalCandidateDb} from './approvalParticipation';
import {companyRoleFeatures} from '../utils/companyRoleAccess';
import {hasApprovalRole,approvalPolicyDrafterFields,canDraftApprovalPolicy} from './approvalDrafterScope';
import {employeeLeaveBalance,grantEmployeeLeave} from '../employees/employeeLeave';
import {createHash} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {retryEditTransaction} from '../utils/editRevision';
import {normalizeEmployeePayTypePolicy,isPolicyWorkday} from '../employees/employeePayTypePolicy';
import {resolveEmployeeEffectivePayType} from '../employees/employeeCompensation';
import {employmentDateKey} from '../employees/salaryTenure';
import {effectiveApprovalDefault,localApprovalMode} from './approvalDefaults';
import {validateApprovalRules} from './approvalRules';
import {toDateKeyInTimeZone} from '../utils/atTrainingMonthKey';
import {attachmentPath} from './evidenceStorage';

export const WORK_TIME_KINDS=['OVERTIME','SPECIAL','ANNUAL','ANNUAL_AM','ANNUAL_PM','PAID','UNPAID','BUSINESS_TRIP','SICK'];
export const LEAVE_POLICY_VERSION='20261129';
export const leaveToday=(now=new Date())=>toDateKeyInTimeZone(now,'Asia/Ho_Chi_Minh')!;
const roles=['ADMIN','OPERATOR','ACCOUNTANT','WORKER'];
const fail=(code:string,status=400):never=>{throw createHttpError(status,code);};
const key=(orgId:number,operation='CREATE')=>operation==='CREATE'?`WORK_TIME_POLICY:${orgId}`:`APPROVAL_POLICY:WORK_TIME:${operation}:${orgId}`;
const inputOperation=(input:any)=>input.operation||(input.cancelsRequestId?'DELETE':'CREATE');
const leaveKinds=new Set(['ANNUAL','ANNUAL_AM','ANNUAL_PM','SICK','PAID','UNPAID']);
export const startedLeave=(row:{kind:string;startDate:string}|null|undefined,today=leaveToday())=>
 Boolean(row&&leaveKinds.has(row.kind)&&row.startDate<=today);
const lateAnnual=(kind:string,startDate:string,today:string)=>['ANNUAL','ANNUAL_AM','ANNUAL_PM'].includes(kind)&&startDate<=today;
const validDate=(v:any)=>typeof v==='string'&&/^20\d{2}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const reason=(v:any)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=1000;
const clock=(v:any)=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v)?Number(v.slice(0,2))*60+Number(v.slice(3)):NaN;
export const workTimeInclude={employee:{select:{id:true,name:true,employeeNo:true}},drafter:{select:{id:true,name:true}},days:{orderBy:{workDate:'asc'}},steps:{orderBy:{position:'asc'},include:{employee:{select:{id:true,name:true}}}},decisions:{orderBy:{position:'asc'}}};
export async function workTimeActor(db:any,orgId:number,actorId:number){
 if(!Number.isSafeInteger(actorId)||!Number.isSafeInteger(orgId))fail('WORK_TIME_ACCESS_DENIED',403);
 const row=await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',organization:{isActive:true,type:{in:['MANUFACTURER','SERVICE']}}},include:{grade:true,role:true}});
 const policy=await db.systemSetting.findUnique({where:{key:'ROLE_ACCESS_POLICY'}});
 const org=await db.organization.findUnique({where:{id:orgId},select:{type:true}});
 if(!row||!companyRoleFeatures(policy?.value,org?.type,row.orgRole).includes('WORK_TIME'))fail('WORK_TIME_ACCESS_DENIED',403);
 return row;
}
export async function workTimePolicy(db:any,orgId:number,operation='CREATE'){
 if(!['CREATE','UPDATE','DELETE'].includes(operation))fail('WORK_TIME_INVALID_INPUT');
 const row=await db.systemSetting.findUnique({where:{key:key(orgId,operation)}});
 const policy=await effectiveApprovalDefault(db,orgId,'WORK_TIME',operation)||row?.value||{revision:0,drafterRoles:roles,approverIds:[]};
 return {...policy,proxyRoles:roles};
}
export async function saveWorkTimePolicy(db:any,orgId:number,actorId:number,input:any){
 return retryEditTransaction(db,async(tx:any)=>saveWorkTimePolicyInTransaction(tx,orgId,actorId,input));
}
export async function saveWorkTimePolicyInTransaction(tx:any,orgId:number,actorId:number,input:any,operation='CREATE'){
  await tx.$queryRawUnsafe("SELECT set_config('baro.work_time_actor',$1,true)",String(actorId));
  await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
  const actor=await workTimeActor(tx,orgId,actorId);if(actor.orgRole!=='ADMIN')fail('WORK_TIME_ACCESS_DENIED',403);
  const current=await workTimePolicy(tx,orgId,operation);if(!Number.isInteger(input?.revision)||input.revision!==current.revision){
   const receipt=await tx.systemSetting.findUnique({where:{key:key(orgId,operation)+':REV:'+current.revision}});
   if(input?.revision+1===current.revision&&receipt?.value?.actorId===actorId&&['drafterRoles','drafterScope','proxyRoles','approverIds','stages'].every(k=>JSON.stringify(input[k])===JSON.stringify(current[k])))return current;
   fail('WORK_TIME_POLICY_CHANGED',409);
  }
  input={...input,proxyRoles:roles};
  const drafterFields=await approvalPolicyDrafterFields(tx,orgId,input,current,roles);input={...input,...drafterFields};
  if(current.synchronized&&Array.isArray(input.stages)){
   if(!Array.isArray(input.drafterRoles)||!input.drafterRoles.length||input.drafterRoles.some((r:any)=>!roles.includes(r))||!Array.isArray(input.proxyRoles)||input.proxyRoles.some((r:any)=>!roles.includes(r)))fail('WORK_TIME_INVALID_POLICY');
   const rules=await validateApprovalRules(tx,orgId,[{id:'shared',name:'Shared',drafterRole:'ALL',stages:input.stages}],{key:'WORK_TIME',menuPath:null,hasAmount:false,enabled:true});
   const value={version:2,revision:current.revision+1,...drafterFields,proxyRoles:input.proxyRoles,stages:rules[0]!.stages};
   await tx.systemSetting.create({data:{key:key(orgId,operation)+':REV:'+value.revision,value:{before:current,after:value,actorId},updatedByEmployeeId:actorId}});
   await tx.systemSetting.upsert({where:{key:key(orgId,operation)},create:{key:key(orgId,operation),value,updatedByEmployeeId:actorId},update:{value,updatedByEmployeeId:actorId}});
   await localApprovalMode(tx,orgId,'WORK_TIME',operation,actorId);return value;
  }
  if(!Array.isArray(input.drafterRoles)||!input.drafterRoles.length||input.drafterRoles.some((r:any)=>!roles.includes(r))||!Array.isArray(input.proxyRoles)||input.proxyRoles.some((r:any)=>!roles.includes(r))||!Array.isArray(input.approverIds)||input.approverIds.length>10||new Set(input.approverIds).size!==input.approverIds.length||input.approverIds.some((id:any)=>!Number.isSafeInteger(id)))fail('WORK_TIME_INVALID_POLICY');
  const people=await tx.employee.count({where:{orgId,id:{in:input.approverIds},status:'ACTIVE',orgRole:{in:['ADMIN','OPERATOR','ACCOUNTANT']}}});if(people!==input.approverIds.length)fail('WORK_TIME_INVALID_POLICY');
  const value={revision:current.revision+1,...drafterFields,drafterRoles:[...new Set(input.drafterRoles)],proxyRoles:[...new Set(input.proxyRoles)],approverIds:input.approverIds};
  await tx.systemSetting.create({data:{key:key(orgId,operation)+':REV:'+value.revision,value:{before:current,after:value,actorId,at:new Date().toISOString()},updatedByEmployeeId:actorId}});
  await tx.systemSetting.upsert({where:{key:key(orgId,operation)},create:{key:key(orgId,operation),value,updatedByEmployeeId:actorId},update:{value,updatedByEmployeeId:actorId}});await localApprovalMode(tx,orgId,'WORK_TIME',operation,actorId);return value;
}
export async function workTimeAnnualBalance(db:any,orgId:number,employeeId:number,year:string){
 return (await employeeLeaveBalance(db,orgId,employeeId,Number(year))).remaining;
}
async function checkAnnualBalance(tx:any,orgId:number,employeeId:number,days:any[],allowShortage=false,creditDays:any[]=[]){
 let shortage=false;
 for(const year of new Set<string>(days.map(d=>d.workDate.slice(0,4)))){
  const balance=await employeeLeaveBalance(tx,orgId,employeeId,Number(year));
  const legacy=new Set(balance.leaves.filter((d:any)=>d.kind==='ANNUAL'&&d.counted).map((d:any)=>d.leaveDate));
  const replaced=new Set(balance.automaticLeave.map(d=>d.workDate));
  const incremental=days.filter(d=>d.workDate.startsWith(year+'-')&&!legacy.has(d.workDate)).reduce((sum,d)=>sum+Number(d.portion)-(replaced.has(d.workDate)?0.5:0),0);
  const credit=creditDays.filter(d=>d.workDate.startsWith(year+'-')&&!legacy.has(d.workDate)).reduce((sum,d)=>sum+Number(d.portion),0);
  if(incremental>0&&balance.remaining+credit<incremental){shortage=true;if(!allowShortage)fail('WORK_TIME_LEAVE_BALANCE',409);}
 }
 return shortage;
}
async function sourceDays(tx:any,orgId:number,employee:any,input:any){
 if(!WORK_TIME_KINDS.includes(input.kind)||!validDate(input.startDate)||!validDate(input.endDate)||input.startDate>input.endDate||Date.parse(input.endDate)-Date.parse(input.startDate)>366*86400000||(input.reason!==undefined&&(typeof input.reason!=='string'||input.reason.length>1000)))fail('WORK_TIME_INVALID_INPUT');
 const extra=['OVERTIME','SPECIAL'].includes(input.kind),half=['ANNUAL_AM','ANNUAL_PM'].includes(input.kind);
 let requestedMinutes:number|null=null;
 if(extra){const start=clock(input.startTime),end=clock(input.endTime);if(end!==0&&end<start)fail('WORK_TIME_SPLIT_DAY');requestedMinutes=(end-start+1440)%1440;if(input.startDate!==input.endDate||!Number.isFinite(requestedMinutes)||requestedMinutes<=0||requestedMinutes>1440)fail('WORK_TIME_INVALID_INPUT');}
 if(half&&input.startDate!==input.endDate)fail('WORK_TIME_INVALID_INPUT');
 const payType=resolveEmployeeEffectivePayType(employee),saved=await tx.employeePayTypePolicy.findFirst({where:{orgId,payType}}),policy=normalizeEmployeePayTypePolicy(saved,payType);
 const previousDate=new Date(Date.parse(input.startDate+'T00:00:00Z')-86400000).toISOString().slice(0,10);
 const holidays=await tx.organizationHoliday.findMany({where:{orgId,holidayDate:{gte:previousDate,lte:input.endDate}},select:{holidayDate:true}}),holidaySet=new Set(holidays.map((d:any)=>d.holidayDate));
 const days:any[]=[];
 for(let d=new Date(input.startDate+'T00:00:00Z');d.toISOString().slice(0,10)<=input.endDate;d.setUTCDate(d.getUTCDate()+1)){
  const workDate=d.toISOString().slice(0,10),regular=isPolicyWorkday(workDate,policy)&&!holidaySet.has(workDate);
  if(employmentDateKey(employee.joinedAt)&&workDate<employmentDateKey(employee.joinedAt)||employmentDateKey(employee.leftAt)&&workDate>employmentDateKey(employee.leftAt))fail('WORK_TIME_OUTSIDE_EMPLOYMENT');
  if(extra){
   if((input.kind==='OVERTIME')!==regular)fail('WORK_TIME_WRONG_DAY');
   const begin=clock(input.startTime),finish=begin+requestedMinutes!,shiftLength=(clock(policy.standardClockOut)-clock(policy.standardClockIn)+1440)%1440||1440;
   for(const offset of [-1,0]){
    const shiftDate=new Date(d.getTime()+offset*86400000).toISOString().slice(0,10);
    if(!isPolicyWorkday(shiftDate,policy)||holidaySet.has(shiftDate))continue;
    const shiftBegin=offset*1440+clock(policy.standardClockIn);
    if(begin<shiftBegin+shiftLength&&finish>shiftBegin)fail('WORK_TIME_OVERLAPS_SHIFT');
   }
  }
  else if(!regular&&input.kind!=='BUSINESS_TRIP')continue;
  days.push({workDate,portion:extra?0:half?0.5:1});
 }
 if(!days.length)fail('WORK_TIME_NO_WORKDAYS');return {days,requestedMinutes,calendarSnapshot:policy};
}
async function noOverlap(tx:any,orgId:number,employeeId:number,kind:string,days:any[],excludeId?:string|string[]){
 const existing=await tx.workTimeDay.findMany({where:{orgId,workDate:{in:days.map(d=>d.workDate)},request:{employeeId,status:{in:['PENDING','APPROVED']},cancelsRequestId:null,...(excludeId?{id:Array.isArray(excludeId)?{notIn:excludeId}:{not:excludeId}}:{})}},include:{request:{select:{kind:true}}}});
 for(const day of days)for(const other of existing.filter((d:any)=>d.workDate===day.workDate)){
  const extras=['OVERTIME','SPECIAL'];if(extras.includes(kind)&&extras.includes(other.request.kind)||!extras.includes(kind)&&!extras.includes(other.request.kind)&&!(kind==='ANNUAL_AM'&&other.request.kind==='ANNUAL_PM'||kind==='ANNUAL_PM'&&other.request.kind==='ANNUAL_AM')||(!extras.includes(kind)&&day.portion===1&&extras.includes(other.request.kind))||(extras.includes(kind)&&Number(other.portion)===1))fail('WORK_TIME_OVERLAP',409);
 }
}
export async function submitWorkTimeRequest(db:any,orgId:number,actorId:number,input:any,now=new Date()){
 if(typeof input?.clientKey!=='string'||!/^[-\w]{8,80}$/.test(input.clientKey))fail('WORK_TIME_INVALID_INPUT');
 if(input.reason!==undefined&&(typeof input.reason!=='string'||input.reason.length>1000))fail('WORK_TIME_INVALID_INPUT');
 const operation=inputOperation(input);
 if(!['CREATE','UPDATE','DELETE'].includes(operation)||operation==='CREATE'&&(input.sourceRequestId||input.cancelsRequestId)||operation==='UPDATE'&&input.cancelsRequestId)fail('WORK_TIME_INVALID_INPUT');
 if(input.operation&&operation!=='CREATE'&&(!Number.isSafeInteger(input.sourceRevision)||input.sourceRevision<0||typeof input.sourceRequestId!=='string'))fail('WORK_TIME_INVALID_INPUT');
 const hash=createHash('sha256').update(JSON.stringify({policyRevision:input.policyRevision,employeeId:input.employeeId,kind:input.kind,startDate:input.startDate,endDate:input.endDate,startTime:input.startTime||null,endTime:input.endTime||null,reason:input.reason,cancelsRequestId:input.cancelsRequestId||null,...(input.operation||input.sourceRequestId?{operation,sourceRequestId:input.sourceRequestId||null,sourceRevision:input.sourceRevision}:{}),...(input.medicalCertificate||input.attachmentIds?.length||input.reviewerId?{medicalCertificate:input.medicalCertificate||null,attachmentIds:input.attachmentIds||[],reviewerId:input.reviewerId||null}:{})})).digest('hex');
 return retryEditTransaction(db,async(tx:any)=>{
  tx=approvalCandidateDb(tx);
  await tx.$queryRawUnsafe("SELECT set_config('baro.work_time_actor',$1,true)",String(actorId));
  await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);const actor=await workTimeActor(tx,orgId,actorId);
  const previous=await tx.workTimeRequest.findUnique({where:{orgId_clientKey:{orgId,clientKey:input.clientKey}}});if(previous){if(previous.drafterId!==actorId||previous.requestHash!==hash)fail('WORK_TIME_RETRY_CONFLICT',409);return readWorkTimeRequest(tx,orgId,actorId,previous.id);}
  const config=await workTimePolicy(tx,orgId,operation);if(input.policyRevision!==config.revision)fail('WORK_TIME_POLICY_CHANGED',409);
  if(input.employeeId===actorId?!await canDraftApprovalPolicy(tx,orgId,actor,config):!roles.includes(actor.orgRole))fail('WORK_TIME_ACCESS_DENIED',403);
  const employee=await tx.employee.findFirst({where:{id:input.employeeId,orgId,status:{notIn:['PENDING','REJECTED']}},include:{role:true}});if(!employee)fail('WORK_TIME_INVALID_INPUT');
  if(operation!=='DELETE'&&employee.status!=='ACTIVE')fail('WORK_TIME_INVALID_INPUT');
  let original:any=null;
  if(operation!=='CREATE'){
   original=await tx.workTimeRequest.findFirst({where:{id:input.sourceRequestId||input.cancelsRequestId,orgId,employeeId:employee.id,cancelsRequestId:null,status:{in:operation==='UPDATE'?['PENDING','APPROVED']:['PENDING','APPROVED','REJECTED','WITHDRAWN']}},include:{days:true}});
   if(!original||input.sourceRevision!==undefined&&input.sourceRevision!==original.revision||await tx.workTimeRequest.findFirst({where:{orgId,status:'PENDING',OR:[{cancelsRequestId:original.id},{policy:{path:['sourceRequestId'],equals:original.id}}]}}))fail('WORK_TIME_SOURCE_CHANGED',409);
   await readWorkTimeRequest(tx,orgId,actorId,original.id,true);
   const today=leaveToday(now);
   if(actor.orgRole!=='ADMIN'&&(startedLeave(original,today)||operation==='UPDATE'&&startedLeave(input,today)))
    fail('WORK_TIME_LEAVE_ADMIN_ONLY',403);
  }
  const deleting=operation==='DELETE';
  const source:any=deleting?{...original,reason:input.reason||'',days:[],requestedMinutes:original.requestedMinutes}:{...input,reason:input.reason||'',...await sourceDays(tx,orgId,employee,input)};
  const lateApplication=!deleting&&lateAnnual(source.kind,source.startDate,leaveToday(now));
  let medicalCertificate:any=null,attachments:any[]=[];
  if(!deleting&&source.kind==='SICK'){
   const c=input.medicalCertificate,ids=input.attachmentIds;
   if(!c||typeof c.patientName!=='string'||c.patientName.trim().normalize('NFC')!==employee.name.trim().normalize('NFC')||!reason(c.hospital)||!validDate(c.issuedDate)||c.issuedDate>leaveToday(now)||c.confirmed!==true||!Array.isArray(ids)||!ids.length||ids.length>50||ids.some((id:any)=>typeof id!=='string'||!/^[-\w]{8,80}$/.test(id))||new Set(ids).size!==ids.length)fail('WORK_TIME_CERTIFICATE_REQUIRED');
   const retained=original?.kind==='SICK'?await tx.evidenceAttachmentLink.findMany({where:{orgId,workTimeRequestId:original.id},select:{attachmentId:true}}):[];
   attachments=await tx.evidenceAttachment.findMany({where:{id:{in:ids},orgId,OR:[{createdByEmployeeId:actorId},{id:{in:retained.map((link:any)=>link.attachmentId)}}],purpose:'SICK_LEAVE',status:'READY'}});
   if(attachments.length!==ids.length)fail('WORK_TIME_CERTIFICATE_REQUIRED');
   medicalCertificate={patientName:c.patientName.trim(),hospital:c.hospital.trim(),issuedDate:c.issuedDate,confirmed:true};
  }
  if(!deleting)await noOverlap(tx,orgId,employee.id,input.kind,source.days,original?.id);
  let people=await tx.employee.findMany({where:{orgId,id:{in:config.approverIds},status:'ACTIVE',orgRole:{in:['ADMIN','OPERATOR','ACCOUNTANT']}}});
  if(people.length!==config.approverIds.length)fail('WORK_TIME_APPROVERS_REQUIRED');
  if(config.approverIds.includes(actorId)||config.approverIds.includes(employee.id))fail('WORK_TIME_SELF_APPROVAL');
  const approverIds=[...config.approverIds];
  const credit=original?.status==='APPROVED'&&original.kind.startsWith('ANNUAL')?original.days:[];
  const shortage=!deleting&&source.kind.startsWith('ANNUAL')&&await checkAnnualBalance(tx,orgId,employee.id,source.days,true,credit);
  if(config.approverIds.length&&shortage&&!people.some((p:any)=>p.orgRole==='ADMIN')){
   const admins=await tx.employee.findMany({where:{orgId,status:'ACTIVE',orgRole:'ADMIN',id:{notIn:[actorId,employee.id]}},orderBy:{id:'asc'}});
   const admin=admins.find((p:any)=>p.id===input.reviewerId)||(input.reviewerId==null&&admins.length===1?admins[0]:null);
   if(!admin)fail('WORK_TIME_ADMIN_REQUIRED',409);
   approverIds.push(admin.id);people=[...people,admin];
  }
  validateApprovalReason(actorId,approverIds,input.reason);
  const noApprovalRequired=!approverIds.length;
  if(noApprovalRequired&&config.revision<=0)fail('WORK_TIME_APPROVERS_REQUIRED');
  const row=await tx.workTimeRequest.create({data:{createdAt:now,orgId,employeeId:employee.id,drafterId:actorId,kind:source.kind,startDate:source.startDate,endDate:source.endDate,startTime:['OVERTIME','SPECIAL'].includes(source.kind)?source.startTime:null,endTime:['OVERTIME','SPECIAL'].includes(source.kind)?source.endTime:null,requestedMinutes:source.requestedMinutes,reason:source.reason.trim(),...(noApprovalRequired?{status:'APPROVED',approvedMinutes:source.requestedMinutes,decidedAt:now}:{}),policy:{...config,noApprovalRequired,approverIds,baseApproverIds:config.approverIds,leavePolicyVersion:LEAVE_POLICY_VERSION,shortageRequested:!!shortage,medicalCertificate,drafterRole:actor.orgRole,calendarSnapshot:source.calendarSnapshot||null,requestedDays:source.days,operation,lateApplication,lateWarningCode:lateApplication?'LATE_ANNUAL_LEAVE':null,...(original?{sourceRequestId:original.id,sourceRevision:original.revision,sourceSnapshot:JSON.parse(JSON.stringify({...original,policy:undefined,medicalCertificate:original.policy?.medicalCertificate,days:original.days.map((d:any)=>({...d,portion:Number(d.portion)}))}))}:{})},clientKey:input.clientKey,requestHash:hash,cancelsRequestId:deleting?original.id:null}});
  for(const file of attachments)await tx.evidenceAttachmentLink.create({data:{id:`${file.id}:WorkTimeRequest:${row.id}`,orgId,attachmentId:file.id,workTimeRequestId:row.id}});
  if(source.days.length)await tx.workTimeDay.createMany({data:source.days.map((d:any)=>({...d,orgId,requestId:row.id}))});
  await tx.workTimeStep.createMany({data:approverIds.map((id:number,position:number)=>({orgId,requestId:row.id,employeeId:id,position:position+1,role:people.find((p:any)=>p.id===id).orgRole}))});
  if(noApprovalRequired&&original)await tx.workTimeRequest.update({where:{id:original.id},data:{status:'CANCELLED',revision:{increment:1}}});
  return readWorkTimeRequest(tx,orgId,actorId,row.id);
 },60000);
}
export async function readWorkTimeRequest(db:any,orgId:number,actorId:number,id:string,management=false){
 const actor=await workTimeActor(db,orgId,actorId);const row=await db.workTimeRequest.findFirst({where:{id,orgId},include:workTimeInclude});
 if(!row||!(management&&['ADMIN','ACCOUNTANT'].includes(actor.orgRole))&&actor.orgRole!=='ADMIN'&&row.drafterId!==actorId&&row.employeeId!==actorId&&!row.steps.some((s:any)=>s.employeeId===actorId))fail('WORK_TIME_NOT_FOUND',404);
 const today=leaveToday();
 const adminOnly=startedLeave(row,today);
 const canChange=!adminOnly||actor.orgRole==='ADMIN';
 const actionPolicies=await Promise.all(['UPDATE','DELETE'].map(operation=>workTimePolicy(db,orgId,operation)));
 const allowed=await Promise.all(actionPolicies.map(config=>config.revision>0&&(row.employeeId===actorId?canDraftApprovalPolicy(db,orgId,actor,config):roles.includes(actor.orgRole))));
 const pendingChange=await db.workTimeRequest.findFirst({where:{orgId,status:'PENDING',OR:[{cancelsRequestId:row.id},{policy:{path:['sourceRequestId'],equals:row.id}}]},select:{id:true}});
 const next=row.steps.find((s:any)=>!row.decisions.some((d:any)=>d.position===s.position));
 const locked=await db.payrollSnapshot.findMany({where:{orgId,isProvisional:false,month:{gte:row.startDate.slice(0,7),lte:row.endDate.slice(0,7)}},select:{data:true}});
 const files=row.kind==='SICK'?await db.evidenceAttachmentLink.findMany({where:{orgId,workTimeRequestId:row.cancelsRequestId||row.id},include:{attachment:true}}):[];
 // A proposal may cross midnight while waiting for a decision.
 const sourceId=row.policy.sourceRequestId||row.cancelsRequestId;
 let approvalBlocked=false;
 if(sourceId&&row.status==='PENDING'&&next?.position===row.steps.length&&actor.orgRole!=='ADMIN'){
  const source=await db.workTimeRequest.findFirst({where:{id:sourceId,orgId,employeeId:row.employeeId},select:{kind:true,startDate:true}});
  if(adminOnly||startedLeave(source,today)){
   approvalBlocked=row.policy.drafterRole!=='ADMIN'||!await db.employee.findFirst({where:{id:row.drafterId,orgId,status:'ACTIVE',orgRole:'ADMIN'},select:{id:true}});
  }
 }
 return {...row,adminOnly,approvalBlocked,files:files.map((l:any)=>({path:attachmentPath(l.attachment.id,l.attachment.originalFileName),reference:''})),drafter:{...row.drafter,orgRole:row.policy.drafterRole},days:row.days.map((d:any)=>({...d,portion:Number(d.portion)})),canDecide:await approvalParticipant(db,orgId,actorId)&&row.status==='PENDING'&&next?.employeeId===actorId&&next.role===actor.orgRole,canWithdraw:(canChange||!!sourceId)&&row.status==='PENDING'&&row.drafterId===actorId,canEdit:canChange&&allowed[0]&&!pendingChange&&!row.cancelsRequestId&&['PENDING','APPROVED'].includes(row.status),canCancel:canChange&&allowed[1]&&!pendingChange&&!row.cancelsRequestId&&['PENDING','APPROVED','REJECTED','WITHDRAWN'].includes(row.status),payrollLocked:locked.some((snapshot:any)=>Array.isArray(snapshot.data)&&snapshot.data.some((person:any)=>Number(person.workerId)===row.employeeId))};
}
export async function decideWorkTimeRequest(db:any,orgId:number,actorId:number,id:string,input:any){
 if(!['APPROVED','REJECTED','WITHDRAWN'].includes(input?.decision)||input.decision==='REJECTED'&&!reason(input.reason))fail('WORK_TIME_INVALID_INPUT');
 return retryEditTransaction(db,async(tx:any)=>{
  await tx.$queryRawUnsafe("SELECT set_config('baro.work_time_actor',$1,true)",String(actorId));
  await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);const actor=await workTimeActor(tx,orgId,actorId),row=await readWorkTimeRequest(tx,orgId,actorId,id);
  const prior=row.decisions.find((d:any)=>d.actorId===actorId&&d.position===input.revision+1);
  if(prior&&prior.decision===input.decision&&prior.reason===(input.reason?.trim()||null)&&!(prior.position===row.steps.length&&row.requestedMinutes!=null&&!row.cancelsRequestId&&input.decision==='APPROVED'&&Number(input.approvedMinutes)!==row.approvedMinutes))return row;
  if(row.status!=='PENDING'){if(row.status==='WITHDRAWN'&&input.decision==='WITHDRAWN'&&row.drafterId===actorId&&input.revision===row.revision-1)return row;fail('WORK_TIME_SOURCE_CHANGED',409);}
  if(input.revision!==row.revision)fail('WORK_TIME_SOURCE_CHANGED',409);
  if(input.decision==='WITHDRAWN'){if(!row.canWithdraw&&row.adminOnly&&row.drafterId===actorId)fail('WORK_TIME_LEAVE_ADMIN_ONLY',403);if(!row.canWithdraw)fail('WORK_TIME_ACCESS_DENIED',403);await tx.workTimeRequest.update({where:{id},data:{status:'WITHDRAWN',revision:{increment:1},decidedAt:new Date()}});return readWorkTimeRequest(tx,orgId,actorId,id);}
  if(!row.canDecide||actorId===row.drafterId||actorId===row.employeeId)fail('WORK_TIME_ACCESS_DENIED',403);
  if(input.decision==='APPROVED'&&row.approvalBlocked)fail('WORK_TIME_LEAVE_ADMIN_ONLY',403);
  const position=row.decisions.length+1,final=position===row.steps.length;
  let original:any=null;
  if(final&&input.decision==='APPROVED'&&row.policy.sourceRequestId){
   original=await tx.workTimeRequest.findFirst({where:{id:row.policy.sourceRequestId,orgId,employeeId:row.employeeId,revision:row.policy.sourceRevision,status:row.policy.sourceSnapshot.status,cancelsRequestId:null},include:{days:true}});
   if(!original)fail('WORK_TIME_SOURCE_CHANGED',409);
  }
  let approvedMinutes:null|number=null;
  if(final&&input.decision==='APPROVED'&&!row.cancelsRequestId){
   if(row.kind==='SICK'&&input.certificateReviewed!==true)fail('WORK_TIME_CERTIFICATE_REVIEW_REQUIRED');
   if(row.requestedMinutes!=null){approvedMinutes=Number(input.approvedMinutes);if(!Number.isInteger(approvedMinutes)||approvedMinutes<=0||approvedMinutes>row.requestedMinutes)fail('WORK_TIME_INVALID_MINUTES');}
   await noOverlap(tx,orgId,row.employeeId,row.kind,row.days,original?[id,original.id]:id);
   if(row.kind.startsWith('ANNUAL')){
    const credit=original?.status==='APPROVED'&&original.kind.startsWith('ANNUAL')?original.days:[];
    const shortage=await checkAnnualBalance(tx,orgId,row.employeeId,row.days,row.policy.leavePolicyVersion===LEAVE_POLICY_VERSION,credit);
    if(shortage&&actor.orgRole!=='ADMIN'&&!row.decisions.some((d:any)=>d.decision==='APPROVED'&&row.steps.some((s:any)=>s.position===d.position&&s.role==='ADMIN')))fail('WORK_TIME_ADMIN_REQUIRED',409);
   }
  }
  if(final&&input.decision==='APPROVED'&&row.cancelsRequestId&&!original){original=await tx.workTimeRequest.findFirst({where:{id:row.cancelsRequestId,orgId,status:'APPROVED'}});if(!original)fail('WORK_TIME_SOURCE_CHANGED',409);}
  await tx.workTimeDecision.create({data:{orgId,requestId:id,position,actorId,decision:input.decision,reason:input.reason?.trim()||null}});
  await tx.workTimeRequest.update({where:{id},data:{revision:{increment:1},...(input.decision==='REJECTED'||final?{status:input.decision,approvedMinutes,decidedAt:new Date()}:{})}});
  if(final&&input.decision==='APPROVED'&&original)await tx.workTimeRequest.update({where:{id:original.id},data:{status:'CANCELLED',revision:{increment:1}}});
  return readWorkTimeRequest(tx,orgId,actorId,id);
 },60000);
}
export async function approvedWorkTime(db:any,orgId:number,month:string){
 const rows=await db.workTimeDay.findMany({orderBy:[{workDate:'asc'},{requestId:'asc'}],where:{orgId,workDate:{gte:month+'-01',lte:month+'-31'},request:{status:'APPROVED',cancelsRequestId:null}},include:{request:{select:{id:true,employeeId:true,kind:true,approvedMinutes:true}}}});
 return rows.map((d:any)=>({requestId:d.request.id,employeeId:d.request.employeeId,workDate:d.workDate,kind:d.request.kind,approvedMinutes:d.request.approvedMinutes||0,portion:Number(d.portion)}));
}
const workTimeView=(req:any,actor:any)=>{const view=req.query?.view;if(view!==undefined&&!['personal','management','inbox'].includes(view))fail('WORK_TIME_INVALID_INPUT');if(view==='management'&&!['ADMIN','ACCOUNTANT'].includes(actor.orgRole))fail('WORK_TIME_ACCESS_DENIED',403);return view;};
export function registerWorkTimeRoutes(app:any,db:any,gates:any){
 const route=(method:string,path:string,action:any)=>app[method]('/work-time'+path,async(req:any,res:any)=>{
  const ctx=await gates.requireOrgRole(req,res,{allowedRoles:roles,allowSystemAdmin:false});if(!ctx)return;const actorId=gates.actorId();const actor=await workTimeActor(db,ctx.organization.id,actorId);const view=workTimeView(req,actor);if(view==='personal'&&req.query?.employeeId!==undefined&&Number(req.query.employeeId)!==actorId)fail('WORK_TIME_ACCESS_DENIED',403);if(view==='personal'&&req.params?.id&&!await db.workTimeRequest.findFirst({where:{id:req.params.id,orgId:ctx.organization.id,employeeId:actorId},select:{id:true}}))fail('WORK_TIME_NOT_FOUND',404);if(view==='personal'&&req.method==='POST'&&req.body?.employeeId!==undefined&&req.body.employeeId!==actorId)fail('WORK_TIME_ACCESS_DENIED',403);res.json(await action(ctx.organization.id,actorId,req));
 });
 route('get','/catalog',async(orgId:number,actorId:number,req:any)=>{
  const actor=await workTimeActor(db,orgId,actorId),config=await workTimePolicy(db,orgId),canDraft=await canDraftApprovalPolicy(db,orgId,actor,config),proxy=req.query?.view!=='personal'&&roles.includes(actor.orgRole);
  const policies={CREATE:config,UPDATE:await workTimePolicy(db,orgId,'UPDATE'),DELETE:await workTimePolicy(db,orgId,'DELETE')};
  const employees=await db.employee.findMany({where:{orgId,...(req.query?.view==='personal'?{id:actorId}:actor.orgRole==='ADMIN'||proxy?{status:{notIn:['PENDING','REJECTED']}}:{id:actorId})},select:{id:true,name:true,employeeNo:true,orgRole:true,status:true},orderBy:{name:'asc'}});
  const managers=actor.orgRole==='ADMIN'?await db.employee.findMany({where:{orgId,status:'ACTIVE',orgRole:{in:['ADMIN','OPERATOR','ACCOUNTANT']}},select:{id:true,name:true,employeeNo:true,orgRole:true},orderBy:{name:'asc'}}):[];
  const approvers=await db.employee.findMany({where:{orgId,id:{in:[...new Set(Object.values(policies).flatMap(policy=>policy.approverIds))]},status:'ACTIVE'},select:{id:true,name:true,orgRole:true}});
  const reviewers=await approvalCandidateDb(db).employee.findMany({where:{orgId,status:'ACTIVE',orgRole:'ADMIN'},select:{id:true,name:true,orgRole:true},orderBy:{name:'asc'}});
  return {today:leaveToday(),policies,approvalRequired:config.approverIds.length>0,approvalConfigured:config.revision>0,reviewers,actor:{id:actor.id,name:actor.name,orgRole:actor.orgRole},employees,managers,approvers,policy:config,canDraft,canConfigure:actor.orgRole==='ADMIN',canProxy:proxy,canManage:['ADMIN','ACCOUNTANT'].includes(actor.orgRole)};
 });
 route('get','/pending-count',async(orgId:number,actorId:number,req:any)=>{
  if(req.query.view!=='inbox')fail('WORK_TIME_ACCESS_DENIED',403);
  return {total:await db.workTimeRequest.count({where:{orgId,status:'PENDING',steps:{some:{employeeId:actorId}}}})};
 });
 route('get','/requests',async(orgId:number,actorId:number,req:any)=>{
  if(!validDate(req.query.start)||!validDate(req.query.end)||req.query.start>req.query.end)fail('WORK_TIME_INVALID_INPUT');const actor=await workTimeActor(db,orgId,actorId);
  const search=typeof req.query.q==='string'?req.query.q.trim().slice(0,200):'',status=typeof req.query.status==='string'?req.query.status:'';if(status&&!['PENDING','APPROVED','REJECTED','CANCELLED','WITHDRAWN'].includes(status))fail('WORK_TIME_INVALID_INPUT');
  const allPending=req.query.view==='inbox'&&status==='PENDING'&&req.query.allPending==='1';
  const rows=await db.workTimeRequest.findMany({where:{orgId,...(status?{status}:{}),...(search?{AND:[{OR:[{reason:{contains:search,mode:'insensitive'}},{employee:{name:{contains:search,mode:'insensitive'}}},{employee:{employeeNo:{contains:search,mode:'insensitive'}}},{drafter:{name:{contains:search,mode:'insensitive'}}}]}]}:{}),...(allPending?{}:{startDate:{lte:req.query.end},endDate:{gte:req.query.start}}),...(req.query?.view==='personal'?{employeeId:actorId}:req.query?.view==='inbox'?{steps:{some:{employeeId:actorId}}}:req.query?.view==='management'||actor.orgRole==='ADMIN'?{}:{OR:[{employeeId:actorId},{drafterId:actorId},{steps:{some:{employeeId:actorId}}}]})},include:workTimeInclude,orderBy:[{createdAt:'desc'},{id:'desc'}],take:201});
  const warnings=[];
  if(req.query.view==='personal'){
   const dates=await db.attendanceEntry.findMany({where:{orgId,workerId:actorId,managementExcluded:false,workDate:{gte:req.query.start,lte:req.query.end},workedSeconds:{gt:0}},select:{workDate:true}});
   for(const year of new Set<number>(dates.map((d:any)=>Number(d.workDate.slice(0,4))))){
    const balance=await employeeLeaveBalance(db,orgId,actorId,year);
    warnings.push(...balance.automaticLeave.filter(d=>d.workDate>=req.query.start&&d.workDate<=req.query.end));
   }
  }
  return {warnings,rows:rows.slice(0,200).map((r:any)=>({...r,days:r.days.map((d:any)=>({...d,portion:Number(d.portion)}))})),hasMore:rows.length>200};
 });
 route('get','/balance',async(o:number,a:number,r:any)=>{const actor=await workTimeActor(db,o,a),config=await workTimePolicy(db,o),id=Number(r.query.employeeId),year=String(r.query.year);if(!Number.isSafeInteger(id)||!/^20\d{2}$/.test(year))fail('WORK_TIME_INVALID_INPUT');if(id!==a&&actor.orgRole!=='ADMIN'&&!hasApprovalRole(config.proxyRoles,actor.orgRole))fail('WORK_TIME_ACCESS_DENIED',403);if(!await db.employee.findFirst({where:{id,orgId:o}}))fail('WORK_TIME_NOT_FOUND',404);return {remaining:await workTimeAnnualBalance(db,o,id,year)};});
 route('put','/policy',(o:number,a:number,r:any)=>saveWorkTimePolicy(db,o,a,r.body));
 route('get','/leave-balance',async(o:number,a:number,r:any)=>{const actor=await workTimeActor(db,o,a);if(!['ADMIN','ACCOUNTANT'].includes(actor.orgRole))fail('WORK_TIME_ACCESS_DENIED',403);const id=Number(r.query.employeeId),year=Number(r.query.year);if(!Number.isSafeInteger(id)||!Number.isInteger(year)||year<1900||year>2200)fail('WORK_TIME_INVALID_INPUT');return employeeLeaveBalance(db,o,id,year);});
 route('post','/leave-grants',async(o:number,a:number,r:any)=>{const actor=await workTimeActor(db,o,a);if(!['ADMIN','ACCOUNTANT'].includes(actor.orgRole))fail('WORK_TIME_ACCESS_DENIED',403);if(!Number.isInteger(r.body?.expectedGranted))fail('WORK_TIME_INVALID_INPUT');return grantEmployeeLeave(db,o,Number(r.body.employeeId),a,r.body);});
 route('post','/requests',(o:number,a:number,r:any)=>{
  // Historical kinds remain cancellable; annual, half-day and medical leave are newly offered.
  if(!r.body?.cancelsRequestId&&!['ANNUAL','ANNUAL_AM','ANNUAL_PM','SICK'].includes(r.body?.kind))fail('WORK_TIME_INVALID_INPUT');
  return submitWorkTimeRequest(db,o,a,r.body);
 });
 route('get','/requests/:id',async(o:number,a:number,r:any)=>{const row=await readWorkTimeRequest(db,o,a,r.params.id,r.query?.view==='management');if(r.query?.view==='personal'&&row.employeeId!==a)fail('WORK_TIME_NOT_FOUND',404);return r.query?.view==='inbox'?{...row,canEdit:false,canCancel:false,canWithdraw:false}:row;});
 route('post','/requests/:id/decision',(o:number,a:number,r:any)=>decideWorkTimeRequest(db,o,a,r.params.id,r.body));
}
