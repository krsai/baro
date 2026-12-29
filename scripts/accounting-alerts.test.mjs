import {appLedgerRow} from './helpers/app-ledger-evidence.mjs';
import {postDocumentLedgerEntry} from './helpers/ready-evidence.mjs';
import {currentExpenseInput} from './helpers/ready-evidence.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {isInternalFundsCode} from '../frontend/src/utils/accountingCode.mjs';
const require=createRequire(import.meta.url);
const {accountingAlertKinds,listAccountingAlerts,acknowledgeAccountingAlert,accountingAlertReviews,registerAccountingAlertRoutes,isFinancialAccountingCode}=require('../backend/dist/services/accountingAlerts');
const {requestChangeApproval,decideChangeApproval}=require('../backend/dist/services/changeApprovals');

const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');
const {saveClassification}=require('../backend/dist/services/partnerClassification');
const permissions={ledger:true,expense:true,invoice:true};

test('salary uses the linked work month or the normal pay cycle for older ledger rows',()=>{
 const pay={date:'2026-11-10',direction:'OUT',code:{code:'SALE',base:{code:'SAL'}},employee:{status:'TERMINATED',leftAt:'2026-10-20'}};
 const alerts=changes=>accountingAlertKinds({...pay,...changes},null);
 assert.deepEqual(alerts({}),[]);
 assert.deepEqual(alerts({date:'2026-10-31'}),[]);
 assert.deepEqual(alerts({date:'2026-12-01'}),['RETIRED_EMPLOYEE']);
 assert.deepEqual(alerts({date:'2027-01-10',employee:{...pay.employee,leftAt:'2026-12-20'}}),[]);
 assert.deepEqual(alerts({date:'2026-12-10',payrollMonth:'2026-10'}),[]);
 assert.deepEqual(alerts({payrollMonth:'2026-11'}),['RETIRED_EMPLOYEE']);
 assert.deepEqual(alerts({employee:{...pay.employee,leftAt:null}}),['RETIRED_EMPLOYEE']);
 assert.deepEqual(alerts({code:{base:{code:'OTHER'}}}),['RETIRED_EMPLOYEE']);
 assert.deepEqual(alerts({code:{code:'SALE',base:{cashDirection:'IN'}}}),['DIRECTION']);
});

