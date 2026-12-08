// Apply cargo quantities only on an explicit unit edit. Never refresh saved rows.
export function shippingUnitQuantity(unit, cargo={}) {
 const key=String(unit).trim().toUpperCase();
 const value=key==='CBM'||key==='M3'||key==='M\u00b3'?cargo.cbm:key==='KG'||key==='KGS'?cargo.weightKg:key===String(cargo.unit||'').toUpperCase()?cargo.quantity:undefined;
 return /^\d{1,16}(?:\.\d{1,4})?$/.test(String(value??''))&&Number(value)>0?{quantity:String(value)}:{};
}
