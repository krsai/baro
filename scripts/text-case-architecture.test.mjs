import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import ts from '../backend/node_modules/typescript/lib/typescript.js';

const transforms=new Set(['toUpperCase','toLowerCase','toLocaleUpperCase','toLocaleLowerCase','titleCaseWords','titleCasePartyBlock','personMasterName','normalizeTextValue','normalizeTextField','billPortLabel']);
const displayAttributes=new Set(['value','defaultValue','title','children','label','aria-label','getOptionLabel','getLabel','renderOption','renderValue','renderCell']);
const comparisons=new Set([ts.SyntaxKind.EqualsEqualsToken,ts.SyntaxKind.EqualsEqualsEqualsToken,ts.SyntaxKind.ExclamationEqualsToken,ts.SyntaxKind.ExclamationEqualsEqualsToken,ts.SyntaxKind.LessThanToken,ts.SyntaxKind.LessThanEqualsToken,ts.SyntaxKind.GreaterThanToken,ts.SyntaxKind.GreaterThanEqualsToken]);
function staticLanguageCaption(node){
 if(!ts.isPropertyAccessExpression(node.expression)||node.expression.name.text!=='toUpperCase'||!ts.isIdentifier(node.expression.expression)||node.arguments.length)return false;
 const name=node.expression.expression.text;
 let owner=node.parent;
 while(owner&&!ts.isFunctionLike(owner))owner=owner.parent;
 if(!owner||!ts.isArrowFunction(owner)||owner.parameters.length!==1||owner.parameters[0].name.getText()!==name)return false;
 const call=owner.parent;
 return ts.isCallExpression(call)&&ts.isPropertyAccessExpression(call.expression)&&call.expression.name.text==='map'&&ts.isArrayLiteralExpression(call.expression.expression)&&call.expression.expression.elements.length>0&&call.expression.expression.elements.every(item=>ts.isStringLiteral(item)&&['ko','en','vi'].includes(item.text));
}
function displayTransforms(source,filename){
 const tree=ts.createSourceFile(filename,source,ts.ScriptTarget.Latest,true),found=[];
 function visit(node){
  if(ts.isPropertyAssignment(node)&&node.name.getText(tree)==='textTransform'&&ts.isStringLiteral(node.initializer)&&node.initializer.text!=='none'){
   let owner=node.parent;
   while(owner&&!ts.isJsxOpeningElement(owner)&&!ts.isJsxSelfClosingElement(owner)&&!ts.isSourceFile(owner))owner=owner.parent;
   if(owner&&(ts.isJsxOpeningElement(owner)||ts.isJsxSelfClosingElement(owner))&&/(?:Input|Field)$/.test(owner.tagName.getText(tree)))found.push(`${filename}:${tree.getLineAndCharacterOfPosition(node.getStart()).line+1} CSS textTransform masks the stored input value`);
  }
  if(ts.isCallExpression(node)){
   const method=ts.isPropertyAccessExpression(node.expression)?node.expression.name.text:ts.isIdentifier(node.expression)?node.expression.text:'';
   if(transforms.has(method)&&!staticLanguageCaption(node)){
    let current=node.parent,comparison=false;
    while(current&&!ts.isSourceFile(current)){
     if(ts.isBinaryExpression(current)&&comparisons.has(current.operatorToken.kind))comparison=true;
     if(ts.isElementAccessExpression(current)&&current.argumentExpression.pos<=node.pos&&current.argumentExpression.end>=node.end)comparison=true;
     if(ts.isVariableDeclaration(current)&&/(?:status|payType|role|currency|mode|kind|gender|type|code|key|direction)/i.test(current.name.getText(tree)))comparison=true;
     if(ts.isCallExpression(current)&&ts.isPropertyAccessExpression(current.expression)&&['includes','test','some','every','find','findIndex','filter','indexOf'].includes(current.expression.name.text))comparison=true;
     if(ts.isCallExpression(current)&&ts.isIdentifier(current.expression)&&['text','t','translate','getUiMessage','getStaticOptionLabel'].includes(current.expression.text))comparison=true;
     if(ts.isJsxExpression(current)){
      const owner=current.parent;
      if(ts.isJsxAttribute(owner)){
       if(!displayAttributes.has(owner.name.getText(tree)))break;
      }else if(ts.isJsxElement(owner)&&owner.openingElement.tagName.getText(tree)==='InputLabel')break; // authored UI captions
      if(!comparison)found.push(`${filename}:${tree.getLineAndCharacterOfPosition(node.getStart()).line+1} ${method}`);
      break;
     }
     current=current.parent;
    }
   }
  }
  ts.forEachChild(node,visit);
 }
 visit(tree);return found;
}

test('the display audit detects case rewriting while allowing input handlers and comparisons',()=>{
 assert.equal(displayTransforms('const x=<span>{row.name.toUpperCase()}</span>;','sample.jsx').length,1);
 assert.equal(displayTransforms('const x=<Input value={billPortLabel(row.origin)}/>;','sample.jsx').length,1);
 assert.equal(displayTransforms('const x=<Input getOptionLabel={row=>titleCaseWords(row.name)}/>;','sample.jsx').length,1);
 assert.equal(displayTransforms('const x=<TextField value={row.name} inputProps={{style:{textTransform:"uppercase"}}}/>;','sample.jsx').length,1);
 assert.deepEqual(displayTransforms('const x=<Input onChange={e=>save(e.target.value.toUpperCase())} disabled={row.status.toUpperCase()==="DONE"}/>;','sample.jsx'),[]);
 assert.deepEqual(displayTransforms("const x=['ko','en','vi'].map(lang=><strong>{lang.toUpperCase()}</strong>);",'sample.jsx'),[]);
 assert.equal(displayTransforms('const x=rows.map(lang=><strong>{lang.toUpperCase()}</strong>);','sample.jsx').length,1);
 assert.equal(displayTransforms("const x=['ko'].map(lang=><strong>{row.name.toUpperCase()}</strong>);",'sample.jsx').length,1);
 assert.deepEqual(displayTransforms('const x=<Box>{items.map(()=>{const previewDirection=previewKind.toLowerCase();return <Chart direction={previewDirection}/>;})}</Box>;','sample.jsx'),[]);
});

test('all app sources keep case transformations out of stored-value presentation',context=>{
 const failures=[];let files=0;
 const walk=dir=>{for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
  const filename=path.join(dir,entry.name);
  if(entry.isDirectory())walk(filename);
  else if(/\.(?:[cm]?js|jsx|ts|tsx)$/.test(filename)){
   files++;failures.push(...displayTransforms(fs.readFileSync(filename,'utf8'),filename));
  }
 }};
 walk('frontend/src');walk('backend/src');
 context.diagnostic(`Audited ${files} app source files; comparison/identifier normalization stays separate from stored-value presentation.`);
 assert.deepEqual(failures,[],'Render saved values verbatim and move case policy to common input/storage boundaries.');
});
