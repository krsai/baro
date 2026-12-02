import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../../backend/package.json',import.meta.url)),ts=require('typescript');

// Compatibility view for older source-based regressions. Read the current
// declarations from their real modules without importing the API or opening DBs.
export const serverModules=[
 'production/assignmentProgressCore.ts','production/assignmentProgress.ts','production/factoryMonthCapacity.ts',
 'style/processValues.ts','style/processStorage.ts','services/atTrainingSource.ts',
 'runtime/clientShape.ts','runtime/schemaCatalog.ts','runtime/schemaChecks.ts',
 'services/roleAccessPolicy.ts','middleware/apiErrorHandler.ts',
];
export function readServerSource(){
 const root=path.resolve('backend/src'),modules=new Set(serverModules.map(file=>path.join(root,file))),seen=new Set();
 function read(file,entry=false){
  if(seen.has(file))return '';seen.add(file);
  const source=fs.readFileSync(file,'utf8'),tree=ts.createSourceFile(file,source,ts.ScriptTarget.Latest,true);
  const edits=[];
  for(const node of tree.statements){
   if(ts.isImportDeclaration(node)){
    const target=path.resolve(path.dirname(file),node.moduleSpecifier.text+'.ts');
    if(modules.has(target))edits.push({start:node.getStart(tree),end:node.end,text:read(target)});
    else if(!entry)edits.push({start:node.getStart(tree),end:node.end,text:''});
   }else if(!entry){
    const exported=node.modifiers?.find(modifier=>modifier.kind===ts.SyntaxKind.ExportKeyword);
    if(exported)edits.push({start:exported.getStart(tree),end:exported.end+1,text:''});
   }
  }
  let result=source;for(const edit of edits.sort((a,b)=>b.start-a.start))result=result.slice(0,edit.start)+edit.text+result.slice(edit.end);
  return result;
 }
 return read(path.join(root,'index.ts'),true);
}

export function serverDeclaration(name){
 const source=readServerSource(),tree=ts.createSourceFile('server.ts',source,ts.ScriptTarget.Latest,true);
 let found;
 const visit=node=>{if(ts.isVariableDeclaration(node)&&node.name.getText(tree)===name)found='const '+node.getText(tree)+';';ts.forEachChild(node,visit);};visit(tree);
 if(!found)throw Error('Missing server declaration: '+name);
 return found;
}
