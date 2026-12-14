import {shippingNoteNames} from './shippingNames.js';
import {shippingNames} from './shippingNames.js';
export const shippingBillText={
 ko:{tab:'Master / House · '+shippingNoteNames.ko.title,shipment:"운송의뢰 (SR)",documents:'서류',title:'BL 상세',newMaster:'Master 추가',newHouse:'House 추가',unlinked:'Master 미연결 House',legacyCharges:'기존 운송건 단위 금액',noMaster:'House를 등록할 Master를 먼저 저장하세요.',noSelection:'등록된 BL이 없습니다.',number:'BL 번호',issuer:'발행사',master:'소속 Master',save:'저장',cancel:'취소',remove:'삭제',retry:'다시 시도',failed:'BL을 저장하지 못했습니다. 입력과 현재 버전을 확인하세요.',required:"BL 번호가 비어 있어 저장할 수 없습니다. 현재 작성 중인 BL의 번호를 입력해 주세요.",hasCharges:'매출·매입 항목이 연결된 BL은 삭제할 수 없습니다.',hasHouses:'House가 연결된 Master는 삭제할 수 없습니다.',saved:'저장했습니다.',source:'입력 구분',MANUAL:'직접 입력',ADDITIONAL:'추가 발생',quantity:'수량',unitPrice:'단가',amount:'금액',party:'청구·지급 대상',ar:shippingNoteNames.ko.debit,ap:shippingNoteNames.ko.credit,unassigned:'운송건 전체 · 미배분',bill:'대상 BL',note:'내부 금액 초안 · 청구서 발행 및 원장 반영 전',deliveryAgent:'화물 인도 연락처',placeOfReceipt:'화물 인수지',placeOfDelivery:'화물 인도지',issueDate:'발행일',issuePlace:'발행지'},
 en:{tab:'Master / House · '+shippingNoteNames.en.title,shipment:"Shipping Request (SR)",documents:'Documents',title:'BL Details',newMaster:'Add Master',newHouse:'Add House',unlinked:'House without Master',legacyCharges:'Existing shipment-level charges',noMaster:'Save a Master before adding a House.',noSelection:'No BL records.',number:'BL Number',issuer:'Issuer',master:'Parent Master',save:'Save',cancel:'Cancel',remove:'Delete',retry:'Retry',failed:'Could not save the BL. Check the input and current version.',required:"The BL number is empty, so this BL cannot be saved. Enter its BL number.",hasCharges:'A BL with sales or purchase items cannot be deleted.',hasHouses:'A Master with Houses cannot be deleted.',saved:'Saved.',source:'Source',MANUAL:'Manual',ADDITIONAL:'Additional',quantity:'Quantity',unitPrice:'Unit Price',amount:'Amount',party:'Bill To / Pay To',ar:shippingNoteNames.en.debit,ap:shippingNoteNames.en.credit,unassigned:'Shipment · Unallocated',bill:'Target BL',note:'Internal draft · not issued or posted to the ledger',deliveryAgent:'Delivery Contact',placeOfReceipt:'Place of Receipt',placeOfDelivery:'Place of Delivery',issueDate:'Issue Date',issuePlace:'Place of Issue'},
 vi:{tab:'Master / House · '+shippingNoteNames.vi.title,shipment:"Yêu cầu vận chuyển (SR)",documents:'Chứng từ',title:'Chi tiết BL',newMaster:'Thêm Master',newHouse:'Thêm House',unlinked:'House chưa có Master',noMaster:'Lưu Master trước khi thêm House.',legacyCharges:'Chi phí cấp lô hàng hiện có',noSelection:'Chưa có BL.',number:'Số BL',issuer:'Đơn vị phát hành',master:'Master trực thuộc',save:'Lưu',cancel:'Hủy',remove:'Xóa',retry:'Thử lại',failed:'Không thể lưu BL. Kiểm tra dữ liệu và phiên bản hiện tại.',required:"Số BL đang trống nên không thể lưu BL này. Nhập số BL đang lập.",hasCharges:'Không thể xóa BL đã liên kết doanh thu hoặc chi phí.',hasHouses:'Không thể xóa Master đã có House.',saved:'Đã lưu.',source:'Nguồn',MANUAL:'Nhập trực tiếp',ADDITIONAL:'Phát sinh',quantity:'Số lượng',unitPrice:'Đơn giá',amount:'Số tiền',party:'Đối tượng thu / chi',ar:shippingNoteNames.vi.debit,ap:shippingNoteNames.vi.credit,unassigned:'Lô hàng · Chưa phân bổ',bill:'BL áp dụng',note:'Bản nháp nội bộ · chưa phát hành hoặc ghi sổ',deliveryAgent:'Liên hệ giao hàng',placeOfReceipt:'Nơi nhận hàng',placeOfDelivery:'Nơi giao hàng',issueDate:'Ngày phát hành',issuePlace:'Nơi phát hành'},
};
Object.assign(shippingBillText.ko,{composition:'BL 구성',MASTER_ONLY:'Master 1건',MASTER_HOUSE:'Master + House',startBills:'BL로 이동',compositionBlocked:'저장된 Master/House와 다른 구성으로 변경할 수 없습니다.'});
Object.assign(shippingBillText.en,{composition:'BL Composition',MASTER_ONLY:'One Master',MASTER_HOUSE:'Master + House',startBills:'Open BL',compositionBlocked:'The composition conflicts with saved Master/House records.'});
Object.assign(shippingBillText.vi,{composition:'Cấu trúc BL',MASTER_ONLY:'Một Master',MASTER_HOUSE:'Master + House',startBills:'Mở BL',compositionBlocked:'Cấu trúc không phù hợp với các Master/House đã lưu.'});
Object.assign(shippingBillText.ko,{addOptionalBills:'BL 추가 (선택)',shipmentCharges:'운송건 매출·매입',directTab:'매출·매입'});
Object.assign(shippingBillText.en,{addOptionalBills:'Add BL (Optional)',shipmentCharges:'Shipment Sales / Purchases',directTab:'Sales / Purchases'});
Object.assign(shippingBillText.vi,{addOptionalBills:'Thêm BL (Tùy Chọn)',shipmentCharges:'Doanh Thu / Chi Phí Lô Hàng',directTab:'Doanh Thu / Chi Phí'});
Object.assign(shippingBillText.ko,{shipmentTotals:'운송건 전체 합계 (모든 BL 포함)'});
Object.assign(shippingBillText.en,{shipmentTotals:'Shipment Total (All BL Included)'});
Object.assign(shippingBillText.vi,{shipmentTotals:'Tổng Lô Hàng (Gồm Tất Cả BL)'});
Object.assign(shippingBillText.ko,{requestTitle:shippingNames.ko.request,transportDetails:shippingNames.ko.details,selectBills:'BL 종류 선택',NONE:'BL 없이 진행',dc:shippingNoteNames.ko.title,ar:shippingNoteNames.ko.debit,ap:shippingNoteNames.ko.credit,dcScope:'정산할 대상 BL을 확인하세요.'});
Object.assign(shippingBillText.en,{requestTitle:shippingNames.en.request,transportDetails:shippingNames.en.details,selectBills:'Select BL Type',NONE:'Continue Without BL',dc:shippingNoteNames.en.title,ar:shippingNoteNames.en.debit,ap:shippingNoteNames.en.credit,dcScope:'Check the target BL for settlement.'});
Object.assign(shippingBillText.vi,{requestTitle:shippingNames.vi.request,transportDetails:shippingNames.vi.details,selectBills:'Chọn Loại BL',NONE:'Tiếp Tục Không Có BL',dc:shippingNoteNames.vi.title,ar:shippingNoteNames.vi.debit,ap:shippingNoteNames.vi.credit,dcScope:'Kiểm tra BL áp dụng cho quyết toán.'});
Object.assign(shippingBillText.ko,{masterDocument:'Master BL · AWB',houseDocument:'House BL · AWB'});
Object.assign(shippingBillText.en,{masterDocument:'Master BL · AWB',houseDocument:'House BL · AWB'});
Object.assign(shippingBillText.vi,{masterDocument:'Master BL · AWB',houseDocument:'House BL · AWB'});

