import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {allowsNoEvidence} from '../frontend/src/utils/accountingCode.mjs';
import {ledgerInputIssue} from '../frontend/src/utils/ledgerInputIssue.mjs';
const {resolveEvidence}=createRequire(import.meta.url)('../backend/dist/services/bankEvidence');
const body={evidenceType:'NONE',accountingCodeId:7,amount:'10',direction:'IN',counterparty:{kind:'PARTNER',id:2}};
const code=(baseCode='INT',industry='FUNDS')=>({isActive:true,base:{code:baseCode,isActive:true,industryLinks:[{industry:{code:industry}}]}});
test('new no-evidence entries are rejected even for previously allowed funds codes',async()=>{
 for(const row of [code(),code('FXC'),code('UTM'),code('GEN','LOGISTICS'),null,{...code(),base:{...code().base,isActive:false}}]){
  const allowed=allowsNoEvidence(row);
  const db={transactionCode:{findFirst:async query=>{assert.equal(query.where.ownerOrgId,11);assert.equal(query.where.isActive,true);return row;}}};
  await assert.rejects(resolveEvidence(db,11,{currencyCode:'USD'},body),/LEDGER_INVALID_EVIDENCE/);
 }
});
test('no evidence cannot carry a hidden document allocation and still requires a counterparty',async()=>{
 const db={transactionCode:{findFirst:async()=>code()}};
 await assert.rejects(resolveEvidence(db,11,{currencyCode:'USD'},{...body,expenseItems:[{itemId:1}]}),/LEDGER_INVALID_EVIDENCE/);
 const row={...body,entryKind:'BANK',accountId:'a'};
 assert.equal(ledgerInputIssue([row],[{id:'a',currencyCode:'USD'}],[],[]).field,'document');
 assert.equal(ledgerInputIssue([{...row,counterparty:null}],[{id:'a',currencyCode:'USD'}],[],[]).field,'counterparty');
});
