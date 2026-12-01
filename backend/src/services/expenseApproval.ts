import { createHttpError } from '../utils/http';
import { Prisma } from '@prisma/client';
import { calculateRequestAmounts } from './transactionRequest';
import {validateApprovalRules,resolveApprovalRules} from './approvalRules';
import {EXPENSE_APPROVAL_SUBJECT,approvalPolicyNamespace} from './approvalSubjects';
import {effectiveApprovalDefault,noApprovalPolicy} from './approvalDefaults';
import {matchesApprovalDrafter} from './approvalDrafterScope';

export const EXPENSE_APPROVAL_ROLES = ['ADMIN','ACCOUNTANT'];
export const approvalSettingKey = (orgId:number) => approvalPolicyNamespace(EXPENSE_APPROVAL_SUBJECT,orgId);
export const defaultApprovalSettings = () => ({limits:{VND:{senior:'20000000',lead:'100000000'},USD:{senior:'1000',lead:'5000'},KRW:{senior:'1000000',lead:'5000000'}}});
export const canDraftExpense=(drafter:any,config:any,db:any,orgId:number)=>
 matchesApprovalDrafter(db,orgId,drafter,config?.drafterScope);

export async function validateApprovalSettings(tx:any,orgId:number,value:any){
  if(!value||typeof value!=='object')throw createHttpError(400,'INVALID_EXPENSE_APPROVERS');
  if(value.kind!==undefined&&value.kind!=='EXPENSE')throw createHttpError(400,'INVALID_APPROVAL_SUBJECT');
  const result:any={limits:{}};
  if(value.drafterScope!==undefined){
    const scope=value.drafterScope;
    if(!scope||!['ALL','OPERATOR','ACCOUNTANT','ADMIN'].includes(scope.role)||scope.gradeId!=null&&(!Number.isSafeInteger(scope.gradeId)||!await tx.employeeGrade.findFirst({where:{id:scope.gradeId,orgId,isActive:true,set:{isActive:true}}})))throw createHttpError(400,'INVALID_APPROVAL_RULE');
    if(scope.gradeMatch!==undefined&&(!['EXACT','MINIMUM'].includes(scope.gradeMatch)||!scope.gradeId))throw createHttpError(400,'INVALID_APPROVAL_RULE');
    result.drafterScope={role:scope.role,gradeId:scope.gradeId??null,...(scope.gradeMatch?{gradeMatch:scope.gradeMatch}:{})};
  }
  for(const currency of ['VND','USD','KRW']){
    const limits=value.limits?.[currency];
    if(currency!=='VND'&&!limits?.senior&&!limits?.lead){result.limits[currency]={senior:'',lead:''};continue;}
    result.limits[currency]={};
    for(const level of ['senior','lead']){
      const amount=limits?.[level];
      if(typeof amount!=='string'||!(currency==='USD'?/^\d{1,15}(\.\d{1,2})?$/:/^\d{1,15}$/).test(amount)||new Prisma.Decimal(amount).lte(0))throw createHttpError(400,'INVALID_APPROVAL_LIMIT');
      result.limits[currency][level]=new Prisma.Decimal(amount).toFixed();
    }
    if(new Prisma.Decimal(limits.senior).gte(limits.lead))throw createHttpError(400,'INVALID_APPROVAL_LIMIT');
  }
  if(value.rules!==undefined){
    if(!Number.isSafeInteger(value.revision)||value.revision<0)throw createHttpError(400,'INVALID_APPROVAL_RULE');
    return {...result,...(value.stageAuthorityVersion===1?{stageAuthorityVersion:1}:{}),version:2,kind:'EXPENSE',revision:value.revision,rules:await validateApprovalRules(tx,orgId,value.rules)};
  }
  return result;
}

