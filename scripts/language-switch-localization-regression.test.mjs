import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {readdirSync,readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import test from 'node:test';
import {resolvePageNaming} from '../frontend/src/utils/pageNaming.mjs';

test('language and translated notices do not trigger draft initialization',()=>{
  const require=createRequire(new URL('../frontend/package.json',import.meta.url));
  const {parse}=require('@babel/parser'),traverse=require('@babel/traverse').default;
  const violations=[];
  for(const file of readdirSync('frontend/src',{recursive:true})){
    if(!/\.[mjt]sx?$/.test(file))continue;
    const source=readFileSync(join('frontend/src',file),'utf8');
    if(!/use(?:SourceLoader|Callback|Effect|ChangeDrivenEffect)/.test(source))continue;
    const ast=parse(source,{sourceType:'module',plugins:['jsx','typescript']});
    traverse(ast,{CallExpression(path){
      const {callee,arguments:[fn,deps]}=path.node;
      const name=callee.name||callee.property?.name;
      if(!['useSourceLoader','useEffect','useChangeDrivenEffect','useCallback'].includes(name)||!deps?.elements||!fn)return;
      if(name==='useCallback'&&!/^(load|fetch|initialize|refresh|hydrate)/i.test(path.parent.id?.name||''))return;
      const body=source.slice(fn.start,fn.end);
      if(name!=='useSourceLoader'&&!/\bset(?:Draft\w+|FormData|Saved\w+|Fields|Values|Rates|Settings|ExistingLog|WorkDateDraft|Years|Attributes)\(/.test(body))return;
      for(const dep of deps.elements.filter(Boolean)){
        const key=source.slice(dep.start,dep.end);
        if(/^(?:languageCode|t|labels|copy|(?:text|t|labels|common|copy|m|ui|storageText|orderPageText)\.\w+)$/.test(key)){
          violations.push(file+':'+dep.loc.start.line+' '+key);
        }
      }
    }});
  }
  assert.deepEqual(violations,[]);
});

const [layout, processTime, workDetail, styleProcess, styleMatrix] = await Promise.all([
  readFile(new URL('../frontend/src/layouts/MainLayout.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../frontend/src/utils/processTime.js', import.meta.url), 'utf8'),
  readFile(new URL('../frontend/src/pages/App/work/WorkDetail.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../frontend/src/pages/App/style/styleDetail/StyleProcess.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../frontend/src/pages/App/style/styleDetail/StyleTimeMatrix.jsx', import.meta.url), 'utf8'),
]);

test('dynamic workspace tab titles are recalculated for the current language', () => {
  for(const path of ['/work-history/1','/attendance/1/2026-10-21','/style/1','/order/1','/customer/1','/payroll/1']) {
    const names=['ko','en','vi'].map(lang=>resolvePageNaming(path,lang,key=>`${lang}:${key}`).title);
    assert.equal(new Set(names).size,3);
  }
  assert.match(layout, /tab => resolveTabLabel\(tab\?\.path \|\| tab\?\.id/);
});

test('seconds use the selected Korean, English, or Vietnamese unit', () => {
  assert.match(processTime, /languageCode === 'vi'\) return ' giây'/);
  assert.match(processTime, /languageCode === 'en'\) return ' sec'/);
  assert.match(workDetail, /formatCount\(ctSeconds\)\} sec\/pcs/);
  assert.match(workDetail, /formatCount\(totalCtSeconds\)\} sec/);
  assert.match(styleProcess, /formatSeconds\(totalPT, languageCode\)/);
  assert.match(styleMatrix, /\(giây\)/);
});
