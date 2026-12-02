import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const {auditExpenseEvidence,evidenceFields}=createRequire(import.meta.url)('../backend/scripts/audit-expense-evidence.js');
const {Prisma}=createRequire(import.meta.url)('../backend/node_modules/@prisma/client');
const changeRequestId='fbcc86ac-bd3a-4554-8e6f-911df57fcb0b';
test('provenance redacts saved paths/text and distinguishes omitted and empty evidence',()=>{
 const fields=evidenceFields({evidenceFiles:null,items:[{details:{reference:'KHÔNG CÓ',evidenceFile:'private/receipt.pdf'}}]});
 assert.equal(fields[0].empty,true);
 assert.equal(fields[1].containsNoneMarker,true);
 assert.equal(fields[2].containsNoneMarker,false);
 assert.ok(!JSON.stringify(fields).includes('private'));
 assert.ok(!JSON.stringify(fields).includes('KHÔNG'));
 assert.deepEqual(evidenceFields({}),[]);
 assert.notEqual(fields[0].digest,evidenceFields({evidenceFiles:[]})[0].digest);
});
test('audit uses exact company/source FKs in a read-only transaction and never guesses an attachment',async()=>{
 const calls=[];
 const tx={
  $executeRawUnsafe:async sql=>calls.push(sql),
  changeApprovalRequest:{findFirst:async query=>{assert.deepEqual(query.where,{id:changeRequestId,orgId:1,menu:'EXPENSE'});return {expenseRequestId:42,status:'PENDING',beforeSnapshot:{document:{evidenceFiles:null}},payload:{},requestedByEmployeeId:7};}},
  expenseRequest:{findFirst:async query=>{assert.deepEqual(query.where,{id:42,orgId:1});const fields=new Set(Prisma.dmmf.datamodel.models.find(model=>model.name==='PartnerTransactionCost').fields.map(field=>field.name));for(const field of Object.keys(query.select.items.select))assert.ok(fields.has(field),'Invalid Prisma field: '+field);return {id:42,version:3,evidenceFiles:[],items:[{details:{evidenceFile:'KHÔNG CÓ'}}]};}},
  expenseRequestAudit:{findMany:async query=>{assert.deepEqual(query.where,{orgId:1,requestId:42});return [{id:'audit',actorId:7,version:1,beforeSnapshot:{},afterSnapshot:{evidenceFiles:[{path:'private/original.pdf'}]}}];}},
  evidenceAttachmentLink:{findMany:async query=>{assert.deepEqual(query.where,{orgId:1,OR:[{expenseRequestId:42},{changeRequestId}]});return [{attachmentId:'linked',attachment:{status:'READY'}}];}},
  evidenceSourceUse:{findMany:async query=>{assert.deepEqual(query.where,{orgId:1,requestId:42});return [{sourceId:'source'}];}},
  evidenceSource:{findMany:async query=>{assert.deepEqual(query.where,{orgId:1,id:{in:['source']}});return [{id:'source',path:'private/source.pdf',reference:'private-reference'}];}},
 };
 const report=await auditExpenseEvidence({$transaction:fn=>fn(tx)},1,changeRequestId);
 assert.deepEqual(calls,['SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY']);
 assert.equal(report.current.displayOrigin,'document.evidenceFiles');
 assert.equal(report.correctionApplied,false);
 assert.equal(report.history[0].actorId,7);
 assert.equal(report.attachmentLinks[0].attachmentId,'linked');
 assert.ok(!JSON.stringify(report).includes('private'));
});
test('missing exact request stops instead of querying unrelated documents',async()=>{
 const tx={$executeRawUnsafe:async()=>{},changeApprovalRequest:{findFirst:async()=>null}};
 await assert.rejects(auditExpenseEvidence({$transaction:fn=>fn(tx)},1,changeRequestId),/CHANGE_NOT_FOUND/);
});
