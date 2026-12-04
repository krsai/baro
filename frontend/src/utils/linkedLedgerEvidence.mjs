import {nasEvidence} from './evidenceAttachments.mjs';

export function ledgerEvidenceSelection(rows){
 const expenseItemIds=new Set(),invoiceIds=new Set(),expenseRequestIds=new Set();
 for(const row of rows){
  if(row.entryKind!=='BANK')continue;
  if(row.evidenceType==='EXPENSE'&&Number.isSafeInteger(row.document?.id))expenseRequestIds.add(row.document.id);
  if(row.evidenceType==='EXPENSE')for(const item of row.expenseItems||[])if(item.itemId)expenseItemIds.add(item.itemId);
  if(row.evidenceType==='INVOICE'&&row.document?.id)invoiceIds.add(row.document.id);
 }
 return {expenseRequestIds:[...expenseRequestIds].sort((a,b)=>a-b),expenseItemIds:[...expenseItemIds].sort(),invoiceIds:[...invoiceIds].sort()};
}

export function mergedLedgerEvidence(direct,documents){
 const files=new Map();
 const add=(file,origin)=>{
  if(!file?.path)return;
  const key=nasEvidence(file)?'nas:'+file.path.split('/')[2]:file.path.replaceAll('\\','/').trim();
  const existing=files.get(key);
  if(existing){if(!existing.origins.some(item=>item.key===origin.key))existing.origins.push(origin);return;}
  files.set(key,{...file,origins:[origin]});
 };
 for(const file of direct||[])add(file,{key:'direct',kind:'DIRECT'});
 for(const document of documents||[])for(const file of document.files||[])add(file,{key:document.kind+':'+document.id,...document,files:undefined});
 return {files:[...files.values()],appDocuments:(documents||[]).filter(document=>document.appDocument)};
}

export const linkedEvidenceText={
 ko:{view:'증빙 보기',title:'입출금 증빙',direct:'직접 첨부',EXPENSE:'비용신청',INVOICE:'앱 청구서',open:'원문 열기 / 출력',download:'다운로드',loading:'연결 증빙 확인 중',failed:'연결 증빙을 불러오지 못했습니다.',retry:'다시 시도',empty:'등록된 증빙 없음',original:'발행 원문에서 출력·PDF 다운로드할 수 있습니다.',status:'현재 상태',ISSUED:'발행',APPROVED:'승인',CANCELLED:'발행 취소',DELETED:'삭제',UNAPPROVED:'미승인'},
 en:{view:'View evidence',title:'Transaction evidence',direct:'Direct attachment',EXPENSE:'Expense request',INVOICE:'App invoice',open:'Open original / print',download:'Download',loading:'Loading linked evidence',failed:'Unable to load linked evidence.',retry:'Retry',empty:'No evidence registered',original:'Print or download PDF from the issued original.',status:'Current status',ISSUED:'Issued',APPROVED:'Approved',CANCELLED:'Cancelled',DELETED:'Deleted',UNAPPROVED:'Unapproved'},
 vi:{view:'Xem chứng từ',title:'Chứng từ thu chi',direct:'Đính kèm trực tiếp',EXPENSE:'Đề nghị chi phí',INVOICE:'Hóa đơn ứng dụng',open:'Mở bản gốc / in',download:'Tải xuống',loading:'Đang tải chứng từ liên kết',failed:'Không thể tải chứng từ liên kết.',retry:'Thử lại',empty:'Chưa có chứng từ',original:'In hoặc tải PDF từ bản gốc đã phát hành.',status:'Trạng thái hiện tại',ISSUED:'Đã phát hành',APPROVED:'Đã duyệt',CANCELLED:'Đã hủy phát hành',DELETED:'Đã xóa',UNAPPROVED:'Chưa duyệt'},
};
Object.assign(linkedEvidenceText.ko,{openFile:'파일 열어보기'});
Object.assign(linkedEvidenceText.en,{openFile:'Open file'});
Object.assign(linkedEvidenceText.vi,{openFile:'Mở tệp'});
