import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{accountBalanceReport,outstandingReport,loadAccountOverview,accountReportToday,shiftReportDate}=require('../backend/dist/services/accountOverview.js');
const {Prisma}=require('../backend/node_modules/@prisma/client');
const {registerBankLedgerRoutes}=require('../backend/dist/services/bankLedger');
const {attachLedgerActorNames}=require('../backend/dist/services/ledgerActors');
import {formatLedgerAmount} from '../frontend/src/utils/bankLedgerMoney.mjs';
import {accountCashflowItems,accountCashflowTotal,accountCashflowNet,cashflowSegments,categorizeCashflow} from '../frontend/src/utils/accountCashflow.mjs';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';

test('payables show each outstanding request with its payment date, main code and original totals',()=>{
 const line=(id,amount,code)=>({id,currency:'VND',amount,description:code,transactionCode:{base:{code}}});
 const request={partnerOrgId:7,partner:{name:'Vendor'},scheduledPaymentDate:'2026-11-20'};
 const result=outstandingReport([], [{...request,id:1,managementNumber:'EXP-1',items:[line('a','100','BTH'),line('b','200','CUT')]},{...request,id:2,managementNumber:'EXP-2',items:[line('c','30','MRK')]}],[{expenseItemId:'b',amount:'50'}]);
 assert.deepEqual(result.payableRows.map(row=>[row.number,row.date,row.representativeCode,row.lines,row.debt,row.matched,row.balance]),[
  ['EXP-1','2026-11-20','CUT',['BTH','CUT'],'300','50','250'],['EXP-2','2026-11-20','MRK',['MRK'],'30','0','30'],
 ]);
 assert.equal(result.outstandingTotals[0].payable,'280');
});

test('cashflow groups by role without duplicating amounts across multiple industries',()=>{
 const role={id:1,nameEn:'Outsourcing'},industry={id:10,nameEn:'Cutting',partnerRole:role};
 const group=(itemKey,industries,amount)=>({itemKey,industries,direction:'OUT',currencyCode:'VND',entries:[{amount,direction:'OUT'}]});
 const rows=categorizeCashflow([group('BASE:1',[industry],12),group('BASE:2',[industry,{...industry,id:11}],30),group('BASE:3',[industry,{id:12,partnerRole:{id:2}}],8)],{unclassified:{nameEn:'Unclassified'}});
 assert.equal(rows[0].sourceIndustry.id,10);
 assert.equal(rows[1].sourceIndustry.itemKey,'INDUSTRIES:10:11');
 const items=accountCashflowItems(rows,'','VND');
 assert.equal(items.find(row=>row.itemKey==='ROLE:1').out,'42');
 assert.equal(items.find(row=>row.itemKey==='ROLES:1:2').out,'8');
 assert.equal(accountCashflowTotal(items,'OUT','VND'),'50');
});

test('finance and banking classifications remain visible in stable groups and count interest once',()=>{
 const funds={id:98,nameKo:'자금',nameEn:'Funds',nameVi:'Vốn',partnerRole:{id:6,nameKo:'재무',nameEn:'Finance',nameVi:'Tài chính'}};
 const banking={id:119,nameKo:'은행',nameEn:'Banking',nameVi:'Ngân hàng',partnerRole:{id:13,nameKo:'금융기관',nameEn:'Financial Institution',nameVi:'Tổ chức tài chính'}};
 const group=(industries,amount)=>({itemKey:'BASE:21',industries,direction:'IN',currencyCode:'VND',entries:[{amount,direction:'IN',accountId:'bank',code:'INTE'}]});
 const original=[group([funds,banking],'1622'),group([banking,funds,banking],'193')],snapshot=JSON.stringify(original);
 const classified=categorizeCashflow(original,{unclassified:{nameKo:'구분 미확정'}});
 for(const row of classified){
  assert.equal(row.itemKey,'ROLES:6:13');assert.equal(row.nameKo,'재무 · 금융기관');
  assert.equal(row.nameEn,'Finance · Financial Institution');assert.equal(row.nameVi,'Tài chính · Tổ chức tài chính');
  assert.equal(row.sourceIndustry.itemKey,'INDUSTRIES:98:119');assert.equal(row.sourceIndustry.nameKo,'자금 · 은행');
 }
 const items=accountCashflowItems(classified,'','VND');assert.equal(items.length,1);assert.equal(items[0].in,'1815');assert.equal(items[0].entries.length,2);
 assert.equal(JSON.stringify(original),snapshot);
 const unknown=categorizeCashflow([group([],'1'),group([{id:10,nameKo:'미지정'}],'2')],{unclassified:{nameKo:'구분 미확정'}});
 assert.ok(unknown.every(row=>row.itemKey==='UNCLASSIFIED'));
});

