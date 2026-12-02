import {readdir,readFile,writeFile,mkdir,stat} from 'node:fs/promises';
import {join,dirname,relative} from 'node:path';
import {promisify} from 'node:util';
import {brotliCompress,gzip,constants} from 'node:zlib';

const brotli=promisify(brotliCompress),gzipAsync=promisify(gzip);

// Precompute only this build's assets. Retained older assets remain available
// without recompressing the entire retention window on every deployment.
export async function compressFrontendAssets(root){
 const files=[];
 async function visit(directory){
  for(const entry of await readdir(directory,{withFileTypes:true})){
   if(entry.name==='.compressed'||entry.isSymbolicLink())continue;
   const file=join(directory,entry.name);
   if(entry.isDirectory())await visit(file);
   else if(entry.isFile()&&/\.(?:html|js|css|svg)$/.test(entry.name))files.push(file);
  }
 }
 await visit(root);
 let count=0;
 for(let offset=0;offset<files.length;offset+=4){
  await Promise.all(files.slice(offset,offset+4).map(async file=>{
   const {size}=await stat(file);
   if(size<1024||size>16*1024*1024)return;
   const data=await readFile(file);
   const [br,gz]=await Promise.all([
    brotli(data,{params:{[constants.BROTLI_PARAM_QUALITY]:9}}),gzipAsync(data,{level:9}),
   ]);
   const target=join(root,'.compressed',relative(root,file));
   await mkdir(dirname(target),{recursive:true});
   for(const [extension,body]of [['br',br],['gz',gz]])if(body.length<data.length){await writeFile(target+'.'+extension,body);count++;}
  }));
 }
 return count;
}
