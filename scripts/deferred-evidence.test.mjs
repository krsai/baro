import test from 'node:test';
import assert from 'node:assert/strict';
import {stageEvidenceFile,uploadDeferredEvidence} from '../frontend/src/utils/deferredEvidence.mjs';
import {validDocumentEvidence} from '../frontend/src/utils/documentEvidence.mjs';

globalThis.FileReader=class {
 readAsDataURL(file){file.arrayBuffer().then(bytes=>{this.result='data:application/pdf;base64,'+Buffer.from(bytes).toString('base64');this.onload();}).catch(error=>this.onerror(error));}
};

test('staged files remain local until save and removing a staged file never uploads it',async()=>{
 const file=new File(['%PDF-1.7\nOriginal'],'Original.pdf',{type:'application/pdf'});
 const first=stageEvidenceFile(file),removed=stageEvidenceFile(file),requests=[];
 assert.equal(first.pendingFile,file);
 assert.equal(validDocumentEvidence([first]),true);
 assert.deepEqual(requests,[]);
 const saved=await uploadDeferredEvidence([first],async payload=>{requests.push(payload);return {path:first.path,reference:''};});
 assert.equal(requests.length,1);assert.equal(requests[0].clientKey,first.path.split('/')[2]);
 assert.equal(Buffer.from(requests[0].contentBase64,'base64').toString(),'%PDF-1.7\nOriginal');
 assert.equal(saved[0].pendingFile,undefined);assert.notEqual(requests[0].clientKey,removed.path.split('/')[2]);
 assert.equal(first.pendingFile,file,'saving never mutates the retry input');
});

test('partial and uncertain upload retries preserve identities and exact bytes',async()=>{
 const files=[stageEvidenceFile(new File(['%PDF-one'],'one.pdf')),stageEvidenceFile(new File(['%PDF-two'],'two.pdf'))];
 const calls=[],ready=[];let fail=true;
 const upload=async payload=>{calls.push(payload);if(payload.fileName==='two.pdf'&&fail)throw Object.assign(Error('network'),{status:503});return {path:`/nas-evidence/${payload.clientKey}/${payload.fileName}`,reference:''};};
 await assert.rejects(uploadDeferredEvidence(files,upload,(original,saved)=>ready.push([original,saved])),/network/);
 assert.equal(ready.length,1);fail=false;
 const retried=await uploadDeferredEvidence(files,upload);
 assert.deepEqual(calls[0],calls[2]);assert.deepEqual(calls[1],calls[3]);
 assert.equal(retried.length,2);assert.ok(retried.every(item=>!item.pendingFile));
 const count=calls.length;await uploadDeferredEvidence(retried,upload);assert.equal(calls.length,count);
});

test('expense legacy paths can be replaced by an attachment but cannot be cleared alone',()=>{
 const previous=[{path:'C:/old.pdf',reference:'OLD'}];
 const pending=stageEvidenceFile(new File(['%PDF-new'],'new.pdf'));
 assert.equal(validDocumentEvidence([pending],previous,true),true);
 assert.equal(validDocumentEvidence([],previous,true),false);
 assert.equal(validDocumentEvidence([{path:'C:/other.pdf',reference:''}],previous,true),false);
 assert.equal(validDocumentEvidence([pending],previous),false,'other document owners retain the original policy');
});
