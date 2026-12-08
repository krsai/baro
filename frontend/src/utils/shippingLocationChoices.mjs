// These are display snapshots, never inferred master/preset identities.
export function selectedPort(value,code){
 const savedCode=code||String(value||'').match(/\(([A-Z]{2}[A-Z0-9]{3})\)/)?.[1];
 if(!/^[A-Z]{2}[A-Z0-9]{3}$/.test(savedCode||''))return null;
 const name=String(value||'').split(' ('+savedCode+')')[0]||savedCode;
 return {id:savedCode,code:savedCode,name,country:savedCode.slice(0,2),current:true};
}
export function portChoices(rows,current,preview){
 const result=[],seen=new Set();
 for(const row of [current,preview,...rows])if(row&&!seen.has(row.code)){seen.add(row.code);result.push({...row,id:row.code});}
 return result;
}

// Include every contact field; equal labels/addresses alone do not identify a place.
export function addressChoiceKey(value={}) {
 return JSON.stringify(['label','address','contactName','phone','country'].map(key=>String(value[key]||'').trim().replace(/\s+/g,' ').toLocaleLowerCase()));
}
export function addressChoices(rows) {
 const result=[],seen=new Map();
 for(const row of rows){
  const key=addressChoiceKey({...row.data,label:row.label}),prior=seen.get(key);
  if(prior){if(!row.current&&!row.registered&&!prior.source)prior.source=row;continue;}
  const choice={...row};seen.set(key,choice);result.push(choice);
 }
 return result;
}