test('cashflow excludes internal account transfers and exchanges while retaining bank fees',()=>{
 const {accountCashFlowReport}=require('../backend/dist/services/accountOverview.js');
 const account={id:'a',currencyCode:'VND'};
 const entry=(id,code,extra={})=>({id,accountId:'a',direction:'OUT',amount:'100',accountingCode:code?{base:{id,code}}:null,...extra});
 const report=accountCashFlowReport([account],[entry(1,'FXC'),entry(2,'IBT'),entry(3,null,{counterpartyAccountId:'b'}),entry(4,null,{internalTransferSourceId:'a1'}),entry(5,'BNF')]);
 assert.deepEqual(report.map(row=>[row.code,row.amount]),[['BNF','100']]);
});

test('cashflow classifies actual paid expense items and fee rows independently without duplicating totals',()=>{
 const {accountCashFlowReport}=require('../backend/dist/services/accountOverview.js');
 const role={id:1,nameEn:'Production'},finance={id:2,nameEn:'Finance'};
 const code=(id,partnerRole)=>({id,code:'C'+id,base:{id,code:'B'+id,serviceType:{id,partnerRole}}});
 const entries=[{id:'expense',accountId:'a',direction:'OUT',amount:'100',allocations:[
  {id:'a1',expenseItemId:'c1',amount:'30',expenseItem:{transactionCodeId:1,transactionCode:code(1,role)}},
  {id:'a2',expenseItemId:'c2',amount:'60',expenseItem:{transactionCodeId:2,transactionCode:code(2,finance)}},
  {id:'a3',expenseItemId:'c3',amount:'5',expenseItem:{transactionCodeId:null}},
 ],settlementLines:[{id:'fee',kind:'FEE',amount:'5',accountingCode:code(3,finance)}]},
 {id:'receipt',accountId:'a',direction:'IN',amount:'90',accountingCode:code(1,role),settlementLines:[{id:'fee2',kind:'FEE',amount:'10',accountingCode:code(3,finance)}]}];
 const groups=accountCashFlowReport([{id:'a',currencyCode:'USD'}],entries);
 const items=accountCashflowItems(categorizeCashflow(groups,{unclassified:{nameEn:'Unknown'}}),'','USD');
 assert.equal(accountCashflowTotal(items,'IN','USD'),'100.00');
 assert.equal(accountCashflowTotal(items,'OUT','USD'),'110.00');
 assert.equal(accountCashflowNet(items,'USD'),'-10.00');
 assert.equal(accountCashflowNet([],'VND'),'0');
 assert.equal(accountCashflowNet([{native:[{direction:'IN',currencyCode:'USD',balance:'9007199254740993.01'},{direction:'OUT',currencyCode:'USD',balance:'9007199254740993.00'}]}],'USD'),'0.01');
 assert.equal(accountCashflowNet([{native:[{direction:'IN',currencyCode:'USD',balance:'1.00'}]}],'VND'),null);
 assert.equal(items.find(row=>row.itemKey==='ROLE:1').out,'30.00');
 assert.equal(items.find(row=>row.itemKey==='ROLE:2').out,'75.00');
 assert.equal(items.find(row=>row.itemKey==='UNCODED').out,'5.00');
 assert.deepEqual(groups.find(row=>row.itemKey==='UNCODED').entries.map(row=>[row.id,row.itemId]),[['expense','a3']]);
});

