import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../frontend/package.json',import.meta.url));
const {parse}=require('@babel/parser'),traverse=require('@babel/traverse').default;
// Babel includes ordinary JS globals in hasBinding. Only explicitly known
// browser APIs may be referenced without a declaration in application code.
const browserGlobals=new Set((
 'AbortController Blob CSS ClipboardItem CustomEvent DOMException Element FileReader HTMLElement HTMLInputElement HTMLTextAreaElement '+
 'Headers IntersectionObserver MutationObserver Node ResizeObserver URL URLSearchParams atob cancelAnimationFrame clearInterval '+
 'clearTimeout console crypto document fetch getComputedStyle globalThis localStorage navigator performance requestAnimationFrame '+
 'sessionStorage setInterval setTimeout structuredClone window'
).split(' '));
test('JSX components and runtime identifiers resolve to bindings or browser APIs',()=>{
 const missing=[];
 function walk(dir){for(const e of readdirSync(dir,{withFileTypes:true})){const file=dir+'/'+e.name;if(e.isDirectory())walk(file);else if(/\.[mjt]sx?$/.test(file)){
 const ast=parse(readFileSync(file,'utf8'),{sourceType:'module',plugins:['jsx','typescript']});
 traverse(ast,{
   Program(path){
    for(const [name,node] of Object.entries(path.scope.globals)){
     if(!path.scope.hasBinding(name)&&!browserGlobals.has(name))missing.push(file+':'+node.loc.start.line+' '+name);
    }
   },
   JSXOpeningElement(path){const name=path.node.name;if(name.type==='JSXIdentifier'&&/^[A-Z]/.test(name.name)&&!path.scope.hasBinding(name.name))missing.push(file+':'+name.loc.start.line+' '+name.name);}});
 }}}
 walk('frontend/src');assert.deepEqual(missing,[]);
});
