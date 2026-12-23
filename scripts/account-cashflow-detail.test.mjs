import test from 'node:test';
import assert from 'node:assert/strict';
import {cashflowShare,cashflowNativeTotals} from '../frontend/src/utils/accountCashflowDetail.mjs';

test('cashflow detail shares use exact decimal values, with zero and missing totals left unavailable',()=>{
 assert.equal(cashflowShare('100','1200'),'8.3');
 assert.equal(cashflowShare('1','6'),'16.7');
 assert.equal(cashflowShare('0','1200'),'0.0');
 assert.equal(cashflowShare('1200','1200'),'100.0');
 assert.equal(cashflowShare('9007199254740993','18014398509481986'),'50.0');
 for(const total of ['0',null,'NaN'])assert.equal(cashflowShare('100',total),null);
 assert.equal(cashflowShare(null,'100'),null);
});

test('native totals keep currencies separate and do not depend on exchange-rate availability',()=>{
 assert.deepEqual(cashflowNativeTotals([{currencyCode:'USD',amount:'0.10'},{currencyCode:'VND',amount:'1000000'},{currencyCode:'USD',amount:'0.20'}]),[{currencyCode:'USD',amount:'0.30'},{currencyCode:'VND',amount:'1000000'}]);
 assert.deepEqual(cashflowNativeTotals([]),[]);
});
