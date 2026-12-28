import {createHash} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {independentMenuActor} from '../services/independentMenuAccess';

// Context comes from verified request authentication and company membership.
export async function personalProfileEmployee(db:any,context:any){
 const employee=context?.employee,orgId=context?.organization?.id;
 if(!orgId||!employee?.id||employee.status!=='ACTIVE'||employee.orgId!==orgId)
  throw createHttpError(403,'ACTIVE_EMPLOYEE_REQUIRED');
 const row=await db.employee.findFirst({where:{id:employee.id,orgId,status:'ACTIVE'}});
 if(!row)throw createHttpError(403,'ACTIVE_EMPLOYEE_REQUIRED');
 await independentMenuActor(db,orgId,employee.id,'PROFILE');
 return row;
}

const editable = ['name','phone','bankName','bankAccountNumber'] as const;

export function profileResponse(employee:any){
 const {id:employeeId,email,name,phone,bankName,bankAccountNumber}=employee;
 const profile={employeeId,email,name,phone,bankName,bankAccountNumber};
 const revision=createHash('sha256').update(JSON.stringify([employee.orgId,profile])).digest('hex');
 return {...profile,revision};
}

export async function savePersonalProfile(db:any,employee:any,body:any){
 const original=profileResponse(employee);
 if(body?.revision!==original.revision)throw createHttpError(409,'PROFILE_CHANGED');
 const data:Record<string,string|null>={};
 for(const field of editable){
  if(body[field]===undefined)continue;
  if(typeof body[field]!=='string')throw createHttpError(400,'INVALID_PROFILE_FIELD');
  data[field]=body[field].trim()||null;
 }
 if(!Object.keys(data).length)throw createHttpError(400,'INVALID_PROFILE_FIELD');
 if(data.bankAccountNumber!==undefined&&data.bankAccountNumber!==employee.bankAccountNumber){
  const confirmed=data.bankAccountNumber===null
   ? body.confirmRemoval===true
   : typeof body.accountConfirmation==='string'&&body.accountConfirmation.trim()===data.bankAccountNumber;
  if(!confirmed)throw createHttpError(400,'ACCOUNT_CONFIRMATION_REQUIRED');
 }
 // Match the original values in the write itself, including changes after the access check.
 const {id,orgId,email,name,phone,bankName,bankAccountNumber}=employee;
 try{
  const updated=await db.employee.update({
   where:{id,orgId,status:'ACTIVE',organization:{isActive:true,ownerOrgId:null},email,name,phone,bankName,bankAccountNumber},
   data,
  });
  return profileResponse(updated);
 }catch(error:any){
  if(error.code==='P2025')throw createHttpError(409,'PROFILE_CHANGED');
  throw error;
 }
}
