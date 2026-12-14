// Screen presentation only: retain decimal digits, signs and large integer
// strings without converting persisted values to floating point numbers.
export function formatNumericValue(value,{fallback='—'}={}){
 if(value==null||value==='')return fallback;
 const text=String(value).trim();
 const match=/^([+-]?)(\d+)(?:\.(\d*))?$/.exec(text.replace(/,/g,''));
 if(!match)return text;
 return match[1]+match[2].replace(/\B(?=(\d{3})+(?!\d))/g,',')+(match[3]===undefined?'':'.'+match[3]);
}

export const isNumericField=key=>/^(?:quantity|orderedQuantity|remainingQuantity|weightKg|netWeightKg|grossWeightKg|chargeableWeightKg|cbm|length|width|height|amount|subtotal|vatAmount|total|price|unitPrice|vatRate|rate|count|lineCount|styleCount|sortOrder|minutes|hours|days|balance|incoming|outgoing)$/i.test(key||'');

export const isNumericColumn=column=>column.numeric??isNumericField(column.key);
