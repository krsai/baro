// Apply only on an explicit unit edit; source cargo and saved rows stay intact.
const micros=value=>{
 const match=/^(\d{1,16})(?:\.(\d{1,6}))?$/.exec(String(value??''));
 return match?BigInt(match[1])*1000000n+BigInt((match[2]||'').padEnd(6,'0')):null;
};
const quantity=(numerator,denominator=100n)=>{
 const rounded=(numerator+denominator/2n)/denominator;
 if(rounded<=0n||rounded>=100000000000000000000n)return {};
 const fraction=String(rounded%10000n).padStart(4,'0').replace(/0+$/,'');
 return {quantity:String(rounded/10000n)+(fraction?'.'+fraction:'')};
};
export const normalizeShippingUnitCode=unit=>/^(?:RTON|R[./]TON)$/i.test(String(unit).trim())?'R.TON':unit;
export function shippingUnitQuantity(unit, cargo={}) {
 const data={...cargo,...cargo.workDetails},key=String(unit).trim().toUpperCase();
 const cbm=micros(data.cbm),weight=micros(data.weightKg);
 if(['RTON','R.TON','R/TON'].includes(key)){
  // Metric sea W/M: max(cubic metres, gross metric tonnes). Both are needed.
  if(cbm===null||weight===null)return {};
  return quantity(cbm*1000n>weight?cbm*1000n:weight,100000n);
 }
 // In this app CWT is air/express chargeable weight in kg, not hundredweight.
 // Use the actually saved billable weight, never guess a carrier divisor/rounding.
 const value=['CBM','M3','M\u00b3'].includes(key)?cbm:['KG','KGS'].includes(key)?weight:key==='CWT'?micros(data.chargeableWeightKg):key&&key===String(data.unit||'').toUpperCase()?micros(data.quantity):null;
 return value===null?{}:quantity(value);
}
