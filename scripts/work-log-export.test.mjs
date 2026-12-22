import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { buildWorkLogExportWorkbook, resolveWorkLogExportRange, loadMonthlyWorkLogDetails, downloadWorkLogs } from '../frontend/src/pages/App/work/workLogExport.js';
const require = createRequire(import.meta.url);
const XLSX = require('../frontend/node_modules/xlsx');

test('monthly workbook opens with every detailed row and preserves numeric values and coverage', async () => {
  const record = { workerName: 'Worker A', customerName: 'Buyer', orderNo: '0012', styleCode: 'S01', processCode: 'P01', ctSeconds: 12, quantity: 3 };
  const workbook = await buildWorkLogExportWorkbook([
    { workDate: '2026-11-26', factoryName: 'HANOI', records: [record, { ...record, workerName: 'Worker B', effectiveCoverageStartDate: '2026-11-20', effectiveCoverageEndDate: '2026-11-25' }] },
    { coverageStartDate: '2026-10-01', coverageEndDate: '2026-10-31', records: [record] },
  ]);
  const restored = XLSX.read(await workbook.xlsx.writeBuffer(), { type: 'buffer' });
  assert.deepEqual(restored.SheetNames, ['2026-10', '2026-11']);
  const rows = XLSX.utils.sheet_to_json(restored.Sheets['2026-11']);
  assert.equal(rows.length, 2);
  rows.sort((a,b)=>a['Worker / Vendor'].localeCompare(b['Worker / Vendor']));
  assert.equal(rows[0]['Worker / Vendor'], 'Worker A');
  assert.equal(rows[0]['Order#'], '0012');
  assert.equal(rows[0]['Quantity'], 3);
  assert.equal(rows[0]['Total CT (sec)'], 36);
  assert.equal(rows[1]['Start Date'], '2026-11-20');
  assert.equal(rows[1]['End Date'], '2026-11-25');
});

test('export covers complete selected months including leap year February', () => {
  assert.deepEqual(resolveWorkLogExportRange('2028-02-12', '2028-02-15'), { dateFrom: '2028-02-01', dateTo: '2028-02-29' });
  assert.deepEqual(resolveWorkLogExportRange('2026-10-12', '2026-11-15'), { dateFrom: '2026-10-01', dateTo: '2026-11-30' });
});

test('missing detail data fails instead of exporting an incomplete report', async () => {
  await assert.rejects(() => buildWorkLogExportWorkbook([{ workDate: '2026-11-01' }]), /WORK_LOG_DETAILS_MISSING/);
});

test('monthly details combine both work types and sort in-house first without treating vendor prices as CT',async()=>{
  const requests=[];
  const base={orgId:1,factoryId:2,...resolveWorkLogExportRange('2026-12-15','2026-12-16')};
  const logs=await loadMonthlyWorkLogDetails(async options=>{
    requests.push(options);
    return options.recordKind==='EMPLOYEE'
      ?[{recordKind:'EMPLOYEE',workDate:'2026-12-22',records:[{workerName:'Worker',ctSeconds:12,quantity:3}]}]
      :[{recordKind:'OUTSOURCING',workDate:'2026-12-01',records:[{outsourceVendorName:'Vendor',outsourceUnitPrice:'2500.125',ctSeconds:999,quantity:4}]}];
  },base);
  assert.deepEqual(requests.map(row=>row.recordKind),['EMPLOYEE','OUTSOURCING']);
  for(const request of requests){assert.equal(request.factoryId,2);assert.equal(request.dateFrom,'2026-12-01');assert.equal(request.dateTo,'2026-12-31');assert.equal(request.includeRecords,true);}
  const workbook=await buildWorkLogExportWorkbook(logs.reverse(),'ko');
  const buffer=await workbook.xlsx.writeBuffer();
  const restored=XLSX.read(buffer,{type:'buffer'}),rows=XLSX.utils.sheet_to_json(restored.Sheets['2026-12'],{defval:null});
  assert.deepEqual(rows.map(row=>row['Work Type']),['자체','외주']);
  const unit='CT (sec/pcs) / Outsourcing Unit Price (VND/pcs)';
  assert.equal(rows[0][unit],12);assert.equal(rows[0]['Total CT (sec)'],36);
  assert.equal(rows[0]['Outsourcing Amount (VND)'],null);
  assert.equal(rows[1]['Worker / Vendor'],'Vendor');assert.equal(rows[1][unit],2500.125);
  assert.equal(rows[1]['Total CT (sec)'],null);assert.equal(rows[1]['Outsourcing Amount (VND)'],10000.5);
  const {default:ExcelJS}=await import('../frontend/node_modules/exceljs/excel.js');
  const styled=new ExcelJS.Workbook();await styled.xlsx.load(buffer);
  const sheet=styled.getWorksheet('2026-12');
  for(const address of ['A1','P1','A2','L2','N2','O2','A3','N3','P3'])for(const edge of ['top','bottom','left','right'])assert.equal(sheet.getCell(address).border[edge].style,'thin');
});

test('a failed outsourcing query rejects the entire monthly export',async()=>{
  await assert.rejects(()=>loadMonthlyWorkLogDetails(async({recordKind})=>{if(recordKind==='OUTSOURCING')throw Error('Unavailable');return [];},{}),/Unavailable/);
});

test('a company or filter change cancels the generated file before any browser download',async()=>{
  await downloadWorkLogs([], '2026-12-01', '2026-12-31', 'en', ()=>false);
});