test('real database overview scopes monthly cash flows, excludes voids and leaves ledger records unchanged',async()=>{
 const f=await changeApprovalFixture();try{
  const db=f.db,s=await seedChangeApproval(db),today=accountReportToday(),{accountHistoryPeriod}=require('../backend/dist/services/accountOverview.js'),start=accountHistoryPeriod(today,1).start;
  const add=(date,amount,extra={})=>db.bankLedgerEntry.create({data:{orgId:s.company.id,accountId:s.account.id,clientKey:crypto.randomUUID(),transactionDate:date,direction:'IN',amount,purpose:'Test receipt',evidenceNumber:'receipt.pdf',createdBy:'admin@example.test',accountingCodeId:s.code.id,counterpartyOrgId:s.vendor.id,counterpartyName:'Vendor',...extra}});
  await add(start,'10.01');await add(today,'20.02');await add(shiftReportDate(start,-1),'50');await add(today,'900',{voidedAt:new Date(),voidedBy:'admin@example.test',voidReason:'Duplicate'});
  const foreign=await db.bankLedgerAccount.create({data:{orgId:s.other.id,clientKey:crypto.randomUUID(),bankName:'Other',accountNumber:'002',accountHolder:'Other',currencyCode:'USD',openingDate:'0001-01-01',openingBalance:'0',createdBy:'other@example.test'}});
  const otherVendor=await db.organization.create({data:{name:'Other vendor',type:'LOGISTICS_PROVIDER',ownerOrgId:s.other.id}});
  await db.bankLedgerEntry.create({data:{orgId:s.other.id,accountId:foreign.id,clientKey:crypto.randomUUID(),transactionDate:today,direction:'IN',amount:'9999',purpose:'Other',evidenceNumber:'other.pdf',createdBy:'other@example.test',counterpartyOrgId:otherVendor.id,counterpartyName:'Vendor'}});
  await db.partnerContact.create({data:{orgId:s.company.id,entityId:s.vendor.id,updatedByEmployeeId:s.people.admin.id,mode:'LOCAL',data:{name:'CURRENT VENDOR NAME'}}});
  const before=await db.bankLedgerEntry.findMany({orderBy:{id:'asc'}}),report=await loadAccountOverview(db,s.company.id,{months:1});
  assert.ok(report.cashflowGroups[0].entries.every(row=>row.counterparty==='CURRENT VENDOR NAME'));
  assert.equal(report.historyStart,start);assert.equal(report.cashflowGroups.length,1);assert.equal(report.cashflowGroups[0].amount,'30.03');assert.equal(report.cashflowGroups[0].baseId,s.code.baseId);assert.equal(report.cashflowGroups[0].entries.length,2);assert.equal(report.accounts[0].currentBalance,'80.03');assert.equal(report.movementAccounts[0].totalIn,'30.03');
  const year=await loadAccountOverview(db,s.company.id,{months:12});assert.equal(year.cashflowGroups[0].amount,'80.03');assert.deepEqual(await db.bankLedgerEntry.findMany({orderBy:{id:'asc'}}),before);
 }finally{await f.close();}
});

test('calendar periods use 1/3/6/12 actual months including leap days and clamped month ends',()=>{
 const {accountHistoryPeriod}=require('../backend/dist/services/accountOverview.js');
 assert.deepEqual(accountHistoryPeriod('2026-11-17',1),{months:1,start:'2026-10-18',end:'2026-11-17',days:31});
 assert.equal(accountHistoryPeriod('2026-11-17',3).start,'2026-08-18');
 assert.equal(accountHistoryPeriod('2026-11-17',6).start,'2026-05-18');
 assert.equal(accountHistoryPeriod('2024-03-31',1).start,'2024-03-01');
 assert.equal(accountHistoryPeriod('2024-03-01',12).days,366);
 for(const n of [0,2,30,60,13,'bad'])assert.throws(()=>accountHistoryPeriod('2026-11-17',n),/LEDGER_INVALID_RANGE/);
});