test('retired payment pattern flags later withdrawals without accusing historical employment-period transactions',()=>{
 const source={date:'2026-11-10',direction:'OUT',code:{base:{cashDirection:'BOTH'}},employee:{status:'TERMINATED',leftAt:new Date('2026-09-20')}};
 assert.deepEqual(accountingAlertKinds(source,null),['RETIRED_EMPLOYEE']);
 assert.deepEqual(accountingAlertKinds({...source,date:'2026-09-20'},null),[]);
 assert.deepEqual(accountingAlertKinds({...source,direction:'IN'},null),[]);
 assert.deepEqual(accountingAlertKinds({...source,employee:{status:'ACTIVE'}},null),[]);
 assert.deepEqual(accountingAlertKinds({...source,employee:{status:'TERMINATED',leftAt:null}},null),['RETIRED_EMPLOYEE']);
 assert.deepEqual(accountingAlertKinds({...source,code:{base:{cashDirection:'IN',expenseType:{code:'FUNDS'}}}},null),['RETIRED_EMPLOYEE','DIRECTION']);
});
test('direction checks both ways and real multi-industry IDs, never names or unknown classifications',()=>{
 const source={direction:'OUT',code:{base:{cashDirection:'IN',industryLinks:[{systemIndustryId:1},{systemIndustryId:2}]}}};
 assert.deepEqual(accountingAlertKinds(source,{classification:{industryIds:[2]}}),['DIRECTION']);
 assert.deepEqual(accountingAlertKinds({...source,direction:'IN',code:{...source.code,base:{...source.code.base,cashDirection:'OUT'}}},{classification:{industryIds:[3]}}),['DIRECTION','PARTNER_INDUSTRY']);
 assert.deepEqual(accountingAlertKinds({...source,code:{base:{...source.code.base,cashDirection:'BOTH'}}},null),[]);
 assert.deepEqual(accountingAlertKinds(source,{classification:{industryIds:[]}}),['DIRECTION']);
 for(const officialClassification of [null,{industryIds:[]}])assert.deepEqual(accountingAlertKinds(source,{linkedCompany:{subscriberOrgId:9},officialClassification,classification:{industryIds:[3]}}),['DIRECTION','PARTNER_INDUSTRY']);
 assert.deepEqual(accountingAlertKinds(source,{linkedCompany:{subscriberOrgId:9},officialClassification:{industryIds:[2]},classification:{industryIds:[3]}}),['DIRECTION']);
 assert.deepEqual(accountingAlertKinds({...source,code:{base:{...source.code.base,expenseType:{code:'FUNDS'}}}},{classification:{industryIds:[3]}}),['DIRECTION','PARTNER_INDUSTRY']);
 for(const industry of [{code:'FUNDS'},{code:'TYPE_CUSTOM',partnerRole:{code:'FINANCE'}},{code:'TYPE_CUSTOM',partnerRole:{code:'FUNDS'}}]){
  for(const base of [{...source.code.base,industryLinks:[{systemIndustryId:1,industry}]}]){
   assert.deepEqual(accountingAlertKinds({...source,code:{base}},{classification:{industryIds:[3]}}),['DIRECTION']);
   assert.deepEqual(accountingAlertKinds({...source,direction:'IN',code:{base}},{classification:{industryIds:[3]}}),[]);
  }
 }
 assert.deepEqual(accountingAlertKinds({...source,code:{base:{...source.code.base,industryLinks:[{systemIndustryId:1,industry:{partnerRole:{code:'FINANCE'}}},{systemIndustryId:2,industry:{partnerRole:{code:'LOGISTICS'}}}]}}},{classification:{industryIds:[3]}}),['DIRECTION'],'any explicit finance association exempts industry matching while direction remains checked');
 assert.deepEqual(accountingAlertKinds({...source,code:{base:{...source.code.base,serviceType:{code:'EQUIPMENT',nameKo:'재무',partnerRole:{code:'MANAGEMENT'}}}}},{classification:{industryIds:[3]}}),['DIRECTION','PARTNER_INDUSTRY']);
});
test('finance exemption uses current explicit industries and ignores historical company, type and base FKs',()=>{
 const base={id:1,serviceTypeId:2,cashDirection:'IN',industryLinks:[{systemIndustryId:2,industry:{partnerRole:{code:'MATERIAL_SUPPLIER'}}}]};
 for(const financial of [{code:'FUNDS'},{code:'LOCAL_FINANCE',partnerRole:{code:'FINANCE'}},{code:'LOCAL_FINANCE',expenseType:{code:'FUNDS'}}]){
  for(const code of [{base,serviceType:financial},{base,serviceType:{systemDefault:financial}},{base:{...base,serviceType:financial}},{base:{...base,expenseType:financial}},{base:{...base,industryLinks:[{systemIndustryId:2,industry:{expenseType:financial}}]}}]){
   const before=structuredClone(code);
   assert.equal(isFinancialAccountingCode(code),false);assert.equal(isInternalFundsCode(code),false);
   assert.deepEqual(accountingAlertKinds({code,direction:'OUT'},{classification:{industryIds:[3]}}),['DIRECTION','PARTNER_INDUSTRY']);
   assert.deepEqual(code,before);
  }
 }
 const ordinary={base,code:'LNCE',nameEn:'Loan Collection',serviceType:{nameKo:'재무',systemDefault:{partnerRole:{code:'MATERIAL_SUPPLIER'}}}};
 assert.equal(isFinancialAccountingCode(ordinary),false,'display names and code prefixes never grant finance access');
 assert.deepEqual(accountingAlertKinds({code:ordinary,direction:'OUT'},{classification:{industryIds:[3]}}),['DIRECTION','PARTNER_INDUSTRY']);
});

test('missing current industries are unknown and never inferred from a historical industry',()=>{
 for(const industryLinks of [undefined,[]]){
  const code={serviceType:{code:'FUNDS'},base:{serviceTypeId:1,serviceType:{code:'FUNDS'},cashDirection:'OUT',industryLinks}};
  assert.equal(isFinancialAccountingCode(code),false);
  assert.deepEqual(accountingAlertKinds({code,direction:'OUT'},{classification:{industryIds:[3]}}),[]);
  assert.deepEqual(accountingAlertKinds({code,direction:'IN'},{classification:{industryIds:[3]}}),['DIRECTION']);
 }
});

