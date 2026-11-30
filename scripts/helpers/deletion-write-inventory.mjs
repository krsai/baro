import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import path from 'node:path';
const require=createRequire(import.meta.url),{parse}=require('../../frontend/node_modules/@babel/parser'),traverse=require('../../frontend/node_modules/@babel/traverse').default;
export function deletionWriteInventory(root='backend/src'){
 const result=[];
 function scan(dir){for(const entry of readdirSync(dir,{withFileTypes:true})){
  const file=path.join(dir,entry.name).replaceAll('\\','/');if(entry.isDirectory()){scan(file);continue;}if(!file.endsWith('.ts'))continue;
  const source=readFileSync(file,'utf8'),ast=parse(source,{sourceType:'module',plugins:['typescript']});
  const add=(node,target,kind)=>{const text=source.slice(node.start,node.end).replace(/\s+/g,' ').trim();result.push({file,target,kind,signature:createHash('sha256').update(text).digest('hex').slice(0,20)});};
  traverse(ast,{CallExpression(p){const n=p.node,c=n.callee;if(c.type!=='MemberExpression'||c.computed||!['delete','deleteMany'].includes(c.property.name))return;
   const text=source.slice(c.object.start,c.object.end);if(!/^(?:prisma|tx|db|model|local)(?:\.|$)/.test(text))return;
   const model=text.split('.').at(-1);add(n,model[0].toUpperCase()+model.slice(1),'prisma');
  },StringLiteral(p){const value=p.node.value;if(!/\bDELETE\s+FROM\b/i.test(value))return;const match=value.match(/\bDELETE\s+FROM\s+"([\w]+)"/i);add(p.node,match?.[1]||'Dynamic','sql');
  },TemplateLiteral(p){const value=p.node.quasis.map(q=>q.value.cooked||q.value.raw).join('${dynamic}');if(!/\bDELETE\s+FROM\b/i.test(value))return;const match=value.match(/\bDELETE\s+FROM\s+"([\w]+)"/i);add(p.node,match?.[1]||'Dynamic','sql');
  }});
 }}scan(root);return result.sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
}
