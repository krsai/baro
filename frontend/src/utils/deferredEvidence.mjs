import {readEvidenceFile} from './evidenceAttachments.mjs';

export function stageEvidenceFile(file,id=crypto.randomUUID()){
 return {path:`/nas-evidence/${id}/${encodeURIComponent(file.name)}`,reference:'',pendingFile:file};
}

// Stable IDs and original File bytes survive an uncertain upload retry.
export async function uploadDeferredEvidence(files,upload,onUploaded=()=>{}){
 const result=[];
 for(const item of files){
  if(!item.pendingFile){result.push(item);continue;}
  const saved=await upload({clientKey:item.path.split('/')[2],fileName:item.pendingFile.name,contentBase64:await readEvidenceFile(item.pendingFile)});
  const ready={...saved,reference:item.reference||''};
  result.push(ready);onUploaded(item,ready);
 }
 return result;
}
