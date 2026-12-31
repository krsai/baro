import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createRequire } from 'node:module';
import { matchesAutocompleteSearch } from '../frontend/src/utils/autocompleteSearch.js';

const [page, statuses, backend] = await Promise.all([
  readFile(new URL('../frontend/src/pages/App/order/OrderList.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../frontend/src/constants/orderStatus.js', import.meta.url), 'utf8'),
  readFile(new URL('../backend/src/index.ts', import.meta.url), 'utf8'),
]);

test('order list resolves invoice exclusions in the seller view and keeps production history and deletion flags', async () => {
  const require = createRequire(import.meta.url);
  const ts = require('../backend/node_modules/typescript');
  const route = backend.slice(backend.indexOf('app.get("/orders"'), backend.indexOf('app.get("/customer-production-reports"'));
  const orders = [1, 2, 3, 4, 5].map(id => ({ id, orderId: String(id), sellerOrgId: id === 3 ? 77 : 99 }));
  orders[0].invoiceTargetPolicy = { orgId: 99, excluded: true };
  orders[1].invoiceTargetPolicy = { orgId: 99, excluded: false };
  orders[2].invoiceTargetPolicy = { orgId: 77, excluded: true };
  let handler, response,registration,expectedIds=[1,2,3,4,5];
  const deps = {
    ...require('../backend/dist/services/invoiceWorkflow.js'),
    ...require('../backend/dist/services/orderListCandidates.js'),
    ...require('../backend/dist/services/orderAssignments.js'),
    ...require('../backend/dist/services/orderInvoiceList.js'),
    orderWorkflowState: require('../backend/dist/services/orderWorkflow.js').orderWorkflowState,
    loadOrderShippingExclusions: async (_db,org,rows) => {assert.equal(org,99);return new Set(rows.filter(row=>row.id===1).map(row=>row.id));},
    app: { get: (_path, callback) => { handler = callback; } },
    getOrganizationByQuery: async () => ({ id: 99 }),
    getOrderAccessWhere: () => [], WORK_ORDER_RESPONSE_INCLUDE: {},
    loadOrderAssignmentModificationLockMap: async () => new Map(),
    loadCurrentOrderValueByOrderDbId: async () => new Map(),
    resolveOptionalString: value => value,
    createInvoiceOrderProgressReader: () => () => ({ progressPercent: 0, producedQuantity: 0, assignments: [] }),
    toOrderResponse: order => ({...order,items:[{styleId:1,styleName:'Shirt',styleCode:'AB',sizeQuantities:{M:3}}]}),
    prisma: {
      $queryRawUnsafe: async (sql,ids) => {
        assert.match(sql,/DocumentName/);
        return ids.map(id=>({id:String(id),name:'ORD-'+id}));
      },
      invoiceOrder: { findMany: async () => [],groupBy:async()=>[] },
      workOrder: { findMany: async query => { registration=query.where.createdAt;if(query.select){assert.deepEqual(query.select,{orderNumber:true,buyerOrgId:true,sellerOrgId:true,customerId:true});return [{orderNumber:'PO1'}];} return orders;} },
      assignmentPlan: { findMany: async query => {
        if (!query.select._count) return [];
        assert.equal(query.where.orgId, undefined);
        assert.deepEqual(query.where.OR[0].workOrderId.in, expectedIds);
        assert.deepEqual(query.where.OR[1].assignmentCard.is.workOrderId.in, expectedIds);
        return [
          { workOrderId: 1, _count: { workRecords: 1, outsourcedWorkRecords: 0 } },
          { workOrderId: 2, _count: { workRecords: 0, outsourcedWorkRecords: 1 } },
          { workOrderId: null, assignmentCard: { workOrderId: 3 }, _count: { workRecords: 1, outsourcedWorkRecords: 0 } },
          { workOrderId: 4, _count: { workRecords: 0, outsourcedWorkRecords: 0 } },
        ];
      } },
    },
  };
  const code = ts.transpileModule(route, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  new Function(...Object.keys(deps), code)(...Object.values(deps));
  await handler({query:{projection:'numberKeys'}},{json:value=>{response=value;}});
  assert.deepEqual(response,[{orderNumber:'PO1'}]);
  await handler({query:{}}, { json: value => { response = value; } });
  assert.deepEqual(response.map(order => order.workflowStatus), ['PRODUCTION', 'PRODUCTION', 'PRODUCTION', 'RECEIVED', 'RECEIVED']);
  assert.equal(response[0].managementNumber,'ORD-1');
  const statuses=response.map(row=>row.workflowStatus);
  let list;
  deps.prisma.invoiceOrder.groupBy=async()=>[{workOrderId:1,_count:{invoiceId:2}}];
  await handler({query:{projection:'list',from:'2026-04-01',to:'2026-12-31'}},{json:rows=>{list=rows;}});
  assert.equal(registration,undefined,'registration date must not drop unfinished orders');
  assert.deepEqual(list.map(row=>row.workflowStatus),statuses);
  assert.deepEqual(list[0].items,[{styleId:1,styleName:'Shirt',styleCode:'AB'}]);
  assert.equal('productionAssignments' in list[0],false);
  assert.equal(list[0].issuedInvoiceCount,2);
  assert.equal(deps.productionCompletionRange('2026-02-29',undefined),null);
  assert.deepEqual(deps.productionCompletionRange(undefined,'2024-02-29'),{lt:new Date('2024-02-29T17:00:00Z')});
  deps.prisma.invoiceOrder.groupBy=async()=>[];
  let dashboard;
  await handler({query:{projection:'dashboard'}},{json:rows=>{dashboard=rows;}});
  assert.deepEqual(dashboard.map(row=>row.workflowStatus),statuses);
  assert.deepEqual(Object.keys(dashboard[0]).sort(),['hasAssignments','orderNumber','productionAssignments','workflowStatus']);
  assert.equal(response[0].productionProgressPercent, 0);
  assert.deepEqual(response.map(row=>row.shippingManagementExcluded),[true,false,false,false,false]);
  assert.ok(page.includes('disabled={Boolean(order.shippingManagementExcluded)}'));
  assert.deepEqual(response.map(order => order.hasProductionRecords), [true, true, true, false, false]);
  assert.deepEqual(response.map(order => order.hasAssignments), [true, true, true, true, false]);
  await handler({query:{excludeClosed:'true'}},{json:value=>{response=value;}});
  assert.deepEqual(response.map(order=>order.id),expectedIds,'excluded orders in production stay visible');
  // A finished but unpaid order remains PRODUCTION. Only the last actual
  // completion determines which month contains it, irrespective of creation.
  orders[1].workOrderItems=[{styleId:7,totalQuantity:10}];
  const plans=['first','last'].map(externalId=>({externalId,workOrderId:2,styleId:7,assignmentQuantity:5,_count:{workRecords:1}}));
  deps.prisma.assignmentPlan.findMany=async()=>plans;
  const {createInvoiceOrderProgressReader}=require('../backend/dist/services/invoiceOrderProgress.js');
  const progress=plans.map((p,i)=>({id:p.externalId,plannedQuantity:5,producedQuantity:5,isCompleted:true,
    productionCompletedAt:i?'2026-03-31T17:00:00Z':'2026-03-30T17:00:00Z'}));
  new Function(...Object.keys(deps),'buildAssignmentPlanProgressRows',code)(
    ...Object.values({...deps,createInvoiceOrderProgressReader}),async()=>progress);
  async function queryList(params){
    await handler({query:{projection:'list',...params}},{json:rows=>{list=rows;}});
    assert.ok(list.some(row=>row.id===1),'unassigned order stays visible');
    return list.find(row=>row.id===2);
  }
  assert.equal(await queryList({productionIncomplete:'true'}),undefined);
  assert.equal(await queryList({to:'2026-03-31'}),undefined);
  const finished=await queryList({from:'2026-04-01',to:'2026-04-01'});
  assert.equal(finished.workflowStatus,'PRODUCTION');
  assert.equal(finished.productionFinished,true);
  progress[1].productionCompletedAt=null;
  progress[1].actualProducedCompletedAt='2026-04-02';
  assert.equal(await queryList({to:'2026-04-01'}),undefined);
  assert.equal((await queryList({to:'2026-04-02'})).productionFinished,true);
  progress[1].actualProducedCompletedAt=null;
  assert.equal((await queryList({from:'2027-01-01'})).productionFinished,true,'unknown completion dates stay visible');
  progress[1].isCompleted=false;
  assert.equal((await queryList({productionIncomplete:'true'})).productionFinished,false);
  assert.equal((await queryList({from:'2027-01-01'})).productionFinished,false);
  assert.match(page, /const deletable = !order\?\.isModificationLocked && !order.hasProductionRecords && !order.hasAssignments/);
});

test('order row style search matches style code/name only, not the shared customer name', () => {
  // availableStyleOptions is already narrowed to the order's one buyer, so
  // every candidate option shares the same option.customer value. The
  // default SearchableSelect filter matches against every primitive field on
  // the option object, so typing part of the customer name (e.g. "SAN"
  // matching "THE SAN") matched every style and made the filter look broken.
  // filterStyleAutocompleteOptions strips the option down to name/code
  // before matching - reproduce that stripping here directly.
  const styleOption = { id: 3, name: 'AM01622', code: 'CUSTOM-016', customer: 'THE SAN' };
  const matchesNarrowed = (option, inputValue) =>
    matchesAutocompleteSearch(
      { name: option.name, code: option.code },
      inputValue,
      (candidate) => candidate?.name || ''
    );
  assert.equal(matchesNarrowed(styleOption, 'SAN'), false);
  assert.equal(matchesNarrowed(styleOption, 'AM01622'), true);
  assert.equal(matchesNarrowed(styleOption, '01622'), true);
  assert.equal(matchesNarrowed(styleOption, 'CUSTOM-016'), true);

  // Also guard the actual wiring: both the vertical and horizontal order
  // detail layouts render a style SearchableSelect off availableStyleOptions,
  // and both must pass the narrowed filter, or this fix silently regresses
  // for whichever layout is currently rendered.
  const styleSelectBlocks = [...page.matchAll(/<SearchableSelect\s[\s\S]*?\/>/g)]
    .map((match) => match[0])
    .filter((block) => block.includes('options={availableStyleOptions}'));
  assert.equal(styleSelectBlocks.length, 2);
  styleSelectBlocks.forEach((block) => {
    assert.match(block, /filterOptions=\{filterStyleAutocompleteOptions\}/);
  });
});

test('order list filters use the same derived workflow status as row labels', () => {
  assert.match(page, /order.workflowStatus !== 'COMPLETED'/);
  assert.match(page, /orderWorkflowOptions/);
  assert.match(page, /order.workflowStatus === progressFilter/);
  assert.match(page, /order.invoiceManagementExcluded && order.workflowStatus === 'COMPLETED'/);
  assert.match(page, /getOrderWorkflowLabel\(order.workflowStatus, languageCode\)/);
});

test('production completion period uses Vietnam business days', async () => {
  const { orderListPeriod } = await import('../frontend/src/utils/orderListPeriod.mjs');
  const dates = range => [range.from, range.to].map(day => day.format('YYYY-MM-DD'));
  assert.deepEqual(dates(orderListPeriod('2026-12-31T16:59:59Z')), ['2026-01-01', '2026-12-31']);
  const january = orderListPeriod('2026-12-31T17:00:00Z');
  assert.deepEqual(dates(january), ['2026-02-01', '2027-01-31']);
  assert.deepEqual(dates(orderListPeriod('2028-02-12')), ['2027-03-01', '2028-02-29']);
  assert.doesNotMatch(page, /matchesOrderPeriod|등록 시작일|등록 종료일/);
  assert.match(page, /생산 미완료/);
  assert.match(page, /setPeriod\(orderListPeriod\(\)\)/);
});

test('order list displays the same batched production progress used by invoice preparation', () => {
  assert.match(page, /productionProgressPercent/);
  assert.match(page, /order\.producedQuantity/);
  const route = backend.slice(backend.indexOf('app.get("/orders"'), backend.indexOf('app.get("/customer-production-reports"'));
  assert.match(route, /buildAssignmentPlanProgressRows/);
  assert.match(route, /createInvoiceOrderProgressReader\(orderPlans, orderProgressRows\)/);
  assert.doesNotMatch(route, /for \(const order[\s\S]*buildAssignmentPlanProgressRows/);
  const listTable = page.slice(page.indexOf('<Table data-table-kind="records"'), page.indexOf('<Dialog', page.indexOf('<Table data-table-kind="records"')));
  assert.ok(listTable.indexOf('{orderPageText.dueDate}') < listTable.indexOf('{orderPageText.productionProgress}'));
  assert.ok(listTable.indexOf('{orderPageText.productionProgress}') < listTable.indexOf('{orderPageText.actions}'));
});

test('horizontal order detail can collapse each gender without removing its quantities', () => {
  assert.match(page, /collapsedHorizontalGenders/);
  assert.match(page, /toggleHorizontalGender/);
  assert.match(page, /KeyboardArrowRightIcon/);
  assert.match(page, /startViewTransition/);
  assert.match(page, /prefers-reduced-motion/);
  assert.match(page, /viewTransitionName: 'order-gender-table'/);
  assert.match(page, /rotate\(90deg\)/);
  assert.match(page, /colorRow\.sizeByGender/);
  assert.doesNotMatch(page, /toggleHorizontalGender[\s\S]{0,500}setFormData/);
});
