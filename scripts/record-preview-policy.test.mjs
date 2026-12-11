import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {parse}=require('../frontend/node_modules/@babel/parser');
const traverse=require('../frontend/node_modules/@babel/traverse').default;

test('record previews declare their role and delegate gestures to the shared row',()=>{
 const failures=[];
 const roles=new Set(['preview','lookup-single','lookup-multiple']);
 const validRole=node=>node?.type==='StringLiteral'?roles.has(node.value):node?.type==='JSXExpressionContainer'?validRole(node.expression):node?.type==='ConditionalExpression'&&validRole(node.consequent)&&validRole(node.alternate);
 const scan=directory=>{for(const entry of readdirSync(directory,{withFileTypes:true})){
  const file=directory+'/'+entry.name;if(entry.isDirectory()){scan(file);continue;}if(!file.endsWith('.jsx'))continue;
  const ast=parse(readFileSync(file,'utf8'),{sourceType:'module',plugins:['jsx']});
  traverse(ast,{JSXOpeningElement(p){
   const node=p.node,name=node.name.name,attr=key=>node.attributes.find(row=>row.name?.name===key),where=file+':'+node.loc.start.line;
   if(file.endsWith('/RecordInteraction.jsx'))return;
   if(['lookup','preview'].includes(attr('data-record-interaction')?.value?.value))failures.push(where+' Use RecordPreviewRow with an explicit role.');
   if(name==='RecordPreviewRow'){
    if(!validRole(attr('interactionRole')?.value))failures.push(where+' Declare preview, lookup-single or lookup-multiple.');
    for(const key of ['onClick','onDoubleClick','onFocus','onBlur','onKeyDown','onKeyDownCapture','onPointerDown','onPointerCancel','onPointerMove','onPointerEnter','onMouseEnter','onMouseOver'])if(attr(key))failures.push(where+' Do not override shared preview gestures: '+key);
   }
   const record=attr('data-record-interaction')||name==='RecordRow'||name==='RecordPreviewRow';
   if(record)for(const key of ['onPointerMove','onPointerEnter','onMouseEnter','onMouseOver'])if(attr(key))failures.push(where+' Pointer movement must not change a record preview.');
  }});
 }};
 scan('frontend/src');assert.deepEqual(failures,[]);
});
