const text=value=>typeof value==='string'||typeof value==='number'?String(value):'';
export const personalDraftLines=content=>[content?.items,content?.rows,content?.lines].find(Array.isArray)||[];
export function personalDraftSummary(content,context={}){
 const stored=content?.__personalDraftSummary||{},fields=content?.fields||{};
 return {party:text(context.party||stored.party||fields.buyer?.name||fields.buyerName||fields.customerName||personalDraftLines(content)[0]?.counterparty?.name).slice(0,200),date:text(content?.requestDate||content?.entryDate||fields.date||personalDraftLines(content)[0]?.transactionDate).slice(0,30),remark:text(content?.remark||fields.notes||fields.remark).slice(0,240),lineCount:personalDraftLines(content).length};
}
export function personalDraftInput(content){const {__personalDraftSummary,...input}=content;return input;}
export function personalDraftFileNames(content){
 const names=[];
 const visit=(value,depth=0)=>{if(!value||typeof value!=='object'||depth>12||names.length>=100)return;
  if(value.__personalDraftFile===true){names.push(text(value.name));return;}
  if(!value.pendingFile){
   if((value.fileName||value.name)&&(value.nasFileId||value.storageKey||value.path))names.push(text(value.fileName||value.name));
   else if(typeof value.path==='string'&&/^\/nas-evidence\/[a-f0-9-]+\//i.test(value.path)){const name=value.path.split('/').slice(3).join('/');try{names.push(decodeURIComponent(name));}catch{names.push(name);}}
  }
  for(const [key,item]of Object.entries(value)){if(key!=='data')visit(item,depth+1);}
 };
 visit(content);return names;
}
