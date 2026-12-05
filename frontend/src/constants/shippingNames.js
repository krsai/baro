// SR is the request; shipment details collect the ongoing transport work.
// Actual B/L, AWB and Waybill document types keep their own names.
export const shippingNames={
 ko:{transport:'운송',request:'운송의뢰',details:'운송상세'},
 en:{transport:'Transport',request:'Shipping Request',details:'Shipment Details'},
 vi:{transport:'Vận chuyển',request:'Yêu cầu vận chuyển',details:'Chi tiết vận chuyển'},
};

// Display names only; existing SALES/PURCHASE source IDs and links stay intact.
export const shippingNoteNames={debit:'Debit Note',credit:'Credit Note',title:'Debit Note / Credit Note'};
