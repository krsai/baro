import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';

const require=createRequire(path.resolve('frontend/package.json')),{parse}=require('@babel/parser');
const root=path.resolve('frontend/src'),cache=new Map();
const component=name=>path.resolve(root,'components',name+'.jsx');
const page=name=>path.resolve(root,'pages/App',name+'.jsx');
function walk(node,visit){if(!node||typeof node!=='object')return;visit(node);for(const [key,value] of Object.entries(node)){if(['loc','start','end'].includes(key))continue;if(Array.isArray(value))value.forEach(child=>walk(child,visit));else if(value&&typeof value==='object')walk(value,visit);}}
function resolve(from,specifier){const target=path.resolve(path.dirname(from),specifier);return [target,target+'.jsx',target+'.js',target+'.mjs'].find(existsSync)||target;}
function load(file){
 if(cache.has(file))return cache.get(file);
 const source=readFileSync(file,'utf8'),ast=parse(source,{sourceType:'module',plugins:['jsx']}),imports=new Map(),bindings=new Map();
 for(const node of ast.program.body)if(node.type==='ImportDeclaration'&&node.source.value.startsWith('.'))for(const specifier of node.specifiers){imports.set(specifier.local.name,resolve(file,node.source.value));bindings.set(specifier.local.name,specifier.imported?.name||'default');}
 walk(ast,node=>{if(node.type!=='VariableDeclarator'||node.id.type!=='Identifier')return;walk(node.init,child=>{if(child.type==='CallExpression'&&child.callee.type==='Import'&&child.arguments[0]?.type==='StringLiteral'&&child.arguments[0].value.startsWith('.'))imports.set(node.id.name,resolve(file,child.arguments[0].value));});});
 const value={source,ast,imports,bindings};cache.set(file,value);return value;
}
function attribute(node,name){const value=node.attributes?.find(row=>row.type==='JSXAttribute'&&row.name.name===name)?.value;return value?.type==='JSXExpressionContainer'?value.expression:value;}
function jsxUses(file,target,exportName){const {ast,imports,bindings}=load(file),matches=[];walk(ast,node=>{if(node.type==='JSXOpeningElement'&&imports.get(node.name.name)===target&&(!exportName||bindings.get(node.name.name)===exportName))matches.push(node);});return matches;}
function assertUses(file,target,exportName){assert.ok(jsxUses(file,target,exportName).length,`${path.relative(root,file)} must reuse ${path.relative(root,target)}${exportName?' '+exportName:''}`);}
function sourceFiles(directory){return readdirSync(directory,{withFileTypes:true}).flatMap(entry=>{const file=path.join(directory,entry.name);return entry.isDirectory()?sourceFiles(file):/\.(jsx|js|mjs)$/.test(file)?[file]:[];});}

test('financial item sections cannot restore a heading/count API or a duplicated count banner',()=>{
 const file=component('DocumentItemsSection'),{ast}=load(file),fn=ast.program.body.find(node=>node.type==='ExportDefaultDeclaration')?.declaration;
 assert.equal(fn?.type,'FunctionDeclaration');assert.equal(fn.params.length,1);assert.equal(fn.params[0].type,'ObjectPattern');assert.deepEqual(fn.params[0].properties.map(row=>row.key?.name),['children','scrollable'],'the shared boundary accepts layout only, never heading or count input');
 const renders=[];walk(fn.body,node=>{if(node.type==='JSXElement')renders.push(node);});
 assert.equal(renders.length,1,'the item boundary contains its caller content without a separate heading');
 assert.deepEqual(renders[0].children.filter(node=>node.type!=='JSXText'||node.value.trim()).map(node=>node.type==='JSXExpressionContainer'?node.expression.name:node.type),['children']);
 const violations=[];
 for(const caller of sourceFiles(root)){
  if(!readFileSync(caller,'utf8').includes('DocumentItemsSection'))continue;
  for(const node of jsxUses(caller,file))for(const name of ['count','itemCount','title','label'])if(node.attributes.some(row=>row.type==='JSXAttribute'&&row.name.name===name))violations.push(`${path.relative(root,caller)}:${node.loc.start.line} passes obsolete ${name}`);
 }
 assert.deepEqual(violations,[],'financial count/title banners belong neither in shared sections nor their callers');
});