test('current financial links retain the exception in both helpers while direction checks stay active',()=>{
 for(const industry of [{code:'FUNDS'},{partnerRole:{code:'FINANCE'}},{partnerRole:{code:'FUNDS'}}]){
  const code={base:{cashDirection:'OUT',industryLinks:[{systemIndustryId:7,industry}]},serviceType:{code:'OFFICE'}};
  assert.equal(isFinancialAccountingCode(code),true);assert.equal(isInternalFundsCode(code),true);
  assert.deepEqual(accountingAlertKinds({code,direction:'IN'},{classification:{industryIds:[3]}}),['DIRECTION']);
 }
});

test('actual company-scoped sources, company-wide acknowledgement, current-state revisions, immutable ledger and active membership',async()=>{
 const f=await changeApprovalFixture({registration:true}),db=f.db;try{
  const s=await seedChangeApproval(db),org=s.company.id;
  const peer=await db.employee.create({data:{orgId:org,name:'Peer administrator',orgRole:'ADMIN',gradeId:s.people.admin.gradeId,status:'ACTIVE'}});
  const peer2=await db.employee.create({data:{orgId:org,name:'Second administrator',orgRole:'ADMIN',gradeId:s.people.admin.gradeId,status:'ACTIVE'}});
  const base=await db.transactionCodeBase.findUnique({where:{id:s.code.baseId}});
  await db.accountingCodeIndustry.upsert({where:{baseId_systemIndustryId:{baseId:base.id,systemIndustryId:base.serviceTypeId}},create:{baseId:base.id,systemIndustryId:base.serviceTypeId},update:{}});
  await db.transactionCodeBase.update({where:{id:base.id},data:{cashDirection:'IN'}});
  const fixtureExpense=await db.$transaction(tx=>registerExpenseRequest(tx,org,s.people.admin.id,currentExpenseInput(s,{partnerOrgId:s.vendor.id,requestDate:'2026-11-05',remark:'Insurance alert review',clientKey:randomUUID(),items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0',details:{reference:'ALERT-TEST',evidenceFile:'stored.pdf'}}]})),{timeout:30000});
  const row=await postDocumentLedgerEntry(db,s,org,'admin@example.test',s.account.id,await appLedgerRow(db,s,{clientKey:randomUUID(),transactionDate:'2026-11-05',direction:'OUT',amount:'10',remark:'Saved amount',accountingCodeId:s.code.id,counterparty:{kind:'PARTNER',id:s.vendor.id}},{expense:fixtureExpense}));
  const alertSourceId=(await db.bankLedgerEvidenceAllocation.findFirst({where:{entryId:row.id}})).id;
  const sourceIndustry=await db.settingServiceDefault.findUnique({where:{id:base.serviceTypeId}}),otherIndustry=await db.settingServiceDefault.create({data:{code:'ALERT_OTHER',nameEn:'Other industry',nameKo:'Other',nameVi:'Other',partnerRoleId:sourceIndustry.partnerRoleId,entryMode:'GENERAL'}});
  await db.$transaction(tx=>saveClassification(tx,org,s.vendor.id,s.people.admin.id,{revision:0,roleIds:[sourceIndustry.partnerRoleId],industryIds:[otherIndustry.id]}));
  const initial=await listAccountingAlerts(db,org,s.people.admin.id,permissions);assert.equal(initial.total,4);assert.ok(initial.rows.some(item=>item.sourceKind==='EXPENSE'&&item.kind==='PARTNER_INDUSTRY'));
  const grouped=await listAccountingAlerts(db,org,s.people.admin.id,permissions,{group:'document'});
  assert.equal(grouped.total,2,'group by actual document path before pagination');
  assert.equal(grouped.rows.flatMap(row=>row.findings).length,initial.total);
  const expenseGroup=grouped.rows.find(row=>row.sourceKind==='EXPENSE');
  assert.equal(expenseGroup.findings.length,2,'different reasons remain visible together');
  await assert.rejects(acknowledgeAccountingAlert(db,org,s.people.admin.id,permissions,expenseGroup.findings.map(row=>row.signature),'/bank-ledger/edit/wrong'),/CHANGED/);
  await assert.rejects(acknowledgeAccountingAlert(db,org,s.people.admin.id,permissions,[expenseGroup.findings[0].signature,'f'.repeat(64)],expenseGroup.path),/CHANGED/);
  assert.equal((await listAccountingAlerts(db,org,s.people.admin.id,permissions)).total,4,'a stale batch changes nothing');
  const request=await requestChangeApproval(db,org,s.people.junior.id,{menu:'BANK_LEDGER',operation:'DELETE',sourceKind:'ledger',sourceId:row.id,payload:{},reason:'Duplicate',clientKey:randomUUID()});
  const during=await listAccountingAlerts(db,org,peer.id,permissions);
  assert.ok(during.rows.filter(item=>item.sourceId===alertSourceId).every(item=>item.pendingOperation==='DELETE'));
  await assert.rejects(acknowledgeAccountingAlert(db,org,peer.id,permissions,during.rows.find(item=>item.sourceId===alertSourceId).signature),/ACCOUNTING_ALERT_PENDING/,'a request opened after review cannot be acknowledged');
  assert.ok(during.rows.filter(item=>item.sourceKind==='EXPENSE').every(item=>item.pendingOperation===null));
  const pendingGroup=(await listAccountingAlerts(db,org,peer.id,permissions,{group:'document'})).rows.find(item=>item.path===during.rows.find(row=>row.sourceId===alertSourceId).path);
  await assert.rejects(acknowledgeAccountingAlert(db,org,peer.id,permissions,pendingGroup.findings.map(item=>item.signature),pendingGroup.path),/ACCOUNTING_ALERT_PENDING/);
  assert.equal((await listAccountingAlerts(db,org,peer.id,permissions)).total,4,'pending batch preserves all unreviewed findings');
  assert.ok(during.rows.every(item=>!('payload' in item)&&!('reason' in item)&&!('requestedByEmployeeId' in item)));
  assert.deepEqual(during.rows.map(item=>item.signature).sort(),initial.rows.map(item=>item.signature).sort());
  await decideChangeApproval(db,org,s.people.senior.id,request.id,{decision:'REJECTED',reason:'Keep original'});
  assert.ok((await listAccountingAlerts(db,org,peer.id,permissions)).rows.every(item=>item.pendingOperation===null));
  await assert.rejects(listAccountingAlerts(db,s.other.id,s.people.admin.id,permissions),/ACCESS_DENIED/);
  assert.ok((await listAccountingAlerts(db,org,s.people.admin.id,{ledger:true,expense:false})).rows.every(item=>item.sourceKind==='LEDGER'));
  const alert=initial.rows.find(item=>item.sourceId===alertSourceId&&item.kind==='DIRECTION');
  await assert.rejects(acknowledgeAccountingAlert(db,s.other.id,s.people.admin.id,permissions,alert.signature),/ACCESS_DENIED/);
  await acknowledgeAccountingAlert(db,org,s.people.admin.id,permissions,alert.signature);
  assert.equal((await listAccountingAlerts(db,org,peer.id,permissions)).total,3,'an individual review receipt closes the alert company-wide without a legacy receipt');
  assert.equal((await listAccountingAlerts(db,org,peer.id,permissions,{status:'ALL'})).rows.find(row=>row.signature===alert.signature).confirmed,true);
  const legacyKey='ACCOUNTING_ALERT_ACK:'+org+':'+alert.signature;
  await db.systemSetting.create({data:{key:legacyKey,value:{signature:alert.signature,orgId:org,actorId:s.people.admin.id,decision:'NO_ISSUE'}}});
  assert.equal((await listAccountingAlerts(db,org,s.people.admin.id,permissions)).total,3,'the original signer keeps their own historical acknowledgement');
  assert.equal((await listAccountingAlerts(db,org,peer.id,permissions)).total,3,'historical company reviews also hide the alert for peers');
  const acknowledged=await acknowledgeAccountingAlert(db,org,s.people.admin.id,permissions,alert.signature);
  assert.equal(acknowledged.review.actorName,s.people.admin.name);assert.equal(acknowledged.review.decision,'NO_ISSUE');assert.equal(acknowledged.review.finding.expectedDirection,alert.expectedDirection);assert.equal(acknowledged.review.finding.actualDirection,alert.actualDirection);assert.equal(acknowledged.review.finding.partyName,alert.partyName);
  const repeated=await acknowledgeAccountingAlert(db,org,s.people.admin.id,permissions,alert.signature);
  assert.equal(repeated.review.acknowledgedAt,acknowledged.review.acknowledgedAt,'a retry preserves the actual review time');
  let reviews=await accountingAlertReviews(db,org,permissions,alert.path);
  assert.equal(reviews.reviews.length,1);assert.equal(reviews.reviews[0].actorName,s.people.admin.name);assert.deepEqual(reviews.reviews[0].finding,acknowledged.review.finding);
  await assert.rejects(accountingAlertReviews(db,s.other.id,permissions,alert.path),/SOURCE_NOT_FOUND/);
  await assert.rejects(accountingAlertReviews(db,org,{ledger:false,expense:false,invoice:false},alert.path),/SOURCE_NOT_FOUND/);
  assert.equal((await listAccountingAlerts(db,org,s.people.admin.id,permissions)).total,3);
  assert.equal((await listAccountingAlerts(db,org,peer.id,permissions)).total,3,'a review closes the alert for every employee in the company');
  await acknowledgeAccountingAlert(db,org,peer.id,permissions,alert.signature);
  reviews=await accountingAlertReviews(db,org,permissions,alert.path);assert.equal(reviews.reviews.length,2,'retain each reviewer separately');
  await db.employee.update({where:{id:peer.id},data:{name:'Renamed employee'}});
  assert.equal((await accountingAlertReviews(db,org,permissions,alert.path)).reviews.find(review=>review.actorId===peer.id).actorName,peer.name,'review keeps the name recorded at review time');
  assert.equal((await listAccountingAlerts(db,org,peer.id,permissions)).total,3);
  assert.equal((await listAccountingAlerts(db,org,peer2.id,permissions)).total,3);
  assert.equal(await db.systemSetting.count({where:{key:{startsWith:'ACCOUNTING_ALERT_ACK_USER:'+org+':'}}}),2);assert.ok(await db.systemSetting.findUnique({where:{key:legacyKey}}),'retain historical company receipt');
  await db.transactionCodeBase.update({where:{id:base.id},data:{cashDirection:'BOTH'}});assert.equal((await listAccountingAlerts(db,org,s.people.admin.id,permissions)).total,2);
  assert.equal((await accountingAlertReviews(db,org,permissions,alert.path)).reviews.length,2,'source corrections do not erase previous reviews');
  await assert.rejects(acknowledgeAccountingAlert(db,org,s.people.admin.id,permissions,alert.signature),/CHANGED/);
  await db.transactionCodeBase.update({where:{id:base.id},data:{cashDirection:'OUT'}});assert.equal((await listAccountingAlerts(db,org,s.people.admin.id,permissions)).total,2);
  await db.transactionCodeBase.update({where:{id:base.id},data:{cashDirection:'IN',industryRevision:{increment:1}}});assert.equal((await listAccountingAlerts(db,org,s.people.admin.id,permissions)).total,4,'a newly changed code basis must reappear even if it returns to an earlier direction');await db.transactionCodeBase.update({where:{id:base.id},data:{cashDirection:'OUT'}});
  await db.$transaction(tx=>saveClassification(tx,org,s.vendor.id,s.people.admin.id,{revision:1,roleIds:[sourceIndustry.partnerRoleId],industryIds:[sourceIndustry.id]}));assert.equal((await listAccountingAlerts(db,org,s.people.admin.id,permissions)).total,0);
  await db.$transaction(tx=>saveClassification(tx,org,s.vendor.id,s.people.admin.id,{revision:2,roleIds:[sourceIndustry.partnerRoleId],industryIds:[otherIndustry.id]}));const changed=await listAccountingAlerts(db,org,s.people.admin.id,permissions);assert.equal(changed.total,2);
  const financeRole=await db.partnerRole.upsert({where:{code:'FINANCE'},create:{code:'FINANCE',nameKo:'재무',nameEn:'Finance',nameVi:'Tài chính'},update:{}});
  const localFinance=await db.settingServiceDefault.create({data:{code:'ALERT_LOCAL_FINANCE',nameEn:'Local finance',nameKo:'Local finance',nameVi:'Local finance',partnerRoleId:financeRole.id,entryMode:'GENERAL'}});
  await db.outsourcingServiceType.update({where:{id:s.code.serviceTypeId},data:{systemDefaultId:localFinance.id}});
  assert.equal((await listAccountingAlerts(db,org,s.people.admin.id,permissions)).total,2,'historical company finance FK must not suppress warnings from current industry links');
  await db.transactionCodeBase.update({where:{id:base.id},data:{cashDirection:'IN'}});
  const localFinanceAlerts=await listAccountingAlerts(db,org,s.people.admin.id,permissions);
  assert.ok(localFinanceAlerts.rows.some(row=>row.kind==='DIRECTION'));assert.ok(localFinanceAlerts.rows.some(row=>row.kind==='PARTNER_INDUSTRY'));
  await db.transactionCodeBase.update({where:{id:base.id},data:{cashDirection:'OUT'}});
  await db.outsourcingServiceType.update({where:{id:s.code.serviceTypeId},data:{systemDefaultId:sourceIndustry.id}});
  assert.equal((await listAccountingAlerts(db,org,s.people.admin.id,permissions)).total,2);
  await db.settingServiceDefault.update({where:{id:sourceIndustry.id},data:{partnerRoleId:financeRole.id}});
  await db.accountingCodeIndustry.upsert({where:{baseId_systemIndustryId:{baseId:base.id,systemIndustryId:sourceIndustry.id}},create:{baseId:base.id,systemIndustryId:sourceIndustry.id},update:{}});
  const nonFinancial=await db.settingServiceDefault.create({data:{code:'ALERT_NON_FINANCE',nameEn:'Nonfinancial link',nameKo:'Nonfinancial',nameVi:'Nonfinancial',partnerRoleId:sourceIndustry.partnerRoleId,entryMode:'GENERAL'}});await db.accountingCodeIndustry.create({data:{baseId:base.id,systemIndustryId:nonFinancial.id}});
  assert.equal((await listAccountingAlerts(db,org,s.people.admin.id,permissions)).total,0,'financial transactions do not require the counterparty to operate in finance');
  await db.transactionCodeBase.update({where:{id:base.id},data:{cashDirection:'IN'}});
  const financeAlerts=await listAccountingAlerts(db,org,s.people.admin.id,permissions);assert.ok(financeAlerts.total>0);assert.ok(financeAlerts.rows.some(alert=>alert.kind==='DIRECTION'));assert.ok(!financeAlerts.rows.some(alert=>alert.kind==='PARTNER_INDUSTRY'));
  const batchGroups=await listAccountingAlerts(db,org,s.people.admin.id,permissions,{group:'document'});
  const batch=batchGroups.rows[0],signatures=batch.findings.map(row=>row.signature);
  await acknowledgeAccountingAlert(db,org,s.people.admin.id,permissions,signatures,batch.path);
  const batchHistory=await accountingAlertReviews(db,org,permissions,batch.path);
  await acknowledgeAccountingAlert(db,org,s.people.admin.id,permissions,signatures,batch.path);
  assert.deepEqual(await accountingAlertReviews(db,org,permissions,batch.path),batchHistory,'batch retry preserves original receipts');
  assert.ok((await listAccountingAlerts(db,org,peer.id,permissions)).rows.every(row=>!signatures.includes(row.signature)),'batch closes every displayed finding company-wide');
  await db.employee.update({where:{id:s.people.admin.id},data:{status:'SUSPENDED'}});await assert.rejects(acknowledgeAccountingAlert(db,org,s.people.admin.id,permissions,changed.rows[0].signature),/ACCESS_DENIED/);await assert.rejects(listAccountingAlerts(db,org,s.people.admin.id,permissions),/ACCESS_DENIED/);
  const retained=await db.bankLedgerEntry.findUnique({where:{id:row.id}});assert.equal(retained.amount.toString(),'10');assert.equal(retained.voidedAt,null);assert.equal(retained.evidenceNumber,fixtureExpense.managementNumber+' #1');
  await db.employee.update({where:{id:s.people.junior.id},data:{orgRole:'OPERATOR'}});
  await assert.rejects(listAccountingAlerts(db,org,s.people.junior.id,permissions),/ACCESS_DENIED/);
  await assert.rejects(acknowledgeAccountingAlert(db,org,s.people.junior.id,permissions,changed.rows[0].signature),/ACCESS_DENIED/);
  const handlers=new Map(),app={get:(p,h)=>handlers.set('GET '+p,h),post:(p,h)=>handlers.set('POST '+p,h)};
  registerAccountingAlertRoutes(app,db,{requireOrgRole:async()=>({organization:s.company}),actorId:()=>s.people.senior.id,canAccess:async()=>false});let error;try{await handlers.get('GET /dashboard/accounting-alerts')({query:{}},{setHeader(){},json(){assert.fail('denied response must contain no data');}});}catch(value){error=value;}assert.equal(error.status,403);
 }finally{await f.close();}
});
