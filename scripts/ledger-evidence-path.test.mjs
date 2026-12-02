import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
import {validEvidencePath} from '../frontend/src/utils/evidenceReference.mjs';
import {ledgerInputIssue} from '../frontend/src/utils/ledgerInputIssue.mjs';
const require=createRequire(import.meta.url);
const {resolveEvidence}=require('../backend/dist/services/bankEvidence');
const {normalizeDocumentEvidence}=require('../backend/dist/services/documentEvidence');
const {validateAttachmentEvidence}=require('../backend/dist/services/evidenceAttachments');
const invalid=['/nas-evidence/550e8400-e29b-41d4-a716-446655440000/receipt.pdf','','X','receipt.pdf','folder/receipt.pdf','C:receipt.pdf','C:\\','\\\\server\\share','/receipts/','/a/../receipt.pdf','/a/./receipt.pdf','https://example.com/','https://user:pass@example.com/receipt.pdf','https://example.com/bad%xx','javascript:alert(1)','/receipt.pdf\nX','/bad\u0000.pdf'];
const valid=['C:\\Evidence\\receipt.pdf','D:/Evidence/Receipt.pdf','\\\\server\\share\\receipt.pdf','/receipts/receipt.pdf','https://example.com/receipt.pdf?download=1','"C:\\Evidence Files\\receipt.pdf"',"'/receipts/receipt.pdf'"];
test('full paths only, with matching frontend/backend syntax and no network or filesystem probing',async()=>{
 assert.equal(readFileSync('frontend/src/utils/evidenceReference.mjs','utf8'),readFileSync('backend/src/utils/evidencePath.js','utf8'));
 for(const path of [...invalid,...valid]){
  const expected=valid.includes(path);assert.equal(validEvidencePath(path),expected,JSON.stringify(path));
  const row={entryKind:'BANK',clientKey:'main',accountId:'bank',amount:'10',accountingCodeId:1,evidenceType:'FILE',evidenceNumber:path,counterparty:{kind:'PARTNER',id:2}};
  assert.equal(ledgerInputIssue([row],[{id:'bank',currencyCode:'USD'}],[])?.field,expected?undefined:'evidence');
  if(expected){
   const [file]=normalizeDocumentEvidence([{path}]);assert.equal(validEvidencePath(file.path),true);
   await assert.rejects(resolveEvidence({},1,{currencyCode:'USD'},row),/LEGACY_EVIDENCE_READ_ONLY/);
  }else if(path.startsWith('/nas-evidence/')){
   const files=normalizeDocumentEvidence([{path}]);
   await assert.rejects(validateAttachmentEvidence({evidenceAttachment:{findFirst:async()=>null}},1,files,'BANK_LEDGER'),/EVIDENCE_FILE_NOT_FOUND/);
  }else{
   assert.throws(()=>normalizeDocumentEvidence([{path}]),/LEDGER_FILE_REQUIRED/);
  }
 }
});
test('internal transfer evidence remains separate from file paths',async()=>{
 const result=await resolveEvidence({},1,{currencyCode:'USD'},{evidenceType:'FILE',evidenceNumber:'IBT:transfer-key',amount:'10',counterparty:{kind:'ACCOUNT',id:'owned-account'}});
 assert.equal(result.evidenceNumber,'IBT:transfer-key');
 await assert.rejects(resolveEvidence({},1,{currencyCode:'USD'},{evidenceType:'FILE',evidenceNumber:'IBT:fake',amount:'10',counterparty:{kind:'PARTNER',id:2}}),/LEGACY_EVIDENCE_READ_ONLY/);
});
