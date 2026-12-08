import {registerSystemApprovalDefaults} from './systemApprovalDefaults';
import {approvalCandidateDb,requireApprovalParticipationManager,readApprovalParticipation,saveApprovalParticipation} from './approvalParticipation';
import {createHttpError} from '../utils/http';
import {defaultApprovalSettings,validateApprovalSettings} from './expenseApproval';
import {defaultLedgerRegistration,validateLedgerRegistration} from './ledgerRegistration';
import {saveWorkTimePolicyInTransaction,workTimePolicy,workTimeActor} from './workTimeRequests';
import {inventoryApprovalPolicy,saveInventoryApprovalPolicy} from './inventoryApprovalPolicy';
import {effectiveApprovalDefault,localApprovalMode} from './approvalDefaults';
import {saveMaterialRegistrationPolicy,materialRegistrationPolicy} from './materialRegistration';
export const approvalActions=(menu:string)=>menu==='SHIPPING'?['DELETE']:menu==='INVENTORY'?['CREATE','DELETE']:['WORK_TIME','MATERIAL'].includes(menu)?['CREATE']:['EXPENSE','BANK_LEDGER','INVOICE'].includes(menu)?['CREATE','UPDATE','DELETE']:[];
export function approvalActionKey(orgId:number,menu='EXPENSE',operation='CREATE'){
 if(!approvalActions(menu).includes(operation))throw createHttpError(400,'INVALID_APPROVAL_SUBJECT');
 return menu==='WORK_TIME'?`WORK_TIME_POLICY:${orgId}`:menu==='EXPENSE'&&operation==='CREATE'?`EXPENSE_APPROVAL_POLICY:${orgId}`:`APPROVAL_POLICY:${menu}:${operation}:${orgId}`;
}
export async function approvalActionSettings(db:any,orgId:number,menu:string,operation:string){
 const key=approvalActionKey(orgId,menu,operation),stored=await db.systemSetting.findUnique({where:{key}});
 const inherited=await effectiveApprovalDefault(db,orgId,menu,operation);
 if(inherited)return {key,stored,value:inherited,inherited:true};
 if(menu==='MATERIAL')return {key,stored,value:await materialRegistrationPolicy(db,orgId),inherited:false};
 if(menu==='WORK_TIME')return {key,stored,value:await workTimePolicy(db,orgId),inherited:false};
 if(menu==='SHIPPING')return {key,stored,value:await inventoryApprovalPolicy(db,orgId,operation,'SHIPPING'),inherited:false};
 if(menu==='INVENTORY')return {key,stored,value:await inventoryApprovalPolicy(db,orgId,operation),inherited:false};
 if(menu==='BANK_LEDGER'&&operation==='CREATE')return {key,stored,value:stored?.value||await defaultLedgerRegistration(db,orgId),inherited:false};
 const fallback=!stored&&key!==`EXPENSE_APPROVAL_POLICY:${orgId}`?await db.systemSetting.findUnique({where:{key:`EXPENSE_APPROVAL_POLICY:${orgId}`}}):null;
 return {key,stored,value:stored?.value||(fallback?{...fallback.value,revision:0}:null),inherited:!stored&&key!==`EXPENSE_APPROVAL_POLICY:${orgId}`};
}
export async function saveApprovalActionBatch(db:any,orgId:number,actorId:number,changes:any){
 if(!Array.isArray(changes)||!changes.length||changes.length>14)throw createHttpError(400,'INVALID_APPROVAL_SUBJECT');
 if(changes.some(change=>!['EXPENSE','BANK_LEDGER','INVOICE','WORK_TIME','INVENTORY','MATERIAL','SHIPPING'].includes(change?.menu)||!approvalActions(change.menu).includes(change?.operation)))throw createHttpError(400,'INVALID_APPROVAL_SUBJECT');
 const keys=changes.map(change=>approvalActionKey(orgId,change?.menu,change?.operation));
 if(new Set(keys).size!==keys.length)throw createHttpError(400,'INVALID_APPROVAL_SUBJECT');
 return db.$transaction(async(tx:any)=>{
  await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
  if(!await tx.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',orgRole:'ADMIN'}}))throw createHttpError(403,'ACTIVE_EMPLOYEE_REQUIRED');
  // Resolve inherited policies before any write, so order in the batch does
  // not alter validation or the fallback configuration of another change.
  const selected=await Promise.all(changes.map(change=>approvalActionSettings(tx,orgId,change.menu,change.operation)));
  const saved=[];
  for(const [index,change] of changes.entries()){
   if(change.menu==='MATERIAL'){saved.push({menu:change.menu,operation:change.operation,settings:await saveMaterialRegistrationPolicy(tx,orgId,actorId,change.settings)});continue;}
   if(change.menu==='SHIPPING'){saved.push({menu:change.menu,operation:change.operation,settings:await saveInventoryApprovalPolicy(tx,orgId,actorId,change.operation,change.settings,'SHIPPING')});continue;}
   if(change.menu==='INVENTORY'){saved.push({menu:change.menu,operation:change.operation,settings:await saveInventoryApprovalPolicy(tx,orgId,actorId,change.operation,change.settings)});continue;}
   if(change.menu==='WORK_TIME'){saved.push({menu:change.menu,operation:change.operation,settings:await saveWorkTimePolicyInTransaction(tx,orgId,actorId,change.settings)});continue;}
   const revision=change.settings?.revision,current=selected[index]!;
   if(!Number.isSafeInteger(revision)||revision<0||revision!==(current.inherited?current.value.revision:current.stored?.value?.revision||0))throw createHttpError(409,'APPROVAL_SETTINGS_CHANGED');
   const value:any=change.menu==='BANK_LEDGER'&&change.operation==='CREATE'?await validateLedgerRegistration(tx,orgId,change.settings):await validateApprovalSettings(tx,orgId,change.settings);
   value.revision=revision+1;
   for(const field of ['seniorGradeId','leadGradeId'])if(current.value?.[field]!=null)value[field]=current.value[field];
   saved.push({menu:change.menu,operation:change.operation,settings:value,key:current.key});
  }
  for(const row of saved){if(['WORK_TIME','INVENTORY','MATERIAL','SHIPPING'].includes(row.menu))continue;const data={value:row.settings,updatedByEmployeeId:actorId};await tx.systemSetting.upsert({where:{key:row.key},create:{key:row.key,...data},update:data});await localApprovalMode(tx,orgId,row.menu,row.operation,actorId);}
  return saved.map(({key,...row})=>row);
 },{isolationLevel:'Serializable'}).catch((error:any)=>{if(error.code==='P2034')throw createHttpError(409,'APPROVAL_SETTINGS_CHANGED');throw error;});
}
export function registerApprovalActionRoutes(app:any,db:any,gates:any){
 if(gates.requireSystemAdmin)registerSystemApprovalDefaults(app,db,gates);
 const access=async(req:any,res:any,edit=false)=>{
  const ctx=await gates.requireOrgRole(req,res,{allowedRoles:edit?['ADMIN']:['ADMIN','ACCOUNTANT','OPERATOR'],allowSystemAdmin:false});if(!ctx)return null;
  const actor=await db.employee.findFirst({where:{id:gates.actorId(),orgId:ctx.organization.id,status:'ACTIVE',orgRole:{in:edit?['ADMIN']:['ADMIN','ACCOUNTANT','OPERATOR']}}});
  if(!actor)throw createHttpError(403,'ACTIVE_EMPLOYEE_REQUIRED');return {orgId:ctx.organization.id,actor};
 };
 app.put('/approval-action-settings/batch',async(req:any,res:any)=>{const scope=await access(req,res,true);if(!scope)return;res.json({saved:await saveApprovalActionBatch(db,scope.orgId,scope.actor.id,req.body?.changes)});});
 app.get('/approval-participation',async(req:any,res:any)=>{const scope=await access(req,res,true);if(!scope)return;await requireApprovalParticipationManager(db,scope.orgId,scope.actor.id);res.json(await readApprovalParticipation(db,scope.orgId));});
 app.put('/approval-participation',async(req:any,res:any)=>{const scope=await access(req,res,true);if(!scope)return;res.json(await saveApprovalParticipation(db,scope.orgId,scope.actor.id,req.body));});
 app.get('/approval-action-settings',async(req:any,res:any)=>{const scope=await access(req,res);if(!scope)return;const {orgId,actor}=scope,menu=String(req.query.menu||''),operation=String(req.query.operation||'');
  const selected=await approvalActionSettings(db,orgId,menu,operation),config=selected.value||defaultApprovalSettings();
  if(['INVENTORY','MATERIAL','SHIPPING'].includes(menu)){
   const managers=await approvalCandidateDb(db).employee.findMany({where:{orgId,status:'ACTIVE',orgRole:{in:['ADMIN','OPERATOR','ACCOUNTANT']}},select:{id:true,name:true,employeeNo:true,orgRole:true},orderBy:{name:'asc'}});
   const grades=await db.employeeGrade.findMany({where:{orgId,isActive:true,set:{isActive:true}},select:{id:true,code:true,name:true,nameKo:true,nameEn:true,nameVi:true},orderBy:{sortOrder:'asc'}});
   const people=config.approverIds?.length?await db.employee.findMany({where:{orgId,id:{in:config.approverIds}},select:{id:true,orgRole:true,gradeId:true,status:true}}):[];
   const legacyStages=(config.approverIds||[]).map((id:number)=>{const person=people.find((p:any)=>p.id===id);return {role:person?.status==='ACTIVE'?person.orgRole:'',gradeId:person?.gradeId??null,gradeMatch:person?.gradeId?'MINIMUM':'ANY'};});
   return res.json({menu,operation,canEdit:actor.orgRole==='ADMIN',settings:{...config,...(config.stages?{}:{legacyStages})},managers,grades});
  }
  if(menu==='WORK_TIME'){
   await workTimeActor(db,orgId,actor.id);
   const managers=await db.employee.findMany({where:{orgId,status:'ACTIVE',orgRole:{in:['ADMIN','OPERATOR','ACCOUNTANT']}},select:{id:true,name:true,employeeNo:true,orgRole:true},orderBy:{name:'asc'}});
   const grades=await db.employeeGrade.findMany({where:{orgId,isActive:true,set:{isActive:true}},orderBy:{sortOrder:'asc'}});
   return res.json({menu,operation,canEdit:actor.orgRole==='ADMIN',settings:{...config,...(config.synchronized?{stages:config.approvalTemplateStages||[]}: {})},managers,grades});
  }
  const grades=await db.employeeGrade.findMany({where:{orgId,isActive:true,set:{isActive:true}},select:{id:true,code:true,name:true,nameKo:true,nameEn:true,nameVi:true},orderBy:{sortOrder:'asc'}});
  res.json({menu,operation,drafter:actor,canEdit:actor.orgRole==='ADMIN',inherited:selected.inherited,grades,settings:{...config,kind:menu==='BANK_LEDGER'&&operation==='CREATE'?'BANK_LEDGER':'EXPENSE',rules:config.rules||[],revision:selected.inherited?config.revision||0:selected.stored?.value?.revision||0,drafterScope:config.drafterScope||{role:'ALL',gradeId:null},fallbackGrades:{senior:config.seniorGradeId||grades.find((g:any)=>g.code==='CL2')?.id||null,lead:config.leadGradeId||grades.find((g:any)=>g.code==='CL3')?.id||null}}});
 });
 app.put('/approval-action-settings',async(req:any,res:any)=>{const scope=await access(req,res,true);if(!scope)return;const {orgId,actor}=scope,menu=String(req.query.menu||''),operation=String(req.query.operation||'');
  if(['WORK_TIME','INVENTORY','MATERIAL'].includes(menu)){res.json({saved:await saveApprovalActionBatch(db,orgId,actor.id,[{menu,operation,settings:req.body}])});return;}
  await db.$transaction(async(tx:any)=>{await tx.$queryRawUnsafe('SELECT id FROM "Organization" WHERE id=$1 FOR UPDATE',orgId);
   if(menu==='SHIPPING'){await saveInventoryApprovalPolicy(tx,orgId,actor.id,operation,req.body,'SHIPPING');return;}
   const selected=await approvalActionSettings(tx,orgId,menu,operation);if(req.body?.revision!==(selected.inherited?selected.value.revision:selected.stored?.value?.revision||0))throw createHttpError(409,'APPROVAL_SETTINGS_CHANGED');
   const value:any=menu==='BANK_LEDGER'&&operation==='CREATE'?await validateLedgerRegistration(tx,orgId,req.body):await validateApprovalSettings(tx,orgId,req.body);value.revision=req.body.revision+1;
   for(const field of ['seniorGradeId','leadGradeId'])if(selected.value?.[field]!=null)value[field]=selected.value[field];
   const data={value,updatedByEmployeeId:actor.id};await tx.systemSetting.upsert({where:{key:selected.key},create:{key:selected.key,...data},update:data});await localApprovalMode(tx,orgId,menu,operation,actor.id);
  },{isolationLevel:'Serializable'});res.json({ok:true});
 });
}