export async function resolveExpenseApproval(tx:any, orgId:number, drafterId:number,items:any[]=[],selection?:any,allowIncomplete=false,savedConfig?:any) {
  const drafter = await tx.employee.findFirst({where:{id:drafterId,orgId,status:'ACTIVE'},select:{id:true,name:true,orgRole:true,gradeId:true,grade:{select:{code:true,name:true,nameKo:true,nameEn:true,nameVi:true,isActive:true,set:{select:{isActive:true}}}}}});
  if(!drafter) throw createHttpError(403,'ACTIVE_EMPLOYEE_REQUIRED');
  const setting = await tx.systemSetting.findUnique({where:{key:approvalSettingKey(orgId)}});
  const config=savedConfig||await effectiveApprovalDefault(tx,orgId,'EXPENSE','CREATE')||setting?.value||defaultApprovalSettings();
  if(!savedConfig&&!await canDraftExpense(drafter,config,tx,orgId))throw createHttpError(403,'EXPENSE_DRAFTER_NOT_ALLOWED');
  if(selection!==undefined && (!selection||typeof selection!=='object'||Array.isArray(selection)))throw createHttpError(400,'INVALID_EXPENSE_APPROVERS');
  if(selection?.drafterEmployeeId!==undefined&&selection.drafterEmployeeId!==drafterId)throw createHttpError(400,'EXPENSE_DRAFTER_FIXED');
  const totals=new Map<string,Prisma.Decimal>();
  if(!Array.isArray(items)||!items.length||items.length>50)throw createHttpError(400,'EXPENSE_REQUEST_ITEMS_REQUIRED');
  for(const [index,item] of items.entries()){
    try{
      if(!item||typeof item!=='object'||Array.isArray(item))throw createHttpError(400,'INVALID_EXPENSE_REQUEST_ITEM');
      const amount=calculateRequestAmounts(item.unitPrice,item.quantity,item.currency,item.vatRate).amount;
      totals.set(item.currency,(totals.get(item.currency)||new Prisma.Decimal(0)).add(amount));
    }catch(error:any){error.expenseLine=index+1;error.message=`EXPENSE_LINE:${index+1}:${error.message}`;throw error;}
  }
  const ruleResolver={employee:tx.employee,authorityEmployee:tx.authorityEmployee||tx.employee,employeeGrade:tx.employeeGrade,excludedApprovalIds:tx.excludedApprovalIds,allowIntermediateVacancySkip:drafter.orgRole!=='OPERATOR',systemSetting:tx.systemSetting};
  const custom=await resolveApprovalRules(ruleResolver,orgId,drafter,totals,config,selection,allowIncomplete,EXPENSE_APPROVAL_SUBJECT,async currency=>{
    // Editing a USD band must not change untouched currencies or drafter groups.
    // Resolve their existing fallback (including vacancies and own authority),
    // then merge the required stages without converting unlike currencies.
    const legacy=await resolveExpenseApproval(tx,orgId,drafterId,items.filter(item=>item.currency===currency),undefined,true,{...config,rules:[]});
    return legacy.stages.filter((stage:any)=>!stage.vacant).map((stage:any)=>({role:stage.key==='admin'?'ADMIN':'ACCOUNTANT',gradeId:stage.key==='admin'?null:config[stage.key+'GradeId']||stage.candidates[0]?.gradeId||null}));
  });
  if(custom)return custom;
  if(config.approvalRequired===false)return {ids:[],stages:[],complete:true,drafter,policy:noApprovalPolicy(config,drafterId)};
  let level=0;
  for(const [currency,amount] of totals){
    const limits=config.limits?.[currency];
    if(!limits?.senior||!limits?.lead)throw createHttpError(400,'APPROVAL_CURRENCY_LIMIT_REQUIRED');
    level=Math.max(level,amount.lte(limits.senior)?0:amount.lte(limits.lead)?1:2);
  }
  let accountantConfirmed=false;
  const ownLevel=drafter.orgRole==='ADMIN'?2:drafter.orgRole==='ACCOUNTANT'&&drafter.grade?.isActive&&drafter.grade.set?.isActive ? (config.leadGradeId?drafter.gradeId===config.leadGradeId:drafter.grade.code==='CL3')?1:(config.seniorGradeId?drafter.gradeId===config.seniorGradeId:drafter.grade.code==='CL2')?0:-1 : -1;
  const ids:number[]=[],skipped:string[]=[],stages:any[]=[];let requiredLevel=level,complete=true;
  for(let index=0;index<=requiredLevel;index++){
    if(index<=ownLevel)continue;
    const key=['senior','lead','admin'][index]!;
    // An operator may escalate a vacancy, but never bypass accounting entirely.
    if(index===2&&drafter.orgRole==='OPERATOR'&&!accountantConfirmed){
      complete=false;stages.push({key:'accountant',employeeId:null,candidates:[],vacant:true,required:true});
      if(!allowIncomplete)throw createHttpError(400,'EXPENSE_APPROVER_REQUIRED');
    }
    const gradeId=config[`${key}GradeId`];
    const where={orgId,status:'ACTIVE',orgRole:index===2?'ADMIN':'ACCOUNTANT',...(index<2?{...(gradeId?{gradeId}:{}),grade:{...(!gradeId?{code:index===0?'CL2':'CL3'}:{}),isActive:true,set:{isActive:true}}}:{})};
    const candidates=await tx.employee.findMany({where:{...where,id:{notIn:[drafterId,...ids]}},select:{id:true,name:true,gradeId:true,grade:{select:{name:true,nameEn:true,nameKo:true,nameVi:true}}},orderBy:[{name:'asc'},{id:'asc'}]});
    const employeeId=selection?.[`${key}EmployeeId`]??(candidates.length===1?candidates[0].id:null);
    const stageScope={role:index===2?'ADMIN':'ACCOUNTANT',gradeId:index===2?null:gradeId||candidates[0]?.gradeId||null};
    if(employeeId!=null&&(!Number.isSafeInteger(employeeId)||employeeId<=0))throw createHttpError(400,'INVALID_EXPENSE_APPROVERS');
    if(index<2&&!candidates.length){
      skipped.push(key);stages.push({...stageScope,key,employeeId:null,vacant:true,candidates});requiredLevel=Math.max(requiredLevel,index+1);continue;
    }
    const employee=employeeId ? await tx.employee.findFirst({where:{...where,id:employeeId}}):null;
    if(selection!==undefined&&employeeId&&(!employee||employeeId===drafterId||ids.includes(employeeId))){
      if(!allowIncomplete)throw createHttpError(400,'INVALID_EXPENSE_APPROVERS');
      complete=false;stages.push({...stageScope,key,employeeId:null,candidates,invalid:true});continue;
    }
    if(!employee){
      complete=false;stages.push({...stageScope,key,employeeId:null,candidates});
      if(!allowIncomplete)throw createHttpError(400,'EXPENSE_APPROVER_REQUIRED');
      continue;
    }
    if(employeeId===drafterId)throw createHttpError(400,'EXPENSE_SELF_APPROVAL');
    if(ids.includes(employeeId))throw createHttpError(400,'INVALID_EXPENSE_APPROVERS');
    if(index<2)accountantConfirmed=true;
    ids.push(employeeId);stages.push({...stageScope,key,employeeId,name:employee.name,candidates});
  }
  return {ids,complete,stages,drafter,policy:{drafterId,exempt:complete&&!ids.length&&ownLevel>=level,...(drafter.orgRole==='ADMIN'?{exemptionReason:'ADMIN_DRAFTER'}:{}),config,skipped,level,...(selection===undefined?{}:{selection}),totals:[...totals].map(([currency,amount])=>({currency,amount:amount.toString()}))}};
}
export const EXPENSE_APPROVAL_INCLUDE = { orderBy: { position: 'asc' as const }, include: {employee: { select: { id:true, name:true, status:true } }} };

export async function replaceExpenseApprovers(tx:any,orgId:number,requestId:number,ids:number[],previous:any[]=[]) {
  if(JSON.stringify(ids)===JSON.stringify(previous.map(step=>step.employeeId)))return;
  await tx.expenseRequestApprovalStep.deleteMany({where:{orgId,requestId}});
  for(const [index,employeeId] of ids.entries())await tx.expenseRequestApprovalStep.create({data:{orgId,requestId,employeeId,position:index+1}});
}
