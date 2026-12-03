import test from 'node:test';
import assert from 'node:assert/strict';
import {approvalEvidenceText,approvalLineEvidenceText,approvalExpenseDescription,approvalExpenseHeading,isAccountingName} from '../frontend/src/utils/approvalPresentation.mjs';

test('code-only expense proposals show the persisted naming behavior instead of a false cleared description',()=>{
 const previous=Object.freeze({transactionCodeId:1,description:'Original accounting name'});
 assert.equal(approvalExpenseDescription(previous,{transactionCodeId:1}),'Original accounting name');
 assert.equal(approvalExpenseDescription(previous,{transactionCodeId:2,transactionCode:{code:'RMTE',base:{nameEn:'Repair and maintenance'}}}),'Repair and maintenance');
 assert.equal(approvalExpenseDescription(previous,null),undefined);
 assert.equal(approvalExpenseDescription(null,{description:'Additional expense'}),'Additional expense');
 assert.equal(isAccountingName('Repair and maintenance',{base:{nameEn:'Repair and maintenance'}}),true);
 assert.equal(isAccountingName('Actual free-text description',{base:{nameEn:'Repair and maintenance'}}),false);
 assert.equal(previous.description,'Original accounting name');
});

test('evidence presentation removes repeated identical text and question separators while preserving legacy originals',()=>{
 const evidence=Object.freeze([Object.freeze({reference:'KHÔNG CÓ',path:'KHÔNG CÓ'}),Object.freeze({reference:'Receipt 1',path:'C:\\Receipts\\Original.pdf'})]);
 assert.equal(approvalEvidenceText(evidence),'KHÔNG CÓ\nReceipt 1 · C:\\Receipts\\Original.pdf');
 assert.equal(evidence[0].path,'KHÔNG CÓ');
 assert.equal(approvalLineEvidenceText({details:{reference:'KHÔNG CÓ',evidenceFile:'KHÔNG CÓ'}},evidence),'');
 assert.equal(approvalLineEvidenceText({details:{reference:'Separate receipt'}},evidence),'Separate receipt');
 assert.equal(approvalEvidenceText([{reference:'Receipt',path:'/nas-evidence/12345678-1234-1234-1234-123456789abc/My%20File.pdf'}]),'Receipt · My File.pdf');
});

test('expense comparison headings identify saved code and description without manufacturing row names',()=>{
 const previous=Object.freeze({description:'Saved description',transactionCode:{code:'FRTV',base:{nameKo:'운송료',nameEn:'Freight',nameVi:'Cước vận chuyển'}}});
 const next={description:'Proposed description',transactionCode:{code:'NEWV',base:{nameEn:'New code'}}};
 for(const [language,name] of [['ko','운송료'],['en','Freight'],['vi','Cước vận chuyển']])assert.equal(approvalExpenseHeading(previous,next,language),'FRTV · '+name);
 assert.equal(approvalExpenseHeading(null,next,'en'),'NEWV · New code');
 assert.equal(approvalExpenseHeading({description:'Historical free text'},next),'Historical free text');
 assert.equal(approvalExpenseHeading(null,null),'—');
 assert.equal(previous.description,'Saved description');
});
