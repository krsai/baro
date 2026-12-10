// Private file bytes stay in the draft store; saving a draft never uploads to NAS.
export async function packPersonalDraft(value){
 if(value instanceof File){
  const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=reject;r.readAsDataURL(value);});
  return {__personalDraftFile:true,name:value.name,type:value.type,lastModified:value.lastModified,data};
 }
 if(Array.isArray(value))return Promise.all(value.map(packPersonalDraft));
 if(value&&typeof value==='object'){const pairs=await Promise.all(Object.entries(value).map(async([k,v])=>[k,await packPersonalDraft(v)]));return Object.fromEntries(pairs);}
 return value;
}
export function unpackPersonalDraft(value){
 if(value?.__personalDraftFile===true){const bytes=Uint8Array.from(atob(value.data.split(',')[1]),c=>c.charCodeAt(0));return new File([bytes],value.name,{type:value.type,lastModified:value.lastModified});}
 if(Array.isArray(value))return value.map(unpackPersonalDraft);
 if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,unpackPersonalDraft(v)]));
 return value;
}
