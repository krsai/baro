import {evidenceReference,validEvidencePath,isLegacyNoEvidence} from './evidenceReference.mjs';
import {nasEvidence} from './evidenceAttachments.mjs';
export const documentEvidenceText={
 ko:{title:'증빙',add:'증빙 추가',remove:'증빙 제거',reference:'증빙 번호',path:'증빙 파일 전체 경로',required:'관리번호에 연결할 증빙의 전체 경로를 확인해 주세요.'},
 en:{title:'Evidence',add:'Add Evidence',remove:'Remove Evidence',reference:'Evidence Number',path:'Full Evidence File Path',required:'Check The Full Paths Of The Evidence For This Document.'},
 vi:{title:'Chứng Từ',add:'Thêm Chứng Từ',remove:'Xóa Chứng Từ',reference:'Số Chứng Từ',path:'Đường Dẫn Đầy Đủ Của Tệp Chứng Từ',required:'Kiểm Tra Đường Dẫn Đầy Đủ Của Chứng Từ Cho Hồ Sơ Này.'},
};
Object.assign(documentEvidenceText.ko,{legacyReadOnly:'기존 경로 증빙 · 조회 전용',required:'앱 증빙 또는 회사 NAS 첨부를 선택해 주세요.'});
Object.assign(documentEvidenceText.en,{legacyReadOnly:'Legacy Path Evidence · Read Only',required:'Select App Evidence Or A Company NAS Attachment.'});
Object.assign(documentEvidenceText.vi,{legacyReadOnly:'Chứng Từ Đường Dẫn Cũ · Chỉ Xem',required:'Chọn Chứng Từ Trong Ứng Dụng Hoặc Tệp NAS Công Ty.'});
Object.assign(documentEvidenceText.ko,{none:'등록된 증빙 없음'});
Object.assign(documentEvidenceText.en,{none:'No evidence registered'});
Object.assign(documentEvidenceText.vi,{none:'Chưa có chứng từ'});
export function documentEvidence(document,legacy=[]){
 if(Array.isArray(document?.evidenceFiles))return document.evidenceFiles;
 return [...new Map(legacy.map(item=>({path:item.details?.evidenceFile||item.evidenceNumber||'',reference:item.details?.reference||''})).filter(item=>item.path&&!item.path.startsWith('IBT:')&&!isLegacyNoEvidence(item)).map(item=>[JSON.stringify(item),item])).values()];
}
export function validDocumentEvidence(items,previous=[],allowLegacyReplacement=false){
 const saved=new Set(previous.map(item=>JSON.stringify(item)));
 if(!Array.isArray(items))return false;
 if(!(allowLegacyReplacement&&Array.isArray(items)&&items.some(nasEvidence))&&previous.filter(item=>!nasEvidence(item)).some(item=>!items.some(next=>JSON.stringify(next)===JSON.stringify(item))))return false;
 const ids=items.filter(item=>item.sourceId).map(item=>item.sourceId);
 if(new Set(ids).size!==ids.length||items.some(item=>(item.sourceId!==undefined||item.allocationAmount!==undefined)&&(!/^[-\w]{8,80}$/.test(item.sourceId||'')||typeof item.allocationAmount!=='string'||!/^\d{1,20}(\.\d{1,4})?$/.test(item.allocationAmount)||!/[1-9]/.test(item.allocationAmount))))return false;
 return Array.isArray(items)&&items.length<=50&&new Set(items.map(item=>JSON.stringify(item))).size===items.length&&items.every(item=>(validEvidencePath(item.path)&&!item.sourceId||nasEvidence(item)&&item.path.length<=500||saved.has(JSON.stringify(item)))&&typeof item.reference==='string'&&item.reference.length<=500&&!/[\u0000-\u001f\u007f]/.test(item.reference));
}
export const normalizeEvidencePath=evidenceReference;
