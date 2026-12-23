const normalized=(value:any)=>String(value??'').normalize('NFKC').toUpperCase().replace(/\s+/g,' ').trim();

// Stored bill decimals use a dot. Accept unambiguous regional notation in
// references too, but do not guess whether a lone comma with 3 digits is a
// thousands mark or decimal mark.
export function canonicalBillNumber(value:any):string|null{
 let text=String(value??'').normalize('NFKC').trim();
 if(/\s/.test(text)){
  if(!/^\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d+)?$/.test(text))return null;
  text=text.replace(/[ \u00a0\u202f]/g,'');
 }
 if(text.includes('.')&&text.includes(',')){
  const decimal=text.lastIndexOf('.')>text.lastIndexOf(',')?'.':',',group=decimal==='.'?',':'.',parts=text.split(decimal);
  if(parts.length!==2||!/^\d+$/.test(parts[1]!)||!new RegExp('^\\d{1,3}(?:\\'+group+'\\d{3})+$').test(parts[0]!))return null;
  text=parts[0]!.split(group).join('')+'.'+parts[1];
 }else if(text.includes(',')){
  if(/^\d{1,3}(?:,\d{3}){2,}$/.test(text))text=text.replace(/,/g,'');
  else if(/^\d+,\d{1,6}$/.test(text)&&text.split(',')[1]!.length!==3)text=text.replace(',','.');
  else return null;
 }
 if(!/^\d+(?:\.\d+)?$/.test(text))return null;
 const [whole,fraction='']=text.split('.'),tail=fraction.replace(/0+$/,'');
 return whole!.replace(/^0+(?=\d)/,'')+(tail?'.'+tail:'');
}

const unitAliases:Record<string,string>={PLT:'PLT',PALLET:'PLT',PALLETS:'PLT',PKG:'PKG',PKGS:'PKG',PACKAGE:'PKG',PACKAGES:'PKG',CTN:'CTN',CTNS:'CTN',CARTON:'CTN',CARTONS:'CTN',PCS:'PCS',PC:'PCS',PIECE:'PCS',PIECES:'PCS',DRUM:'DRUM',DRUMS:'DRUM',BAG:'BAG',BAGS:'BAG',BOX:'BOX',BOXES:'BOX'};
export function canonicalBillUnit(value:any,quantity:any){
 let text=normalized(value).replace(/\.$/,'');
 const combined=text.match(/^([\d., ]+)\s*([A-Z][A-Z .-]*)$/);
 if(combined){const count=canonicalBillNumber(combined[1]),expected=canonicalBillNumber(quantity);if(count===null||expected===null||count!==expected)return null;text=combined[2]!.trim();}
 return unitAliases[text]||text;
}

// Only collapse phone separators in labelled or standalone phone numbers.
function partyKey(value:unknown){
 return String(value??'').normalize('NFKC').toUpperCase()
  .replace(/(^[ \t]*|\b(?:TEL(?:EPHONE)?|PHONE|MOBILE|FAX)\b[.: \t]*)(\+?[\d(][\d(). \t-]*\d)(?=[ \t]*$|[,;]|\s+[A-Z])/gm,
   (match,prefix,phone)=>{
    const digits=phone.replace(/\D/g,'');
    if(digits.length<7||digits.length>15)return match;
    return (prefix.trim()?' '+(prefix.includes('FAX')?'FAX':'TEL')+' ':' ')+digits;
   })
  .replace(/(?<!\d)[,.]|[,.](?!\d)/g,' ').replace(/\s+/g,' ').trim();
}

export function equivalentBillCheck(check:any,checks:any[]=[]){
 if(['shipper','consignee','notify'].includes(check.field))return partyKey(check.expected)===partyKey(check.actual);
 if(normalized(check.expected)===normalized(check.actual))return true;
 if(['quantity','weightKg','cbm'].includes(check.field)){
  const expected=canonicalBillNumber(check.expected),actual=canonicalBillNumber(check.actual);return expected!==null&&actual!==null&&expected===actual;
 }
 if(check.field==='unit'){
  const quantity=checks.find(row=>row.source===check.source&&row.field==='quantity');
  const expected=canonicalBillUnit(check.expected,check.expectedQuantity??quantity?.expected),actual=canonicalBillUnit(check.actual,check.actualQuantity??quantity?.actual);
  return expected!==null&&actual!==null&&expected===actual;
 }
 if(['origin','destination'].includes(check.field)){
  const expected=normalized(check.expected),actual=normalized(check.actual);
  const spacing=(text:string)=>text.replace(/\s*,\s*/g,',');
  if(spacing(expected)===spacing(actual))return true;
  if(![expected,actual].every(text=>/\b(?:GWANGYANG|KWANGYANG)\b/.test(text)))return false;
  // KRKWA is a different catalog location; do not alias port codes.
  if([expected,actual].some(text=>/\bKRKWA\b/.test(text)))return false;
  if(check.portCode!=='KRKAN'&&![expected,actual].every(text=>/\bKOREA\b/.test(text)))return false;
  const key=(text:string)=>text.replace(/\bKWANGYANG\b/g,'GWANGYANG').replace(/\bKRKAN\b/g,'KOREA').replace(/[^A-Z0-9]+/g,' ').trim();
  return key(expected)===key(actual);
 }
 return false;
}