test('cash flows group actual code bases across VAT variants, retain entries and native currency and convert precisely',()=>{
 const {accountCashFlowReport}=require('../backend/dist/services/accountOverview.js');
 const accounts=[{id:'a',displayName:'USD cash',currencyCode:'USD'},{id:'b',displayName:'VND bank',currencyCode:'VND'}],base={id:1,code:'ZIP',nameEn:'Zipper'},entry=(id,accountId,direction,amount,code)=>({id,accountId,direction,amount,accountingCode:code,transactionDate:'2026-11-16'});
 const groups=accountCashFlowReport(accounts,[entry('1','a','IN','10.01',{id:11,code:'ZIP0',base}),entry('2','a','IN','20.02',{id:12,code:'ZIP8',base}),entry('3','b','IN','25000',{id:13,code:'ZIP10',base}),entry('4','a','OUT','5.03',{id:11,code:'ZIP0',base}),entry('5','a','OUT','2',{id:14,code:'OTHER',base:{id:2,code:'OTHER',nameEn:'Zipper'}}),entry('6','b','OUT','100',null)]);
 assert.equal(groups.length,5);assert.equal(groups.find(row=>row.itemKey==='BASE:1'&&row.currencyCode==='USD'&&row.direction==='IN').amount,'30.03');
 const items=accountCashflowItems(groups,'','USD',{USD:'1',VND:'25000'}),zip=items.find(row=>row.itemKey==='BASE:1');
 assert.equal(zip.in,'31.03');assert.equal(zip.out,'5.03');assert.equal(zip.net,'26.00');assert.equal(zip.entries.length,4);assert.deepEqual(zip.entries.map(row=>row.code),['ZIP0','ZIP8','ZIP10','ZIP0']);assert.equal(items.length,3);
 assert.equal(accountCashflowTotal(items,'IN','USD',{USD:'1',VND:'25000'}),'31.03');
 assert.equal(accountCashflowItems(groups,'a','USD',{}).find(row=>row.itemKey==='BASE:1').in,'30.03');
 assert.equal(accountCashflowItems(groups,'','USD',{}).find(row=>row.itemKey==='BASE:1').in,null);
 const slices=cashflowSegments(items,'out');assert.equal(slices.length,2);assert.equal(slices.at(-1).end,Math.PI*1.5);
 assert.throws(()=>accountCashFlowReport(accounts,[entry('x','foreign','IN','1',null)]),/LEDGER_ACCOUNT_NOT_FOUND/);
 const large=accountCashFlowReport(accounts,[entry('large','a','IN','9007199254740993.99',null),entry('small','a','IN','0.01',null)]);
 assert.equal(large[0].amount,'9007199254740994.00');assert.equal(accountCashflowItems(large,'','USD',{})[0].in,'9007199254740994.00');
});

test('monthly movements use calendar boundaries, leap years and account names without changing current history',()=>{
 const {accountMovementPeriod}=require('../backend/dist/services/accountOverview.js');
 assert.deepEqual(accountMovementPeriod('2024-02','2026-11-06'),{month:'2024-02',start:'2024-02-01',end:'2024-02-29'});
 assert.equal(accountMovementPeriod('2025-02','2026-11-06').end,'2025-02-28');
 assert.equal(accountMovementPeriod('2026-11','2026-11-06').end,'2026-11-06');
 for(const value of ['2026-12','2026-13','2026-1','invalid'])assert.throws(()=>accountMovementPeriod(value,'2026-11-06'),/LEDGER_INVALID_RANGE/);
 const flows=[{accountId:'a',transactionDate:'2026-09-30',direction:'IN',_sum:{amount:'900'}},{accountId:'a',transactionDate:'2026-10-01',direction:'IN',_sum:{amount:'50'}},{accountId:'a',transactionDate:'2026-10-31',direction:'OUT',_sum:{amount:'20'}},{accountId:'a',transactionDate:'2026-11-01',direction:'IN',_sum:{amount:'700'}}];
 const period=accountBalanceReport([{id:'a',displayName:'Operating account',bankName:'Bank',accountNumber:'123',currencyCode:'USD',openingDate:'2026-01-01',openingBalance:'0',currentBalance:'130'}],flows,'2026-10-31');
 assert.equal(period.accounts[0].name,'Operating account');assert.equal(period.accounts[0].beginningBalance,'100.00');assert.equal(period.accounts[0].totalIn,'50.00');assert.equal(period.accounts[0].totalOut,'20.00');assert.equal(period.accounts[0].change,'30.00');assert.equal(period.accounts[0].currentBalance,'130.00');
 const unnamed=accountBalanceReport([{id:'b',bankName:'Bank',accountNumber:'456',currencyCode:'VND',openingDate:'2026-01-01',openingBalance:'0',currentBalance:'0'}],[],'2026-10-31');assert.equal(unnamed.accounts[0].name,'Bank / 456');
});

