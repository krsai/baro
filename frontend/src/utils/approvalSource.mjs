// Resolve actual source IDs; never use a management number as a route ID.
export function approvalSourcePath(detail,row={},orgType) {
 if(!detail)return null;
 const segment=value=>encodeURIComponent(String(value));
 if(detail.menu==='SHIPPING'){
  if((detail.operation||'DELETE')==='DELETE'&&detail.status==='APPROVED')return null;
  const id=detail.operation==='CREATE'?detail.result?.id:detail.sourceId;
  if(!id)return null;
  if(orgType==='SERVICE')return '/shipping/'+segment(id);
  if(orgType==='MANUFACTURER'||orgType==='BRAND')return '/shipping?id='+segment(id);
  return null;
 }
 if(detail.menu==='INVOICE'){
  if(detail.operation==='CREATE'){const id=detail.result?.id;return id?'/invoices/'+segment(id):null;}
  const id=detail.sourceId||detail.before?.invoice?.id;
  return id?'/invoices/'+segment(id):null;
 }
 if(detail.menu==='BANK_LEDGER'){
  const id=detail.ledgerEntryId||detail.before?.entry?.id||(detail.sourceKind==='ledger'&&detail.operation!=='CREATE'?detail.sourceId:null)||detail.result?.entryIds?.[0];
  return id?'/bank-ledger/edit/'+segment(id):null;
 }
 const kind=detail.sourceKind||'request';
 const id=detail.sourceId||detail.requestId||detail.before?.document?.id||(row.kind==='EXPENSE_REQUEST'?row.id:null);
 return id&&['request','cost','legacy'].includes(kind)?'/outsourcing-record/edit/'+kind+'/'+segment(id):null;
}

export const approvalDialogText={
 ko:{source:'원문으로 이동',unavailable:'아직 원문이 생성되지 않았습니다.',denied:'원문 화면 조회 권한이 없습니다.',drafter:'신청자',date:'신청일',reason:'신청 사유',reference:'관리번호',target:'신청 대상',discard:'입력 중인 사유를 버리고 원문으로 이동하시겠습니까?'},
 en:{source:'Open source',unavailable:'The source has not been created yet.',denied:'You do not have access to the source screen.',drafter:'Requested by',date:'Request date',reason:'Request reason',reference:'Reference',target:'Subject',discard:'Discard the reason being entered and open the source?'},
 vi:{source:'Mở bản gốc',unavailable:'Bản gốc chưa được tạo.',denied:'Bạn không có quyền xem màn hình bản gốc.',drafter:'Người đề nghị',date:'Ngày đề nghị',reason:'Lý do đề nghị',reference:'Số quản lý',target:'Đối tượng',discard:'Bỏ lý do đang nhập và mở bản gốc?'},
};
