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
