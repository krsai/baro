import {withWriteOffCodes} from './accountingCode';
import {evidenceDisplayFilename} from './documentEvidence';
import {ledgerReferenceDetails} from './ledgerReferences';
import {legacyExpenseNumber} from './documentNumber';
import {attachLedgerReportItems,ledgerReportItems} from './ledgerReportItems';
import {accountingDashboardRole} from './dashboardAccess';
import {readDashboardRecipients,receivesAccountingAlert} from './dashboardAlertRecipients';
import {createHash} from 'node:crypto';
import {createHttpError} from '../utils/http';
import {retryEditTransaction} from '../utils/editRevision';
import {attachPartnerClassifications} from './partnerClassification';
import {companyIndustryMenuFeatures} from './industryMenuPolicy';
import {shippingGeneralCustomerId} from './shippingGeneralCustomer';
const hash=(value:any)=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const prefix=(orgId:number,actorId:number)=>`ACCOUNTING_ALERT_ACK_USER:${orgId}:${actorId}:`;
const codeInclude={base:{include:{industryLinks:{include:{industry:{include:{partnerRole:true}}}}}}};
const financialIndustry=(industry:any)=>industry?.code==='FUNDS'||['FINANCE','FUNDS'].includes(industry?.partnerRole?.code);
export function isFinancialAccountingCode(code:any){
 // Historical storage/type FKs must not exempt a reclassified code.
 const sources=(code?.base?.industryLinks||[]).map((link:any)=>link.industry);
 return sources.some(financialIndustry);
}
export function handledItemAnomaly(base:any,shared:number[],policy:any){
 if(!shared.length)return null;
 let stale=false;
 for(const id of shared){
  const industry=base.industryLinks?.find((link:any)=>link.systemIndustryId===id)?.industry;
  if(!industry?.handledItemSelection)return null;
  const choices=(policy?.selections||[]).filter((row:any)=>row.industryId===id);
  if(!choices.length)return null;
  const valid=(choice:any)=>choice.base?.isActive!==false&&choice.base?.industryLinks?.some((link:any)=>link.systemIndustryId===id);
  if(choices.some((choice:any)=>choice.baseId===base.id&&valid(choice)))return null;
  if(choices.some((choice:any)=>!valid(choice)))stale=true;
 }
 return stale?'PARTNER_HANDLED_SETTINGS':'PARTNER_HANDLED_ITEM';
}
export function accountingAlertKinds(source:any,partner:any,generalCustomerId:number|null=null){
 if(source.paymentDifference)return ['EXPENSE_PAYMENT_DIFFERENCE'];
 const code=source.code,base=code?.base;if(!code||!base)return ['LEDGER','SETTLEMENT'].includes(source.sourceKind)&&source.accountingCodeId==null?['UNCODED_LEDGER']:[];
 const customerSale=source.direction==='IN'&&source.customerSale===true;
 const kinds=[];
 if(source.employee?.status==='TERMINATED'&&source.direction==='OUT'){
  const leftAt=source.employee.leftAt ? new Date(source.employee.leftAt).toISOString().slice(0,10) : null;
  if(!leftAt||source.date>leftAt){
   // A linked payroll period takes precedence over the usual next-month pay cycle.
   const departureMonth=leftAt?.slice(0,7);
   const salary=code.code==='SALE'||base.code==='SAL';
   const regularPay=departureMonth && (source.payrollMonth
    ? source.payrollMonth<=departureMonth
    : salary && source.date.slice(0,7)<=new Date(Date.UTC(Number(departureMonth.slice(0,4)),Number(departureMonth.slice(5,7)),1)).toISOString().slice(0,7));
   if(!regularPay)kinds.push('RETIRED_EMPLOYEE');
  }
 }
 if(!customerSale&&['IN','OUT'].includes(base.cashDirection)&&base.cashDirection!==source.direction)kinds.push('DIRECTION');
 const links=base.industryLinks||[],allowed=links.map((link:any)=>link.systemIndustryId);
 const classification=partner?.linkedCompany&&partner.officialClassification?.industryIds?.length?partner.officialClassification:partner?.classification;
 const actual=classification?.industryIds||[];
 const generalExpress=generalCustomerId!=null&&source.partyId===generalCustomerId&&base.code==='EXP';
 const financial=isFinancialAccountingCode(code);
 if(!customerSale&&!financial&&!generalExpress&&partner&&allowed.length&&actual.length&&!allowed.some((id:number)=>actual.includes(id)))kinds.push('PARTNER_INDUSTRY');
 if(!customerSale&&!financial&&!generalExpress&&partner){const handled=handledItemAnomaly(base,allowed.filter((id:number)=>actual.includes(id)),source.handledPolicy);if(handled)kinds.push(handled);}
 return kinds;
}
export async function accountingLedgerReferences(db:any,orgId:number,entries:any[]){
 const expenseIds=[...new Set(entries.flatMap(entry=>(entry.allocations||[]).map((row:any)=>row.expenseItemId).filter(Boolean)))];
 const invoiceIds=[...new Set(entries.flatMap(entry=>(entry.allocations||[]).map((row:any)=>row.invoiceId).filter(Boolean)))];
 const [expenses,invoices]=await Promise.all([
  expenseIds.length?db.partnerTransactionCost.findMany({where:{orgId,id:{in:expenseIds}},select:{id:true,expenseRequestId:true,expenseRequest:{select:{managementNumber:true}}}}):[],
  invoiceIds.length?db.invoice.findMany({where:{sellerOrgId:orgId,id:{in:invoiceIds}},select:{id:true,invoiceNumber:true}}):[],
 ]);
 return new Map(entries.map(entry=>{
  const numbers=(entry.allocations||[]).flatMap((allocation:any)=>{
   const expense=expenses.find((row:any)=>row.id===allocation.expenseItemId),invoice=invoices.find((row:any)=>row.id===allocation.invoiceId);
   return [expense?.expenseRequestId?(expense.expenseRequest?.managementNumber||legacyExpenseNumber(expense.expenseRequestId)):null,invoice?.invoiceNumber].filter(Boolean);
  });
  // FILE evidence stores a path: show its document filename, never the internal UUID.
  const evidence=String(entry.evidenceNumber||'').trim().replace(/^["']|["']$/g,'');
  const reference=evidenceDisplayFilename(evidence);
  return [entry.id,[...new Set(numbers)].join(' / ')||reference];
 }));
}
export async function accountingAlertCandidates(db:any,orgId:number,permissions:any){
 const [ledger,costs,invoices,pending]=await Promise.all([
  permissions.ledger?db.bankLedgerEntry.findMany({where:{orgId,voidedAt:null},select:{ledgerDocument:true,managementIdentity:{select:{managementNumber:true}},evidenceType:true,expenseComparison:true,id:true,evidenceNumber:true,transactionDate:true,direction:true,accountingCodeId:true,account:{select:{currencyCode:true}},counterpartyOrgId:true,counterpartyName:true,allocations:{where:{orgId},select:{id:true,invoiceId:true,expenseItemId:true,amount:true}},payrollAllocations:{where:{orgId},select:{item:{select:{document:{select:{month:true}}}}}},counterpartyEmployee:{select:{status:true,leftAt:true}},accountingCode:{include:codeInclude},amount:true,purpose:true,settlementLines:{select:{id:true,kind:true,accountingCodeId:true,amount:true,purpose:true,accountingCode:{include:codeInclude}}}}}):[],
  permissions.expense?db.partnerTransactionCost.findMany({where:{orgId,transactionCodeId:{not:null},OR:[{expenseRequestId:null},{expenseRequest:{deletedAt:null}}]},select:{id:true,expenseRequestLine:true,partnerOrgId:true,transactionDate:true,amount:true,description:true,expenseRequestId:true,expenseRequest:{select:{version:true,managementNumber:true}},transactionCode:{include:codeInclude}}}):[],
  permissions.invoice?db.invoiceGeneralLine.findMany({where:{sellerOrgId:orgId,invoice:{status:'ISSUED'}},select:{id:true,amount:true,description:true,transactionCode:{include:codeInclude},invoice:{select:{id:true,buyerOrgId:true,issuedAt:true,invoiceNumber:true}}}}):[],
  db.changeApprovalRequest.findMany({where:{orgId,status:'PENDING'},select:{operation:true,ledgerEntryId:true,expenseRequestId:true,legacyCostId:true,invoiceId:true}}),
 ]);
 const invoiceIds=[...new Set<string>(ledger.flatMap((entry:any)=>(entry.allocations||[]).map((allocation:any)=>allocation.invoiceId).filter(Boolean)))];
 const receiptInvoices=invoiceIds.length?await db.invoice.findMany({where:{id:{in:invoiceIds},sellerOrgId:orgId,status:{in:['ISSUED','SUPERSEDED']},documentKind:'GENERAL'},select:{id:true,buyerOrgId:true,currencyCode:true,generalLines:{select:{transactionCodeId:true,currencyCode:true}}}}):[];
 const customerReceipt=(entry:any,row:any)=>{
  if(row.reportKind==='SETTLEMENT'||row.direction!=='IN'||!row.counterpartyOrgId||!row.accountingCodeId)return false;
  const allocations=entry.allocations||[];
  return allocations.length>0&&allocations.every((allocation:any)=>{
   const invoice=receiptInvoices.find((invoice:any)=>invoice.id===allocation.invoiceId);
   return invoice&&invoice.buyerOrgId===row.counterpartyOrgId&&(invoice.currencyCode===row.account?.currencyCode||invoice.currencyCode==='MIX')&&invoice.generalLines.some((line:any)=>line.transactionCodeId===row.accountingCodeId&&(line.currencyCode||invoice.currencyCode)===row.account?.currencyCode);
  });
 };
 const ledgerReferences=await accountingLedgerReferences(db,orgId,ledger);
 const ledgerDetails=await ledgerReferenceDetails(db,orgId,ledger);
 const reportLedger=await attachLedgerReportItems(db,orgId,await withWriteOffCodes(db,orgId,ledger),codeInclude);
 const ids=[...new Set<number>([...ledger.map((row:any)=>row.counterpartyOrgId),...costs.map((row:any)=>row.partnerOrgId),...invoices.map((row:any)=>row.invoice.buyerOrgId)].filter(Boolean))];
 const generalCustomerId=ids.length?await shippingGeneralCustomerId(db,orgId):null;
 const parties=ids.length?await attachPartnerClassifications(db,orgId,(await db.organization.findMany({where:{id:{in:ids}},select:{id:true,name:true}})).map((row:any)=>({...row,entityId:row.id}))):[];
 const handledPolicies=ids.length&&db.partnerHandledPolicy?await db.partnerHandledPolicy.findMany({where:{orgId,entityId:{in:ids}},include:{selections:{include:{base:{select:{id:true,isActive:true,industryLinks:{select:{systemIndustryId:true}}}}}}}}):[];
 const sources=[...reportLedger.flatMap((entry:any)=>ledgerReportItems(entry).map((row:any)=>({sourceKind:row.reportKind==='SETTLEMENT'?'SETTLEMENT':'LEDGER',sourceId:row.itemId,customerSale:customerReceipt(entry,row),reference:ledgerReferences.get(entry.id),...ledgerDetails.get(entry.id),amount:String(row.amount),currencyCode:row.account?.currencyCode,description:row.purpose,employee:row.counterpartyEmployee,payrollMonth:entry.payrollAllocations?.[0]?.item.document.month,pendingOperation:pending.find((p:any)=>p.ledgerEntryId===entry.id)?.operation,date:row.transactionDate,direction:row.direction,code:row.accountingCode,accountingCodeId:row.accountingCodeId,partyId:row.counterpartyOrgId,partyName:row.counterpartyName,revision:[String(row.amount),row.purpose],path:'/bank-ledger/edit/'+entry.id}))),...costs.map((row:any)=>({sourceKind:'EXPENSE',sourceId:row.id,lineNumber:row.expenseRequestLine,pendingOperation:pending.find((p:any)=>p.legacyCostId===row.id||row.expenseRequestId&&p.expenseRequestId===row.expenseRequestId)?.operation,date:row.transactionDate,direction:'OUT',code:row.transactionCode,partyId:row.partnerOrgId,revision:[row.expenseRequest?.version,String(row.amount),row.description],reference:row.expenseRequest?.managementNumber||'',path:'/outsourcing-record/edit/'+(row.expenseRequestId?'request/'+row.expenseRequestId:'cost/'+row.id)})),...invoices.map((row:any)=>({sourceKind:'INVOICE',sourceId:row.id,customerSale:true,pendingOperation:pending.find((p:any)=>p.invoiceId===row.invoice.id)?.operation,date:new Date(row.invoice.issuedAt).toLocaleDateString('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}),direction:'IN',code:row.transactionCode,partyId:row.invoice.buyerOrgId,revision:[String(row.amount),row.description],reference:row.invoice.invoiceNumber,path:'/invoices/'+row.invoice.id}))];
 sources.push(...ledger.filter((row:any)=>row.expenseComparison?.differs).map((row:any)=>({paymentDifference:row.expenseComparison,sourceKind:'LEDGER',sourceId:row.id,reference:ledgerReferences.get(row.id),...ledgerDetails.get(row.id),date:row.transactionDate,direction:row.direction,code:row.accountingCode,partyId:row.counterpartyOrgId,partyName:row.counterpartyName,pendingOperation:pending.find((p:any)=>p.ledgerEntryId===row.id)?.operation,revision:[row.expenseComparison,row.purpose],path:'/bank-ledger/edit/'+row.id})));
 return sources.flatMap(source=>{const party=parties.find((row:any)=>row.id===source.partyId),handledPolicy=handledPolicies.find((row:any)=>row.entityId===source.partyId);return accountingAlertKinds({...source,handledPolicy},party,generalCustomerId).map(kind=>{
  const classification=party?.linkedCompany&&party.officialClassification?.industryIds?.length?party.officialClassification:party?.classification;
  const signature=hash([orgId,kind,source.sourceKind,source.sourceId,source.date,source.revision,source.direction,source.code?.id,source.code?.base?.cashDirection,source.code?.base?.industryRevision,source.code?.base?.serviceTypeId,[...(source.code?.base?.industryLinks||[])].map((link:any)=>link.systemIndustryId).sort((a:number,b:number)=>a-b),source.partyId,classification?.revision,[...(classification?.industryIds||[])].sort((a:number,b:number)=>a-b),...(kind.startsWith('PARTNER_HANDLED')?[handledPolicy?.revision,handledPolicy?.selections.map((row:any)=>[row.industryId,row.baseId,row.base?.isActive,[...(row.base?.industryLinks||[])].map((link:any)=>link.systemIndustryId).sort((a:number,b:number)=>a-b)]).sort((a:any,b:any)=>a[0]-b[0]||a[1]-b[1]),source.code?.base?.industryLinks?.map((link:any)=>[link.systemIndustryId,link.industry?.handledItemSelection,link.industry?.handledItemRevision]).sort((a:any,b:any)=>a[0]-b[0])]:[]),...(kind==='RETIRED_EMPLOYEE'?[source.employee?.status,source.employee?.leftAt]:[])]);
  return {signature,kind,...(kind==='RETIRED_EMPLOYEE'?{leftAt:source.employee?.leftAt?new Date(source.employee.leftAt).toISOString().slice(0,10):null}:{}),...(source.paymentDifference?{comparison:source.paymentDifference}:{}),...(kind==='UNCODED_LEDGER'?{amount:source.amount,currencyCode:source.currencyCode}:{}),pendingOperation:source.pendingOperation||null,sourceKind:source.sourceKind,sourceId:source.sourceId,lineNumber:(source as any).lineNumber||null,date:source.date,path:source.path,reference:source.reference||'',managementNumber:source.managementNumber||'',expenseRequestNumbers:source.expenseRequestNumbers||[],invoiceNumbers:source.invoiceNumbers||[],evidenceFilename:source.evidenceFilename||'',code:source.code?.code||'',description:source.code?.base?.nameEn||source.code?.nameEn||source.description||'',partyName:party?.name||source.partyName||'',expectedDirection:source.code?.base?.cashDirection,actualDirection:source.direction};
 });}).sort((a:any,b:any)=>b.date.localeCompare(a.date)||a.signature.localeCompare(b.signature));
}
export async function listAccountingAlerts(db:any,orgId:number,actorId:number,permissions:any,query:any={}){
 if(!Number.isSafeInteger(actorId)||actorId<=0)throw createHttpError(403,'ACCOUNTING_ALERT_ACCESS_DENIED');
 const actor=await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',orgRole:'ADMIN'},select:{id:true,orgRole:true}});
 const recipients=await readDashboardRecipients(db,orgId);
 if(!actor||!accountingDashboardRole(actor.orgRole)&&!recipients.handledRoles.includes(actor.orgRole)&&!recipients.uncodedRoles.includes(actor.orgRole))throw createHttpError(403,'ACCOUNTING_ALERT_ACCESS_DENIED');
 const page=Number(query.page||0);if(!Number.isSafeInteger(page)||page<0||page>10000)throw createHttpError(400,'ACCOUNTING_ALERT_INVALID');
 const kinds=String(query.kinds||'DIRECTION,PARTNER_INDUSTRY,PARTNER_HANDLED_ITEM,PARTNER_HANDLED_SETTINGS,RETIRED_EMPLOYEE,UNCODED_LEDGER,EXPENSE_PAYMENT_DIFFERENCE').split(',');if(kinds.some(kind=>!['DIRECTION','PARTNER_INDUSTRY','PARTNER_HANDLED_ITEM','PARTNER_HANDLED_SETTINGS','RETIRED_EMPLOYEE','UNCODED_LEDGER','EXPENSE_PAYMENT_DIFFERENCE'].includes(kind)))throw createHttpError(400,'ACCOUNTING_ALERT_INVALID');
 const candidates=await accountingAlertCandidates(db,orgId,permissions),legacyPrefix=`ACCOUNTING_ALERT_ACK:${orgId}:`;
 const receipts=await db.systemSetting.findMany({where:{OR:[{key:{startsWith:`ACCOUNTING_ALERT_ACK_USER:${orgId}:`}},{key:{startsWith:legacyPrefix}}]},select:{key:true,value:true}});
 // A valid review closes this exact source signature for the whole company.
 // Keep individual receipts unchanged so every original reviewer remains auditable.
 const acknowledged=new Set(receipts.filter((row:any)=>row.value?.orgId===orgId&&row.value?.decision==='NO_ISSUE').map((row:any)=>row.value.signature));
 let rows:any[]=candidates.filter((row:any)=>receivesAccountingAlert(row.kind,actor.orgRole,recipients)&&kinds.includes(row.kind)&&(query.status==='ALL'||!acknowledged.has(row.signature)));if(query.group==='document')rows=groupAccountingAlerts(rows);return {rows:rows.slice(page*10,page*10+10).map((row:any)=>({...row,confirmed:row.findings?row.findings.every((item:any)=>acknowledged.has(item.signature)):acknowledged.has(row.signature)})),total:rows.length,page};
}
export function groupAccountingAlerts(rows:any[]){
 const groups=new Map<string,any[]>();
 for(const row of rows){const group=groups.get(row.path)||[];group.push(row);groups.set(row.path,group);}
 return [...groups.values()].map(findings=>({...findings[0],signature:hash(findings.map(row=>row.signature).sort()),pendingOperation:findings.find(row=>row.pendingOperation)?.pendingOperation||null,findings}));
}
export async function acknowledgeAccountingAlert(db:any,orgId:number,actorId:number,permissions:any,signature:unknown,documentPath?:unknown){
 if(!Number.isSafeInteger(actorId)||actorId<=0)throw createHttpError(403,'ACCOUNTING_ALERT_ACCESS_DENIED');
 const signatures=Array.isArray(signature)?signature:[signature];
 if(!signatures.length||signatures.length>1000||new Set(signatures).size!==signatures.length||signatures.some(value=>typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))||Array.isArray(signature)&&typeof documentPath!=='string')throw createHttpError(400,'ACCOUNTING_ALERT_INVALID');
 return retryEditTransaction(db,async(tx:any)=>{
  const actor=await tx.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE',orgRole:'ADMIN'},select:{id:true,name:true,orgRole:true}});
  const recipients=await readDashboardRecipients(tx,orgId);
  if(!actor||!accountingDashboardRole(actor.orgRole)&&!recipients.handledRoles.includes(actor.orgRole)&&!recipients.uncodedRoles.includes(actor.orgRole))throw createHttpError(403,'ACCOUNTING_ALERT_ACCESS_DENIED');
  const candidates=await accountingAlertCandidates(tx,orgId,permissions);
 const targets=signatures.map(signature=>candidates.find((row:any)=>row.signature===signature));
 if(targets.some(row=>!row||Array.isArray(signature)&&row.path!==documentPath))throw createHttpError(409,'ACCOUNTING_ALERT_CHANGED');
 let review:any;
 for(const current of targets){
  if(!current)throw createHttpError(409,'ACCOUNTING_ALERT_CHANGED');
 const signature=current.signature;
  if(!receivesAccountingAlert(current.kind,actor.orgRole,recipients))throw createHttpError(403,'ACCOUNTING_ALERT_ACCESS_DENIED');
  if(current.pendingOperation)throw createHttpError(409,'ACCOUNTING_ALERT_PENDING');
  const value={signature,orgId,actorId,actorName:actor.name,acknowledgedAt:new Date().toISOString(),decision:'NO_ISSUE',path:current.path,kind:current.kind,sourceKind:current.sourceKind,sourceId:current.sourceId,code:current.code,description:current.description,finding:{partyName:current.partyName,expectedDirection:current.expectedDirection||null,actualDirection:current.actualDirection||null,comparison:current.comparison||null}};
  const receipt=await tx.systemSetting.upsert({where:{key:prefix(orgId,actorId)+signature},create:{key:prefix(orgId,actorId)+signature,value,updatedByEmployeeId:actorId},update:{}});
  review=receipt.value;
  }
  return {acknowledged:true,review};
 });
}
export async function accountingAlertReviews(db:any,orgId:number,permissions:any,path:unknown){
 if(typeof path!=='string')throw createHttpError(400,'ACCOUNTING_ALERT_INVALID');
 const expense=/^\/outsourcing-record\/edit\/(request|cost)\/([^/]+)$/.exec(path),ledger=/^\/bank-ledger\/edit\/([^/]+)$/.exec(path),invoice=/^\/invoices\/([^/]+)$/.exec(path);
 let found=false;
 if(expense&&permissions.expense){
  if(expense[1]==='request'&&/^[1-9][0-9]{0,9}$/.test(expense[2]!))found=Boolean(await db.expenseRequest.findFirst({where:{id:Number(expense[2]),orgId}}));
  else if(expense[1]==='cost')found=Boolean(await db.partnerTransactionCost.findFirst({where:{id:expense[2],orgId}}));
 }else if(ledger&&permissions.ledger)found=Boolean(await db.bankLedgerEntry.findFirst({where:{id:ledger[1],orgId}}));
 else if(invoice&&permissions.invoice)found=Boolean(await db.invoice.findFirst({where:{id:invoice[1],sellerOrgId:orgId}}));
 if(!found)throw createHttpError(404,'ACCOUNTING_ALERT_SOURCE_NOT_FOUND');
 const records=await db.systemSetting.findMany({where:{OR:[{key:{startsWith:`ACCOUNTING_ALERT_ACK_USER:${orgId}:`}},{key:{startsWith:`ACCOUNTING_ALERT_ACK:${orgId}:`}}],value:{path:['path'],equals:path}},select:{value:true}});
 return {reviews:records.map((row:any)=>row.value).filter((value:any)=>value.orgId===orgId&&value.path===path&&value.decision==='NO_ISSUE').sort((a:any,b:any)=>a.acknowledgedAt.localeCompare(b.acknowledgedAt)).map((value:any)=>({signature:value.signature,actorId:value.actorId,actorName:value.actorName,reviewedAt:value.acknowledgedAt,decision:value.decision,kind:value.kind,sourceId:value.sourceId,code:value.code,description:value.description,finding:value.finding||null}))};
}
export function registerAccountingAlertRoutes(app:any,db:any,gates:any){
 const access=async(req:any,res:any,scopeOnly=false)=>{
  const ctx=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN'],allowSystemAdmin:false});if(!ctx)return;
  const orgId=ctx.organization.id,actorId=gates.actorId(),actor=await db.employee.findFirst({where:{id:actorId,orgId,status:'ACTIVE'},select:{orgRole:true}});
  if(!Number.isSafeInteger(actorId)||actorId<=0)throw createHttpError(403,'ACCOUNTING_ALERT_ACCESS_DENIED');
  const recipients=await readDashboardRecipients(db,orgId);
  if(!actor||actor.orgRole!=='ADMIN'||!scopeOnly&&!accountingDashboardRole(actor.orgRole)&&!recipients.handledRoles.includes(actor.orgRole)&&!recipients.uncodedRoles.includes(actor.orgRole))throw createHttpError(403,'ACCOUNTING_ALERT_ACCESS_DENIED');
  const features=await companyIndustryMenuFeatures(db,orgId,ctx.organization.type),allowed=async(feature:string)=>features.includes(feature)&&await gates.canAccess({orgType:ctx.organization.type,orgRole:actor.orgRole,feature});
  if(!await allowed('DASHBOARD'))throw createHttpError(403,'ACCOUNTING_ALERT_ACCESS_DENIED');
  const permissions={ledger:await allowed('BANK_LEDGER'),expense:await allowed('OUTSOURCING_RECORD'),invoice:await allowed('INVOICE')};if(!permissions.ledger&&!permissions.expense&&!permissions.invoice)throw createHttpError(403,'ACCOUNTING_ALERT_ACCESS_DENIED');
  res.setHeader('Cache-Control','no-store');return {orgId,actorId,permissions,handled:recipients.handledRoles.includes(actor.orgRole),uncoded:permissions.ledger&&recipients.uncodedRoles.includes(actor.orgRole)};
 };
 app.get('/dashboard/accounting-alert-scope',async(req:any,res:any)=>{const ctx=await access(req,res,true);if(ctx)res.json({handled:ctx.handled,uncoded:ctx.uncoded});});
 app.get('/dashboard/accounting-alerts',async(req:any,res:any)=>{const ctx=await access(req,res);if(ctx)res.json(await listAccountingAlerts(db,ctx.orgId,ctx.actorId,ctx.permissions,req.query));});
 app.get('/dashboard/accounting-alerts/reviews',async(req:any,res:any)=>{
  const ctx=await gates.requireOrgRole(req,res,{allowedRoles:['ADMIN','ACCOUNTANT','OPERATOR'],allowSystemAdmin:false});if(!ctx)return;
  const orgId=ctx.organization.id,actor=await db.employee.findFirst({where:{id:gates.actorId(),orgId,status:'ACTIVE'},select:{orgRole:true}});
  if(!actor)throw createHttpError(403,'ACCOUNTING_ALERT_ACCESS_DENIED');
  const features=await companyIndustryMenuFeatures(db,orgId,ctx.organization.type),allowed=async(feature:string)=>features.includes(feature)&&await gates.canAccess({orgType:ctx.organization.type,orgRole:actor.orgRole,feature});
  const permissions={ledger:await allowed('BANK_LEDGER'),expense:await allowed('OUTSOURCING_RECORD'),invoice:await allowed('INVOICE')};
  res.setHeader('Cache-Control','no-store');res.json(await accountingAlertReviews(db,orgId,permissions,req.query.path));
 });
 app.post('/dashboard/accounting-alerts/acknowledge',async(req:any,res:any)=>{const ctx=await access(req,res);if(!ctx)return;if(req.body?.decision!=='NO_ISSUE')throw createHttpError(400,'ACCOUNTING_ALERT_INVALID');res.json(await acknowledgeAccountingAlert(db,ctx.orgId,ctx.actorId,ctx.permissions,req.body?.signatures??req.body?.signature,req.body?.path));});
}
