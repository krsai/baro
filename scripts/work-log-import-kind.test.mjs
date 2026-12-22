import test from 'node:test';
import assert from 'node:assert/strict';
import guard from '../backend/dist/work-records/workLogImportKind.js';
import {createRequire} from 'node:module';
import {loadSourceBindings} from './helpers/source-bindings.mjs';
const {isEmployeeWorkLogImport:allowed}=guard;
test('upload accepts legacy/explicit in-house input and rejects outsourced or mixed rows before normalization',()=>{
  assert.equal(allowed({rows:[{employeeNo:'HN001',quantity:3}]}),true);
  assert.equal(allowed({recordKind:'EMPLOYEE',rows:[{recordKind:'EMPLOYEE',employeeNo:'HN001'}]}),true);
  for(const payload of [{recordKind:'OUTSOURCING',rows:[]},...[
    {recordKind:'OUTSOURCING'},{isOutsourced:true},{isOutsourced:'true'},{outsourcingPartnerId:7},{outsourceVendorName:'Vendor'},{outsourceUnitPrice:0},
  ].map(row=>({rows:[{employeeNo:'HN001'},row]}))])assert.equal(allowed(payload),false);
});

test('the actual workbook parser rejects outsourced rows even when employee columns are present',async()=>{
  const require=createRequire(import.meta.url),XLSX=require('../frontend/node_modules/xlsx');
  const {parseWorkLogImportWorkbook:parse}=loadSourceBindings('frontend/src/pages/App/work/workLogImport.js',[
    'toText','normalizeHeader','EXPECTED_HEADER_SET','parseDateValue','findColumnIndexes','collectMissingHeaders','isMeaningfulRow','parseWorkLogImportWorkbook',
  ],{XLSX});
  const file=kind=>{
    const workbook=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([
      ['DATE(START)','DATE(END)','STAFF','CODE','ORDER#','STYLE','PROCESS','JOB','Work Type'],
      ['2026-12-01','2026-12-01','Worker','HN001','001','STYLE','SEW','3',kind],
    ]),'December');
    return new Blob([XLSX.write(workbook,{type:'buffer',bookType:'xlsx'})]);
  };
  assert.equal((await parse(file('자체'))).length,1);
  for(const kind of ['외주','OUTSOURCING','Outsourced','Gia công'])await assert.rejects(()=>parse(file(kind)),/in-house work only/);
});