Object.assign(shippingBillText.ko,{receiveTransport:'운송 접수'});

Object.assign(shippingBillText.en,{receiveTransport:'Accept Shipment'});

Object.assign(shippingBillText.vi,{receiveTransport:'Tiếp Nhận Vận Chuyển'});

Object.assign(shippingBillText.ko,{"newMaster":"MBL 추가","newHouse":"HBL 추가","hasDocuments":"저장된 출력본이 연결된 서류는 제거할 수 없습니다.","required":"BL 번호가 비어 있어 저장할 수 없습니다. 현재 작성 중인 BL의 번호를 입력해 주세요."});

Object.assign(shippingBillText.en,{"newMaster":"Add MBL","newHouse":"Add HBL","hasDocuments":"A document with saved review copies cannot be removed.","required":"The BL number is empty, so this BL cannot be saved. Enter its BL number."});

Object.assign(shippingBillText.vi,{"newMaster":"Thêm MBL","newHouse":"Thêm HBL","hasDocuments":"Không Thể Gỡ Chứng Từ Có Bản In Đã Lưu.","required":"Số BL đang trống nên không thể lưu BL này. Nhập số BL đang lập."});

Object.assign(shippingBillText.ko,{"master":"MBL 연결 (선택)","unlinked":"독립 HBL"});

Object.assign(shippingBillText.en,{"master":"Linked MBL (Optional)","unlinked":"Standalone HBL"});

Object.assign(shippingBillText.vi,{"master":"Liên Kết MBL (Tùy Chọn)","unlinked":"HBL Độc Lập"});

Object.assign(shippingBillText.ko,{transportDetails:shippingNames.ko.details});

Object.assign(shippingBillText.en,{transportDetails:shippingNames.en.details});

Object.assign(shippingBillText.vi,{transportDetails:shippingNames.vi.details});