test('overview API requires a real company member and its separate configured policy feature',async()=>{
 for(const [role,features,system,expected] of [['ADMIN',['ACCOUNT_OVERVIEW'],false,true],['ADMIN',['BANK_LEDGER'],false,false],['ACCOUNTANT',['ACCOUNT_OVERVIEW','BANK_LEDGER'],false,true],['ACCOUNTANT',['ACCOUNT_OVERVIEW'],true,true],['OPERATOR',['ACCOUNT_OVERVIEW'],false,true],['WORKER',['ACCOUNT_OVERVIEW'],false,true],['WORKER',['BANK_LEDGER'],false,false],['OPERATOR',[],false,false],['INVALID',['ACCOUNT_OVERVIEW'],false,false],[null,['ACCOUNT_OVERVIEW'],true,false]]){
  const routes=new Map();let reached=0,status;
  registerBankLedgerRoutes(new Proxy({},{get:(_,method)=>(path,handler)=>routes.set(method+' '+path,handler)}),{$transaction:async()=>{reached++;throw Error('REPORT_REACHED');}}, {requireOrgRole:async()=>({organization:{id:7,type:'MANUFACTURER'},employee:role?{id:10,orgRole:role}:null,systemUser:system?{systemRole:'SYSTEM_ADMIN'}:null}),loadPolicy:async()=>({policy:{MANUFACTURER:{[role||'ADMIN']:features}}})});
  const response={status(code){status=code;return this;},json(){return this;}};
  const run=routes.get('get /bank-ledger/overview')({query:{}},response);
  if(expected)await assert.rejects(run,/REPORT_REACHED/);else {await run;assert.equal(status,403);status=null;await routes.get('get /bank-ledger/exchange-rates')({query:{}},response);assert.equal(status,403);}assert.equal(reached,expected?1:0);
 }
});
test('ledger writers resolve only unambiguous employees in the current company, including inactive writers',async()=>{
 let calls=0;const db={employee:{findMany:async({where,select})=>{calls++;assert.equal(where.orgId,7);assert.equal('status' in where,false);assert.deepEqual(select,{email:true,name:true});return [{email:'writer@example.com',name:'Writer name'},{email:'duplicate@example.com',name:'A'},{email:'DUPLICATE@example.com',name:'B'}];}}};
 const result=await attachLedgerActorNames(db,7,[{createdBy:'WRITER@example.com',settlementLines:[{createdBy:'missing@example.com'}]},{createdBy:'duplicate@example.com'},{createdBy:'legacy-script'}]);
 assert.equal(result[0].createdByName,'Writer name');assert.equal(result[0].createdBy,'WRITER@example.com');assert.equal(result[0].settlementLines[0].createdByName,null);assert.equal(result[1].createdByName,null);assert.equal(result[2].createdByName,null);assert.equal(calls,1);
 assert.equal(formatLedgerAmount('12345678901234567890','VND'),'₫12,345,678,901,234,567,890');assert.equal(formatLedgerAmount('0','USD'),'$0.00');
});

function validateQuery(modelName,query){
 const model=Prisma.dmmf.datamodel.models.find(row=>row.name===modelName);
 for(const kind of ['select','include'])for(const [key,value] of Object.entries(query?.[kind]||{})){
  const field=model.fields.find(row=>row.name===key);
  assert.ok(field,`${modelName}.${key} does not exist`);
  if(kind==='include')assert.equal(field.kind,'object',`${modelName}.${key} is not a relation`);
  if(value&&typeof value==='object')validateQuery(field.type,value);
 }
}

