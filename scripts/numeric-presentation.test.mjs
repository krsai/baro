import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {readdirSync,readFileSync} from 'node:fs';
import path from 'node:path';
import {formatNumericValue,isNumericColumn} from '../frontend/src/utils/numericPresentation.mjs';

test('screen grouping retains stored precision, signs, zero and large integers',()=>{
 for(const [value,expected] of [['12345678901234567890.00100','12,345,678,901,234,567,890.00100'],['-12345.6789','-12,345.6789'],['+1234.','+1,234.'],[0,'0'],['0.00','0.00'],['1,234.56','1,234.56'],[null,'—'],['','—'],['BARO-000123','BARO-000123'],['012-345-6789','012-345-6789']])assert.equal(formatNumericValue(value),expected);
});
test('lookup schemas distinguish numeric quantities from document and account identifiers',()=>{
 for(const key of ['quantity','unitPrice','amount','weightKg','cbm','count'])assert.equal(isNumericColumn({key}),true);
 for(const key of ['number','accountNumber','employeeNo','phone','code','date'])assert.equal(isNumericColumn({key}),false);
 assert.equal(isNumericColumn({key:'quantity',numeric:false}),false);
});

test('app numeric input owners use the shared formatted field; identifiers keep their own controls',()=>{
 const require=createRequire(import.meta.url),{parse}=require('../frontend/node_modules/@babel/parser'),failures=[];
 const walkFiles=directory=>readdirSync(directory,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walkFiles(path.join(directory,entry.name)):entry.name.endsWith('.jsx')?[path.join(directory,entry.name)]:[]);
 for(const file of walkFiles('frontend/src')){
  if(/(?:DecimalAmountField|NumericTextField|EntityPhoneField)\.jsx$/.test(file))continue;
  const source=readFileSync(file,'utf8');
  const visit=node=>{
   if(!node||typeof node!=='object')return;
   if(node.type==='JSXOpeningElement'&&['TextField','input'].includes(node.name.name)){
    const attr=name=>node.attributes.find(attribute=>attribute.name?.name===name);
    const text=name=>attr(name)?source.slice(attr(name).start,attr(name).end):'';
    const native=attr('type')?.value?.value==='number';
    const decimal=/inputMode\s*[:=]\s*['"](?:decimal|numeric)/.test([text('inputProps'),text('slotProps'),text('inputMode')].join(' '));
    // Container sizes are catalogue labels (20', 40', 45'), not quantities.
    const identifier=/value\.data\.unNumber/.test(text('value'))||
      file.endsWith('ShippingCargoRows.jsx')&&text('inputProps').includes('params.inputProps')&&text('inputProps').includes('data-text-case');
    if(native||decimal&&!identifier)failures.push(file+':'+node.loc.start.line);
   }
   for(const [key,value] of Object.entries(node))if(!['loc','start','end'].includes(key)){
    if(Array.isArray(value))value.forEach(visit);else if(value&&typeof value==='object')visit(value);
   }
  };
  visit(parse(source,{sourceType:'module',plugins:['jsx']}));
 }
 assert.deepEqual(failures,[],'Numeric controls bypass the shared field');
});
