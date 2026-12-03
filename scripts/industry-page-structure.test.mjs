import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),{parse}=require('../frontend/node_modules/@babel/parser'),traverse=require('../frontend/node_modules/@babel/traverse').default;

test('industry page replacements stay in the reviewed inventory; shipping uses one list page',()=>{
 const replacements=[];let modules=0;
 const industry=/orgType|activeOrgType|isBrand|isService|isManufacturer|isLogistics|organizationType|\b(?:SERVICE|BRAND|MANUFACTURER)\b/;
 function scan(directory){
  for(const entry of readdirSync(directory,{withFileTypes:true})){
   const file=path.join(directory,entry.name).replaceAll('\\','/');
   if(entry.isDirectory()){scan(file);continue;}
   if(!/\.(jsx|js|mjs)$/.test(file))continue;
   modules++;const source=readFileSync(file,'utf8');if(!industry.test(source))continue;
   const ast=parse(source,{sourceType:'module',plugins:['jsx']}),pageImports=new Set();
   for(const node of ast.program.body)if(node.type==='ImportDeclaration'&&node.source.value.startsWith('.')){
    const target=path.resolve(path.dirname(file),node.source.value).replaceAll('\\','/');
    if(target.includes('/frontend/src/pages/'))for(const item of node.specifiers)pageImports.add(item.local.name);
   }
   traverse(ast,{CallExpression(p){if(p.node.callee.type!=='Import')return;const value=p.node.arguments[0]?.value;if(typeof value!=='string'||!value.startsWith('.'))return;const target=path.resolve(path.dirname(file),value).replaceAll('\\','/'),declaration=p.findParent(parent=>parent.isVariableDeclarator());if(target.includes('/frontend/src/pages/')&&declaration?.node.id.type==='Identifier')pageImports.add(declaration.node.id.name);}});
   const root=node=>node?.type==='JSXElement'?node.openingElement.name.name:null;
   traverse(ast,{
    ConditionalExpression(p){const n=p.node;if(!industry.test(source.slice(n.test.start,n.test.end)))return;const roots=[root(n.consequent),root(n.alternate)];if(roots.some(name=>pageImports.has(name)))replacements.push(`${file}: ${roots.filter(Boolean).join(' / ')}`);},
    IfStatement(p){const n=p.node;if(!industry.test(source.slice(n.test.start,n.test.end)))return;const statement=n.consequent.type==='ReturnStatement'?n.consequent:n.consequent.body?.find(item=>item.type==='ReturnStatement'),name=root(statement?.argument);if(pageImports.has(name))replacements.push(`${file}: ${name}`);},
   });
  }
 }
 scan('frontend/src');
 assert.deepEqual(replacements.sort(),[
  'frontend/src/pages/App/ShippingRequests.jsx: FreightJobs / CustomerRequests',
  'frontend/src/pages/App/WorkspaceDashboard.jsx: ServiceDashboard / WorkspaceDashboard',
  'frontend/src/pages/App/organization/OrganizationBoard.jsx: WorkplaceBoard / FactoryBoard',
  'frontend/src/router.jsx: BrandSewingWorkspace',
  'frontend/src/router.jsx: LogisticsStatusBoard',
 ].sort(),'Review new industry page replacements and update the existing development reference; do not clone common business screens.');
 for(const file of ['ShippingRequests','FreightJobs']){
  const source=readFileSync(`frontend/src/pages/App/${file}.jsx`,'utf8');
  assert.match(source,/<ShippingListPage\b/);
  assert.doesNotMatch(source,/<(?:RecordRow|SearchPanel|TableActionsCell)\b/,'The shipping list, search and actions belong to ShippingListPage.');
 }
 console.log(`Reviewed ${modules} frontend modules and ${replacements.length} industry replacement branches.`);
});