test('overview reads real Prisma relations and resolves daily counterparties only within the authenticated company',async()=>{
 const asOf=accountReportToday(),yesterday=shiftReportDate(asOf,-1),orgId=7,lookups=[],ranges=[];
 const entries=[
  {id:'file',accountId:'a',direction:'IN',amount:'10',purpose:'File',allocations:[],settlementLines:[]},
  {id:'invoice',accountId:'a',direction:'IN',amount:'20',purpose:'Invoice',allocations:[{invoiceId:'inv'}],settlementLines:[{id:'fee',kind:'FEE',amount:'1.25',purpose:'Fee'}]},
  {id:'expense',accountId:'a',direction:'OUT',amount:'30',purpose:'Expense',allocations:[{expenseItemId:'cost'},{expenseItemId:'cost'}],settlementLines:[]},
  {id:'missing',accountId:'a',direction:'IN',amount:'1',purpose:'Missing',allocations:[{invoiceId:'foreign'},{expenseItemId:'missing'}],settlementLines:[]},
 ];
 const tx={
  expensePaymentSchedule:{findMany:async query=>{validateQuery('ExpensePaymentSchedule',query);assert.equal(query.where.orgId,orgId);return [];}},
  payrollPayableItem:{findMany:async query=>{validateQuery('PayrollPayableItem',query);assert.equal(query.where.orgId,orgId);return [];}},
  accountingOpeningItem:{findMany:async()=>[]},bankLedgerAccount:{findMany:async query=>{assert.equal(query.where.orgId,orgId);return [{id:'a',currencyCode:'USD',openingDate:'2026-01-01',openingBalance:'100',bankName:'Bank',createdAt:new Date(),entityAccount:null}];}},
  organizationBankAccount:{findMany:async query=>{assert.deepEqual(query.where,{orgId,entityId:orgId});return [];}},
  bankLedgerEntry:{groupBy:async query=>{ranges.push(query.where.transactionDate);assert.equal(query.where.orgId,orgId);assert.equal(query.where.voidedAt,null);return [];},findMany:async query=>{validateQuery('BankLedgerEntry',query);if(query.select){assert.equal(query.where.orgId,orgId);assert.equal(query.where.voidedAt,null);assert.equal(query.where.transactionDate.lte,asOf);assert.ok(query.where.transactionDate.gte<asOf);return [];}assert.deepEqual(query.where,{orgId,voidedAt:null,transactionDate:yesterday});return entries;}},
  invoice:{findMany:async query=>{validateQuery('Invoice',query);assert.equal(query.where.sellerOrgId,orgId);if(!query.where.id)return [];lookups.push('invoice');assert.deepEqual(query.where.id.in,['inv','foreign']);return [{id:'inv',buyer:{name:'Buyer'}}];}},
  partnerTransactionCost:{findMany:async query=>{validateQuery('PartnerTransactionCost',query);assert.equal(query.where.orgId,orgId);assert.deepEqual(query.where.id.in,['cost','missing']);lookups.push('expense');return [{id:'cost',expenseRequest:{payeeEmployee:{name:'Employee'}}}];}},
  expenseRequest:{findMany:async query=>{validateQuery('ExpenseRequest',query);assert.equal(query.where.orgId,orgId);return [];}},
  bankLedgerEvidenceAllocation:{findMany:async query=>{validateQuery('BankLedgerEvidenceAllocation',query);assert.equal(query.where.orgId,orgId);return [];}},
 };
 const db={$transaction:async callback=>callback(tx)};
 const report=await loadAccountOverview(db,orgId);
 assert.equal(report.orgId,orgId);assert.equal(report.transactions[0].counterparty,'');assert.equal(report.transactions[1].counterparty,'Buyer');assert.equal(report.transactions[2].counterparty,'Employee');assert.equal(report.transactions[3].counterparty,'');assert.equal(report.transactions[1].settlementLines[0].amount,'1.25');assert.deepEqual(lookups.sort(),['expense','invoice']);
 entries.splice(0);lookups.splice(0);assert.equal((await loadAccountOverview(db,orgId,{days:180})).transactions.length,0);assert.deepEqual(lookups,[]);assert.equal(ranges.at(-1).gte,shiftReportDate(asOf,-179));assert.equal(ranges.at(-1).lte,asOf);
});
test('account report uses actual closing balances, fills all 30 days and keeps opening balances and currencies separate',()=>{
 const accounts=[{id:'usd',currencyCode:'USD',bankName:'Bank',accountNumber:'1',openingDate:'2026-01-01',openingBalance:'100',currentBalance:'1090'},{id:'vnd',currencyCode:'VND',displayName:'Cash',openingDate:'2026-10-20',openingBalance:'1000',currentBalance:'1500'}];
 const flows=[{accountId:'usd',transactionDate:'2026-10-29',direction:'IN',_sum:{amount:'990'}},{accountId:'vnd',transactionDate:'2026-10-22',direction:'IN',_sum:{amount:'500'}}];
 const report=accountBalanceReport(accounts,flows,'2026-10-30');assert.equal(report.history.length,30);assert.equal(report.history[0].date,'2026-10-01');assert.equal(report.history.at(-1).date,'2026-10-30');assert.equal(report.accounts[0].beginningBalance,'100.00');assert.equal(report.accounts[0].yesterdayIn,'990.00');assert.equal(report.accounts[0].change,'990.00');
 assert.equal(report.history.find(row=>row.date==='2026-10-19').accounts[1].balance,'0');assert.equal(report.history.find(row=>row.date==='2026-10-20').accounts[1].balance,'1000');assert.equal(report.history.at(-1).currencyTotals[1].balance,'1500');assert.equal(report.currencyTotals.length,2);
});
test('month boundary history retains negative balances and exact amounts above Number precision',()=>{
 const report=accountBalanceReport([{id:'a',currencyCode:'USD',openingDate:'0001-01-01',openingBalance:'0',currentBalance:'9007199254740993.99'}],[{accountId:'a',transactionDate:'2026-10-31',direction:'IN',_sum:{amount:'9007199254741000.00'}}],'2026-11-01');
 assert.equal(report.yesterdayAccounts[0].currentBalance,'9007199254740993.99');assert.equal(report.yesterdayAccounts[0].beginningBalance,'-6.01');
 assert.equal(report.yesterday,'2026-10-31');assert.equal(report.accounts[0].currentBalance,'9007199254740993.99');assert.equal(report.accounts[0].totalIn,'0.00');assert.equal(report.history[0].accounts[0].balance,'-6.01');
});
test('outstanding uses real partner/currency keys, avoids installment double counting and never adds separate invoice receipts twice',()=>{
 const invoices=[{id:'old',buyerOrgId:1,currencyCode:'USD',status:'ISSUED',invoiceNumber:'INV-1',receivableAdded:'300',buyer:{name:'Buyer'},credits:[],payments:[{kind:'RECEIPT',amount:'300'}]},{id:'new',buyerOrgId:1,currencyCode:'USD',status:'ISSUED',invoiceNumber:'INV-2',receivableAdded:'700',buyer:{name:'Buyer'},credits:[],payments:[]},{id:'cancelled',buyerOrgId:2,currencyCode:'USD',status:'CANCELLED',invoiceNumber:'INV-3',receivableAdded:'900',buyer:{name:'Other'},credits:[],payments:[]}];
 const requests=[{id:1,partnerOrgId:3,partner:{name:'Vendor'},managementNumber:'EXP-1',items:[{id:'c1',currency:'USD',amount:'100'},{id:'c2',currency:'VND',amount:'1000'}]}];
 const report=outstandingReport(invoices,requests,[{invoiceId:'new',amount:'1000'},{expenseItemId:'c1',amount:'100'},{expenseItemId:'c2',amount:'200'}]);
 assert.equal(report.receivables[0].balance,'0.00');assert.equal(report.receivables[0].hasUnlinkedReceipt,true);assert.equal(report.receivables[0].separateReceived,'300.00');assert.equal(report.payables.length,1);assert.equal(report.payables[0].balance,'800');assert.equal(report.outstandingTotals.find(row=>row.currencyCode==='USD').receivable,'0.00');
});

