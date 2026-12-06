// SR is the request; shipment details collect the ongoing transport work.
// Actual B/L, AWB and Waybill document types keep their own names.
export const shippingNames={
 ko:{transport:'운송',request:'운송의뢰',details:'운송상세'},
 en:{transport:'Transport',request:'Shipping Request',details:'Shipment Details'},
 vi:{transport:'Vận chuyển',request:'Yêu cầu vận chuyển',details:'Chi tiết vận chuyển'},
};

// Display names only; existing SALES/PURCHASE source IDs and links stay intact.
export const shippingNoteNames={
 ko:{debit:'매출',credit:'매입',title:'운송 정산',number:'정산번호',bill:'대상 BL',whole:'운송건 전체',pending:'저장 시 부여',newSales:'매출 등록',newPurchase:'매입 등록',party:'정산처'},
 en:{debit:'Sales',credit:'Purchases',title:'Shipment Settlement',number:'Settlement Number',bill:'Target BL',whole:'Whole Shipment',pending:'Assigned On Save',newSales:'New Sale',newPurchase:'New Purchase',party:'Settlement Party'},
 vi:{debit:'Doanh Thu',credit:'Chi Phí',title:'Quyết Toán Vận Chuyển',number:'Số Quyết Toán',bill:'BL Áp Dụng',whole:'Toàn Bộ Lô Hàng',pending:'Cấp Khi Lưu',newSales:'Thêm Doanh Thu',newPurchase:'Thêm Chi Phí',party:'Đối Tác Quyết Toán'},
};
