import {convertAccountBalances} from './accountBalanceConversion.mjs';

const scaled=value=>{
 if(typeof value!=='string'||!/^\d+(?:\.\d{1,4})?$/.test(value))return null;
 const [whole,fraction='']=value.split('.');return BigInt(whole)*10000n+BigInt(fraction.padEnd(4,'0'));
};
export function cashflowShare(value,total){
 const amount=scaled(value),denominator=scaled(total);
 if(amount===null||denominator===null||denominator===0n)return null;
 const units=(amount*1000n+denominator/2n)/denominator;
 return `${units/10n}.${units%10n}`;
}
export function cashflowNativeTotals(entries){
 return [...new Set(entries.map(row=>row.currencyCode))].sort().map(currencyCode=>({currencyCode,amount:convertAccountBalances(entries.filter(row=>row.currencyCode===currencyCode).map(row=>({currencyCode,balance:row.amount})),currencyCode)}));
}
