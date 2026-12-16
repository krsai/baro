import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{parse}=require('../frontend/node_modules/@babel/parser'),traverse=require('../frontend/node_modules/@babel/traverse').default;
test('query tables use a shared result frame and do not restore count-dependent dialogs',()=>{
 const failures=[];
 function scan(dir){for(const entry of readdirSync(dir,{withFileTypes:true})){
  const file=path.join(dir,entry.name);if(entry.isDirectory()){scan(file);continue;}if(!file.endsWith('.jsx'))continue;
  const source=readFileSync(file,'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']});
  traverse(ast,{JSXElement(p){
   const opening=p.node.openingElement,name=opening.name.name;
   if(['ListDetailDialog','LookupSearchDialog'].includes(name)&&opening.attributes.some(a=>a.name?.name==='fitContent'))failures.push(`${file}: count-dependent dialog height`);
   if(!['Table','table'].includes(name)||!opening.attributes.some(a=>a.name?.name==='data-table-kind'&&['records','lookup'].includes(a.value?.value)))return;
   if(!p.findParent(q=>q.isJSXElement()&&['TableContainer','ResultViewport'].includes(q.node.openingElement.name.name)))failures.push(`${file}:${opening.loc.start.line}: query table needs TableContainer or ResultViewport`);
  }});
 }}scan('frontend/src');assert.deepEqual(failures,[]);
});

test('category and list/detail workspaces retain shared independent scrolling',()=>{
 for(const file of ['components/HierarchyPanel.jsx','components/ShippingBills.jsx','pages/App/FreightQuotations.jsx','pages/App/EmployeeFeedback.jsx','pages/App/EmployeeFeedbackInbox.jsx','pages/App/system/SystemTextAcronyms.jsx']){
  assert.match(readFileSync('frontend/src/'+file,'utf8'),/<ListDetailLayout viewportBound /,file);
 }
});
