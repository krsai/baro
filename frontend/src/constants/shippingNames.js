// SR is the request; shipment details collect the ongoing transport work.
// Actual B/L, AWB and Waybill document types keep their own names.
export const shippingNames={
 ko:{transport:'운송',request:'운송의뢰',details:'운송 상세'},
 en:{transport:'Transport',request:'Shipping Request',details:'Shipment Details'},
 vi:{transport:'Vận chuyển',request:'Yêu cầu vận chuyển',details:'Chi tiết vận chuyển'},
};

// Display names only; existing SALES/PURCHASE source IDs and links stay intact.
export const shippingNoteNames={
 ko:{debit:'매출',credit:'매입',title:'운송 정산',number:'정산번호',bill:'대상 BL',whole:'운송건 전체',pending:'저장 시 부여',newSales:'매출 등록',newPurchase:'매입 등록',party:'정산처'},
 en:{debit:'Sales',credit:'Purchases',title:'Shipment Settlement',number:'Settlement Number',bill:'Target BL',whole:'Whole Shipment',pending:'Assigned On Save',newSales:'New Sale',newPurchase:'New Purchase',party:'Settlement Party'},
 vi:{debit:'Doanh Thu',credit:'Chi Phí',title:'Quyết Toán Vận Chuyển',number:'Số Quyết Toán',bill:'BL Áp Dụng',whole:'Toàn Bộ Lô Hàng',pending:'Cấp Khi Lưu',newSales:'Thêm Doanh Thu',newPurchase:'Thêm Chi Phí',party:'Đối Tác Quyết Toán'},
};
export const shippingSettlementText={
 ko:{save:'청구서 저장',select:'청구서 번호',new:'새 청구서',issue:'청구서 발행',retryIssue:'같은 발행 재시도',statement:'청구서',issued:'발행 완료',print:'출력 / PDF',remark:'리마크',code:'회계 코드'},
 en:{save:'Save Settlement',select:'Invoice Number',new:'New Invoice',issue:'Issue Invoice',retryIssue:'Retry Same Issue',statement:'Settlement Invoice',issued:'Issued',print:'Print / PDF',remark:'Remarks',code:'Accounting Code'},
 vi:{save:'Lưu Quyết Toán',select:'Số Bảng Quyết Toán',new:'Bảng Quyết Toán Mới',issue:'Phát Hành Bảng Quyết Toán',retryIssue:'Thử Lại Phát Hành',statement:'Bảng Quyết Toán',issued:'Đã Phát Hành',print:'In / PDF',remark:'Ghi Chú',code:'Mã Kế Toán'},
};
export const shippingInvoiceActionText={
 ko:{issue:'청구서 발행',resume:'청구서 이어서 발행',view:'청구서 보기'},
 en:{issue:'Issue Invoice',resume:'Continue Invoice',view:'View Invoice'},
 vi:{issue:'Phát Hành Hóa Đơn',resume:'Tiếp Tục Hóa Đơn',view:'Xem Hóa Đơn'},
};

Object.assign(shippingSettlementText.ko,{registerNew:'새로 등록',delete:'삭제',retryDelete:'같은 삭제 재시도',deleteConfirm:'이 청구서 초안을 삭제하시겠습니까? 저장하지 않은 변경 내용도 사라집니다.',deleted:'초안을 삭제했습니다.'});
Object.assign(shippingSettlementText.en,{registerNew:'Register New',delete:'Delete',retryDelete:'Retry Same Deletion',deleteConfirm:'Delete this draft and discard its unsaved changes?',deleted:'Draft deleted.'});
Object.assign(shippingSettlementText.vi,{registerNew:'Đăng ký mới',delete:'Xóa',retryDelete:'Thử lại cùng yêu cầu xóa',deleteConfirm:'Xóa bản nháp này và bỏ các thay đổi chưa lưu?',deleted:'Đã xóa bản nháp.'});