test('financial entry and review owners reuse shared sections and monetary summaries',()=>{
 const contracts=[
  [page('TransactionRequestEntry'),['DocumentEntryCard','DocumentEntryHeader','DocumentItemsSection','DocumentEntrySummary','DocumentCurrencyTotal']],
  [page('BankLedgerEntry'),['DocumentEntryHeader','DocumentItemsSection','DocumentEntrySummary','DocumentCurrencyTotal','LedgerEntryGrid']],
  [component('ShippingJobCharges'),['DocumentEntryCard','DocumentEntryHeader','DocumentItemsSection','DocumentEntrySummary','DocumentCurrencyTotal']],
  [page('invoice/GeneralInvoiceEditor'),['DocumentEntryCard','GeneralInvoiceEntryHeader','GeneralInvoiceBody','GeneralInvoiceLineTable']],
  [component('ExpensePayeePicker'),['DocumentPartyFields']],
  [component('InvoicePartyPicker'),['DocumentPartyFields']],
  [component('ShippingJobCharges'),['DocumentPartyFields']],
  [component('GeneralInvoiceBody'),['DocumentItemsSection','InvoiceFormSummary']],
  [component('InvoiceFormSummary'),['DocumentEntrySummary','DocumentCurrencyTotal','InvoicePaymentAccount']],
  [component('ExpenseRequestView'),['DocumentEntrySummary','DocumentCurrencyTotal']],
 ];
 for(const [file,owners] of contracts)for(const name of owners)assertUses(file,component(name==='DocumentCurrencyTotal'?'DocumentEntrySummary':name),name==='DocumentCurrencyTotal'?name:'default');
 const expenseReview=load(component('ExpenseRequestView')),legacyReviewDialogs=[];
 assert.equal(expenseReview.ast.program.body.some(node=>node.type==='ExportDefaultDeclaration'),false,'expense snapshots expose reusable content instead of a second standalone dialog');
 walk(expenseReview.ast,node=>{if(node.type==='JSXOpeningElement'&&['Dialog','DialogTitle','DialogContent','DialogActions'].includes(node.name.name))legacyReviewDialogs.push(node.loc.start.line);});
 assert.deepEqual(legacyReviewDialogs,[],'approval/dashboard owners supply their common dialog; expense snapshots supply only content');
 const document=jsxUses(component('GeneralInvoiceDocument'),component('GeneralInvoiceBody'));
 assert.equal(document.length,1);assert.ok(document[0].attributes.some(row=>row.type==='JSXAttribute'&&row.name.name==='readOnly'),'issued documents continue to render their saved snapshot');
 assert.equal(attribute(document[0],'entryLayout'),undefined,'the entry layout must not replace the issued document/print layout');
});

test('dashboard originals and full pages resolve to the same financial route owners',()=>{
 const dashboard=component('DashboardDocumentDialog'),router=path.resolve(root,'router.jsx'),routes=new Map(),fullRoutes=new Map();
 const {ast,imports}=load(dashboard);
 walk(ast,node=>{
  if(node.type!=='JSXOpeningElement'||node.name.name!=='Route')return;
  const route=attribute(node,'path')?.value,element=attribute(node,'element');if(typeof route==='string'&&element?.type==='JSXElement')routes.set(route,{module:imports.get(element.openingElement.name.name),element:element.openingElement});
 });
 const main=load(router);
 walk(main.ast,node=>{
  if(node.type!=='ObjectExpression')return;const route=node.properties.find(row=>row.key?.name==='path')?.value,element=node.properties.find(row=>row.key?.name==='element')?.value;
  if(route?.type==='StringLiteral'&&element?.type==='JSXElement')fullRoutes.set('/'+route.value.replace(/^\//,''),{module:main.imports.get(element.openingElement.name.name),element:element.openingElement});
 });
 for(const [route,owner] of [['/bank-ledger/edit/:entryId',page('BankLedgerEntry')],['/outsourcing-record/edit/:sourceKind/:sourceId',page('TransactionRequestEntry')],['/invoices/:invoiceId',page('invoice/InvoiceWorkspace')]]){
  assert.equal(routes.get(route)?.module,owner,`dashboard ${route} must use its actual full-page owner`);assert.equal(fullRoutes.get(route)?.module,owner,`full-page ${route} must keep the same owner`);
  if(route.startsWith('/invoices')){assert.equal(attribute(routes.get(route).element,'view')?.value,'detail');assert.equal(attribute(fullRoutes.get(route).element,'view')?.value,'detail');}
 }
 const inlineForms=[];walk(ast,node=>{if(node.type==='JSXOpeningElement'&&['Table','table','TextField','Input','textarea','form','DocumentItemsSection','DocumentEntrySummary'].includes(node.name.name))inlineForms.push(node.loc.start.line);});
 assert.deepEqual(inlineForms,[],'the dashboard route host must not fork financial form JSX');
 for(const hub of [component('AccountingAlerts'),page('WorkspaceDashboard')]){
  assertUses(hub,hub===component('AccountingAlerts')?component('AccountingAlertSource'):dashboard);
  for(const owner of [page('TransactionRequestEntry'),page('BankLedgerEntry'),page('invoice/GeneralInvoiceEditor'),page('invoice/InvoiceEditor')])assert.ok(![...load(hub).imports.values()].includes(owner),`${path.relative(root,hub)} opens originals through DashboardDocumentDialog instead of a local editor`);
 }
 assertUses(component('AccountingAlertSource'),component('ApprovalFinancialSource'));
 assertUses(component('AccountingAlertSource'),component('ApprovalDocumentPreview'));
 assertUses(page('WorkspaceDashboard'),component('AccountingAlerts'));
});
