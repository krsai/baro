// Adopt only proven background blank fills; keep local edits and reject any
// unrelated server change so normal version-conflict protection stays intact.
export function mergeDocumentOperationFill(baseline,draft,incoming,receipt){
 if(!receipt?.fields)return null;
 const expected={...baseline};
 for(const [key,value] of Object.entries(receipt.fields)){
  if(!['vessel','voyage','etd','eta','routeDateDESTINATION_DOOR'].includes(key))continue;
  if(!String(baseline[key]??'').trim()&&incoming[key]===value)expected[key]=value;
 }
 if(JSON.stringify(expected)!==JSON.stringify(incoming))return null;
 return Object.fromEntries(Object.entries(incoming).map(([key,value])=>[key,JSON.stringify(draft[key])===JSON.stringify(baseline[key])?value:draft[key]]));
}
