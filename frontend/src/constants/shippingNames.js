// SR is the request; shipment details collect the ongoing transport work.
// Actual B/L, AWB and Waybill document types keep their own names.
export const shippingNames={
 ko:{transport:'운송',request:'운송의뢰',details:'운송상세'},
 en:{transport:'Transport',request:'Shipping Request',details:'Shipment Details'},
 vi:{transport:'Vận chuyển',request:'Yêu cầu vận chuyển',details:'Chi tiết vận chuyển'},
};

// Display names only; existing SALES/PURCHASE source IDs and links stay intact.
export const shippingNoteNames={
 ko:{debit:'청구',credit:'지급',title:'운송 정산',number:'정산번호',bill:'대상 BL',whole:'운송건 전체',pending:'저장 시 자동 부여'},
 en:{debit:'Billing',credit:'Payable',title:'Shipment Settlement',number:'Settlement Number',bill:'Target BL',whole:'Whole Shipment',pending:'Assigned On Save'},
 vi:{debit:'Thu',credit:'Chi',title:'Quyết Toán Vận Chuyển',number:'Số Quyết Toán',bill:'BL Áp Dụng',whole:'Toàn Bộ Lô Hàng',pending:'Cấp Khi Lưu'},
};
