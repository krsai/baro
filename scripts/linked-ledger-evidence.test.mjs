import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {randomUUID} from 'node:crypto';
import {changeApprovalFixture,seedChangeApproval} from './helpers/change-approval-fixture.mjs';
import {currentExpenseInput} from './helpers/ready-evidence.mjs';
import {postDocumentLedgerEntry} from './helpers/document-ledger-fixture.mjs';
import {mergedLedgerEvidence,ledgerEvidenceSelection} from '../frontend/src/utils/linkedLedgerEvidence.mjs';
const require=createRequire(import.meta.url);
const {linkedLedgerEvidence}=require('../backend/dist/services/linkedLedgerEvidence');
const {registerExpenseRequest}=require('../backend/dist/services/expenseRequest');

test('approved expense evidence follows real payment allocations without copying files or mutating sources',async()=>{
 const f=await changeApprovalFixture({registration:true});try{
  const db=f.db,s=await seedChangeApproval(db),org=s.company.id,actor=s.people.admin.id;
  const request=await db.$transaction(tx=>registerExpenseRequest(tx,org,actor,currentExpenseInput(s,{automaticRequestDate:true,partnerOrgId:s.vendor.id,clientKey:randomUUID(),items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'100',vatRate:'0',details:{}}]})));
  const query={expenseItemIds:JSON.stringify([request.items[0].id])};
  const before=await db.expenseRequest.findUnique({where:{id:request.id}}),links=await db.evidenceAttachmentLink.count();
  const preview=await linkedLedgerEvidence(db,org,actor,query);
  assert.deepEqual((await linkedLedgerEvidence(db,org,actor,{expenseRequestIds:JSON.stringify([request.id])})).documents,preview.documents,'installment selection shows evidence before allocation input');
  assert.equal(preview.documents.length,1);assert.equal(preview.documents[0].kind,'EXPENSE');
  assert.deepEqual(preview.documents[0].files,[s.expenseEvidence]);
  assert.equal(preview.documents[0].sourcePath,'/outsourcing-record/edit/request/'+request.id);
  const entry=await postDocumentLedgerEntry(db,org,s.people.admin.email,s.account.id,{clientKey:randomUUID(),transactionDate:'2026-12-02',direction:'OUT',amount:'100',purpose:'Expense payment',evidenceType:'EXPENSE',expenseItems:[{itemId:request.items[0].id,amount:'100'}],counterparty:{kind:'PARTNER',id:s.vendor.id}});
  assert.deepEqual((await linkedLedgerEvidence(db,org,actor,{...query,entryId:entry.id})).documents,preview.documents);
  assert.deepEqual(await db.expenseRequest.findUnique({where:{id:request.id}}),before);
  assert.equal(await db.evidenceAttachmentLink.count(),links,'reading/payment does not clone expense attachments');
  await assert.rejects(linkedLedgerEvidence(db,org,actor,{expenseItemIds:'["missing"]'}),/LEDGER_INVALID_EVIDENCE/);
  await assert.rejects(linkedLedgerEvidence(db,s.other.id,actor,query),/LEDGER_ACCESS_DENIED/);
  await assert.rejects(linkedLedgerEvidence(db,org,actor,{invoiceIds:'not-json'}),/LEDGER_INVALID_EVIDENCE/);
  const pending=await db.$transaction(tx=>registerExpenseRequest(tx,org,s.people.junior.id,currentExpenseInput(s,{approvalSelection:{requestReason:'Approve expense'},automaticRequestDate:true,partnerOrgId:s.vendor.id,clientKey:randomUUID(),items:[{transactionCodeId:s.code.id,currency:'USD',quantity:'1',unitPrice:'10',vatRate:'0',details:{}}]})));
  await assert.rejects(linkedLedgerEvidence(db,org,actor,{expenseRequestIds:JSON.stringify([pending.id])}),/LEDGER_INVALID_EVIDENCE/,'unapproved source is not available to draft transactions');
  assert.deepEqual(await linkedLedgerEvidence(db,org,actor,{}),{documents:[]},'unlink removes inherited evidence only');
 }finally{await f.close();}
});

test('linked proof route uses the ledger authorization gate before any database read',async()=>{
 const {registerBankLedgerRoutes}=require('../backend/dist/services/bankLedger');
 const routes=new Map(),app=Object.fromEntries(['get','post','put','delete'].map(method=>[method,(path,fn)=>routes.set(method+path,fn)]));
 const db=new Proxy({},{get(){throw Error('unauthorized database read');}});
 registerBankLedgerRoutes(app,db,{requireOrgRole:async()=>null});
 let replied=false;
 await routes.get('get/bank-ledger/evidence/linked')({query:{invoiceIds:'["private"]'}},{json(){replied=true;}});
 assert.equal(replied,false);
});

test('merged evidence preserves all origins, deduplicates direct/inherited files and keeps app invoices without attachments',()=>{
 const file={path:'/nas-evidence/550e8400-e29b-41d4-a716-446655440000/receipt.pdf',reference:'Receipt'};
 const expense={kind:'EXPENSE',id:1,number:'EXP-1',files:[file]},invoice={kind:'INVOICE',id:'invoice-id',number:'INV-1',appDocument:true,files:[]};
 const merged=mergedLedgerEvidence([file],[expense,{...expense,id:2},invoice]);
 assert.equal(merged.files.length,1);assert.equal(merged.files[0].origins.length,3);assert.deepEqual(merged.appDocuments,[invoice]);
 assert.deepEqual(mergedLedgerEvidence([],[]),{files:[],appDocuments:[]});
 assert.deepEqual(ledgerEvidenceSelection([{entryKind:'BANK',evidenceType:'EXPENSE',expenseItems:[{itemId:'a'},{itemId:'a'}]},{entryKind:'BANK',evidenceType:'INVOICE',document:{id:'b'}},{entryKind:'FEE',evidenceType:'INVOICE',document:{id:'ignored'}}]),{expenseRequestIds:[],expenseItemIds:['a'],invoiceIds:['b']});
});
