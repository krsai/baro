import {randomUUID,createHash} from 'node:crypto';
export async function readyEvidence(db,orgId,actorId,purpose='EXPENSE'){
 const id=randomUUID(),fileName=id+'.pdf';
 await db.evidenceAttachment.create({data:{id,orgId,createdByEmployeeId:actorId,purpose,originalFileName:fileName,contentType:'application/pdf',byteSize:10,sha256:createHash('sha256').update(id).digest('hex'),storageRoot:'https://nas.example.test/'+orgId,storageKey:fileName,status:'READY',readyAt:new Date()}});
 return {path:'/nas-evidence/'+id+'/'+fileName,reference:''};
}
