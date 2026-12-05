import {readFileSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../../frontend/package.json',import.meta.url)),{parse}=require('@babel/parser');
const files=root=>readdirSync(root,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?files(root+'/'+entry.name):/\.(jsx|js)$/.test(entry.name)?[root+'/'+entry.name]:[]);
function walk(node,visit){if(!node||typeof node!=='object')return;visit(node);for(const [key,value] of Object.entries(node)){if(['loc','start','end'].includes(key))continue;if(Array.isArray(value))value.forEach(child=>walk(child,visit));else if(value&&typeof value==='object')walk(value,visit);}}
const attr=(node,key)=>node.attributes?.find(item=>item.name?.name===key)?.value;

// Inspect source without importing pages, starting APIs, or replacing persisted
// form values. Unknown API/URL/profile values are deliberately not guessed.
export function auditInitialChoices(roots=['frontend/src/pages','frontend/src/components','frontend/src/hooks']){
 const result={modules:0,controls:0,checked:0,mismatches:[]};
 for(const file of roots.flatMap(files)){
  result.modules++;
  const source=readFileSync(file,'utf8'),tree=parse(source,{sourceType:'module',plugins:['jsx']}),values=new Map(),states=new Map();
  walk(tree,node=>{
   if(node.type==='VariableDeclarator'){
    if(node.id.type==='Identifier')values.set(node.id.name,node.init);
    if(node.id.type==='ArrayPattern'&&node.init?.type==='CallExpression'&&(node.init.callee.name||node.init.callee.property?.name)==='useState')states.set(node.id.elements[0]?.name,node.init.arguments[0]);
   }
   if(node.type==='FunctionDeclaration'&&node.id)values.set(node.id.name,node);
  });
  const evaluate=(node,bindings={},seen=new Set())=>{
   if(!node)return undefined;
   if(['StringLiteral','NumericLiteral','BooleanLiteral'].includes(node.type))return node.value;
   if(node.type==='NullLiteral')return null;
   if(node.type==='Identifier'){
    if(Object.hasOwn(bindings,node.name))return bindings[node.name];
    if(seen.has(node.name))return undefined;
    return evaluate(states.get(node.name)||values.get(node.name),bindings,new Set([...seen,node.name]));
   }
   if(['ArrowFunctionExpression','FunctionExpression','FunctionDeclaration'].includes(node.type))return evaluate(node.body,bindings,seen);
   if(node.type==='BlockStatement')return evaluate(node.body.find(child=>child.type==='ReturnStatement')?.argument,bindings,seen);
   if(node.type==='ArrayExpression')return node.elements.flatMap(item=>item?.type==='SpreadElement'?evaluate(item.argument,bindings,new Set(seen))||[undefined]:[evaluate(item,bindings,new Set(seen))]);
   if(node.type==='ObjectExpression')return Object.fromEntries(node.properties.filter(item=>item.type==='ObjectProperty').map(item=>[item.key.name||item.key.value,evaluate(item.value,bindings,new Set(seen))]));
   if(['MemberExpression','OptionalMemberExpression'].includes(node.type))return evaluate(node.object,bindings,seen)?.[node.computed?evaluate(node.property,bindings,seen):node.property.name];
   if(node.type==='JSXElement'){
    const opening=node.openingElement,value=attr(opening,'value'),disabled=attr(opening,'disabled');
    return {value:value?.type==='StringLiteral'?value.value:evaluate(value?.expression,bindings,seen),implicit:!value,disabled:opening.attributes.some(item=>item.name?.name==='disabled'&&!item.value)||evaluate(disabled?.expression,bindings,seen)===true};
   }
   if(node.type==='CallExpression'){
    if(['useMemo','useCallback'].includes(node.callee.name))return evaluate(node.arguments[0],bindings,seen);
    if(node.callee.name==='initialChoice'){
     const options=evaluate(node.arguments[0],bindings,seen);
     if(!Array.isArray(options))return undefined;
     const enabled=options.filter(item=>item?.disabled!==true),first=enabled[0];return first?.value??first;
    }
    if(node.callee.property?.name==='map'){
     const items=evaluate(node.callee.object,bindings,seen),callback=node.arguments[0];
     if(!Array.isArray(items)||callback?.params?.[0]?.type!=='Identifier')return undefined;
     return items.map(item=>evaluate(callback.body,{...bindings,[callback.params[0].name]:item},new Set(seen)));
    }
    const fn=values.get(node.callee.name);
    if(fn&&['ArrowFunctionExpression','FunctionDeclaration'].includes(fn.type)&&!seen.has(node.callee.name)){
     const args={...bindings};fn.params.forEach((param,index)=>{if(param.type==='Identifier')args[param.name]=evaluate(node.arguments[index],bindings,new Set(seen));});
     return evaluate(fn.body,args,new Set([...seen,node.callee.name]));
    }
   }
   return undefined;
  };
  walk(tree,node=>{
   if(node.type!=='JSXElement')return;
   const opening=node.openingElement,name=opening.name.name;
   if(!['Tabs','ToggleButtonGroup','RadioGroup','Select','TextField','ChoiceButtonGroup','DashboardFilter'].includes(name)||name==='TextField'&&!opening.attributes.some(item=>item.name?.name==='select'))return;
   result.controls++;
   const value=attr(opening,'value')?.expression;
   // Object fields are real business drafts/snapshots, not page navigation.
   if(value?.type!=='Identifier')return;
   const selected=evaluate(value);if(selected===undefined)return;
   let options=[];
   if(['ChoiceButtonGroup','DashboardFilter'].includes(name))options=evaluate(attr(opening,'options')?.expression)||[];
   else for(const child of node.children){
    if(child.type==='JSXElement')options.push(evaluate(child));
    if(child.type==='JSXExpressionContainer'){const items=evaluate(child.expression);if(Array.isArray(items))options.push(...items);}
   }
   if(name==='Tabs')options=options.map((option,index)=>option?.implicit?{...option,value:index}:option);
   const first=options.find(option=>option?.disabled!==true),firstValue=first&&typeof first==='object'&&Object.hasOwn(first,'value')?first.value:first;
   if(firstValue===undefined)return;
   result.checked++;
   if(!Object.is(selected,firstValue))result.mismatches.push({file,control:name,state:value.name,initial:selected,first:firstValue});
  });
 }
 return result;
}