test('employee payables remain separate from partners with the same numeric ID and other employees',()=>{
 const request=(id,partnerOrgId,payeeEmployeeId)=>({id,partnerOrgId,payeeEmployeeId,payeeEmployee:{name:'Employee '+id},partner:partnerOrgId?{name:'Vendor'}:null,items:[{id:'c'+id,currency:'VND',amount:'100'}]});
 const report=outstandingReport([],[request(1,3,null),request(2,null,3),request(3,null,4)],[]);
 assert.equal(report.payables.length,3);assert.deepEqual(report.payables.map(r=>r.partyKind),['PARTNER','EMPLOYEE','EMPLOYEE']);assert.equal(report.outstandingTotals[0].payable,'300');
});

test('outstanding details reconcile cash, write-off, fee, refund and opening offsets across invoice revisions', async()=>{
 const {outstandingGroups,decimal}=await import('../frontend/src/utils/outstandingGroups.mjs');
 const make=(id,buyerOrgId,code='USD')=>({id,invoiceNumber:id,buyerOrgId,buyer:{name:'Same'},currencyCode:code,status:'ISSUED',credits:[],payments:[],receivableAdded:'1000',snapshot:{fields:{expectedCollectionDate:'2026-12-28'}}});
 const invoices=[make('current',1),{...make('old',1),status:'SUPERSEDED'},make('other',2),make('vnd',1,'VND')];
 invoices[0].rootInvoiceId='old';
 invoices[0].cashScheduleEvents=[{scheduledDate:'2027-01-03'}];
 const {receivableRows}=outstandingReport(invoices,[],[
  {invoiceId:'old',amount:'250',entry:{id:'a',direction:'IN',transactionDate:'2026-12-12',bankFee:'10',writeOffAmount:'40',account:{currencyCode:'USD'}}},
  {invoiceId:'current',amount:'20',entry:{id:'b',direction:'OUT',transactionDate:'2026-12-13',account:{currencyCode:'USD'}}}
 ],[{invoiceId:'current',amount:'50'}]);
 const {groups,totals}=outstandingGroups(receivableRows);
 assert.equal(groups.length,3);
 const group=groups.find(g=>g.rows[0].number==='current');
 assert.equal(group.rows[0].documentId,'current');
 assert.equal(group.rows[0].dueDate,'2027-01-03');
 assert.deepEqual(group.rows[0].entries.map(e=>e.entryId),['a','b']);
 assert.deepEqual([group.cash,group.adjustment,group.balance].map(decimal),['180.0000','100.0000','720.0000']);
 assert.equal(decimal(totals.find(t=>t.currencyCode==='USD').balance),'1720.0000');
 assert.equal(decimal(totals.find(t=>t.currencyCode==='VND').balance),'1000.0000');
});
test('expense payment splits use the next unpaid installment and one linked bank entry per document',async()=>{
 const {cashPlanRows}=require('../backend/dist/services/accountOverview.js');
 const {outstandingGroups,decimal}=await import('../frontend/src/utils/outstandingGroups.mjs');
 const request={id:'r',partnerOrgId:1,partner:{name:'Vendor'},managementNumber:'EXP',requestDate:'2026-12-01',items:[{id:'a',currency:'USD',amount:'200'},{id:'b',currency:'USD',amount:'50'}]};
 const entry={id:'shared',direction:'OUT',transactionDate:'2026-12-05',discountAmount:'10'};
 const allocations=[{expenseItemId:'a',paymentScheduleId:'first',amount:'100',entry},{expenseItemId:'b',amount:'50',entry}];
 const dates=[];
 cashPlanRows([],[request],allocations,[],[],['first','second'].map((id,i)=>({id,expenseItemId:'a',amount:'100',scheduledDate:'2026-12-'+(10+i)})),(key,date)=>dates.push(date));
 assert.deepEqual(dates,['2026-12-11']);
 const {payableRows}=outstandingReport([],[request],allocations);
 const [g]=outstandingGroups(payableRows).groups;
 assert.equal(g.rows[0].entries.length,1);
 assert.deepEqual([g.debt,g.cash,g.adjustment,g.balance].map(decimal),['250.0000','140.0000','10.0000','100.0000']);
});

test('customer credit does not cancel another customer’s balance in currency totals',async()=>{
 const {outstandingGroups}=await import('../frontend/src/utils/outstandingGroups.mjs');
 const item={party:'Same name',currencyCode:'USD',debt:'100',balance:'100',matched:'0'};
 const {groups,totals}=outstandingGroups([{...item,partyKey:'1'},{...item,partyKey:'2',balance:'-10',matched:'110'}]);
 assert.equal(groups.length,2);
 assert.deepEqual(totals.map(row=>row.balance),[1000000n,-100000n]);
});
