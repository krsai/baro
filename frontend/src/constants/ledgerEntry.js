import {payrollPayableText} from './payrollPayable.js';
const ledgerTaxText={ko:{server:'로컬',app:'앱',subtotal:'공급가액',vatRate:'VAT (%)',vatAmount:'VAT 금액'},en:{server:'Local',app:'App',subtotal:'Before VAT',vatRate:'VAT (%)',vatAmount:'VAT amount'},vi:{server:'Cục bộ',app:'Ứng dụng',subtotal:'Trước VAT',vatRate:'VAT (%)',vatAmount:'Tiền VAT'}};
export const ledgerEntryText={
 ko:{...payrollPayableText.ko,OPENING:"이월 미수·미지급",BANK:'입출금',FEE:'수수료',WRITEOFF:'대손 처리',details:'상세 입력',link:'증빙 연결',search:'관리번호·거래처 검색',select:'선택',empty:'검색 결과가 없습니다.',searchHint:'관리번호 또는 거래처 이름으로 검색하세요.',total:'문서 금액',remaining:'미처리 금액',addFee:'수수료 행 추가',addLoss:'대손 행 추가',parent:'연결 행',feeReason:'수수료 내용',lossReason:'대손 사유',noncash:'은행 잔액에는 반영하지 않습니다.',matched:'문서 연결 금액',bank:'실제 입출금액',hint:'수수료·대손은 해당 입출금 행 아래에 따로 기록합니다.',items:'비용 신청 항목별 지급액',limit:'최대 50행까지 등록할 수 있습니다.',reason:'용도 / 내용',noAccount:'먼저 계좌를 선택하세요.',FILE:'자체 보관',INVOICE:'청구서',EXPENSE:'비용 신청',difference:'차이',feeHint:'실입금에 공제된 수수료 또는 실출금에 포함된 수수료입니다.',WRITEOFFHint:'받지 못한 금액과 대손 사유를 입력하세요.'},
 en:{...payrollPayableText.en,OPENING:"Opening Receivables / Payables",BANK:'Bank transaction',FEE:'Fee',WRITEOFF:'Bad debt write-off',details:'Details',link:'Link evidence',search:'Search reference or partner',select:'Select',empty:'No matching documents.',searchHint:'Search by reference or partner name.',total:'Document amount',remaining:'Unmatched amount',addFee:'Add fee row',addLoss:'Add write-off row',parent:'Linked row',feeReason:'Fee description',lossReason:'Write-off reason',noncash:'Does not change the bank balance.',matched:'Document matching amount',bank:'Actual bank amount',hint:'Record fees and write-offs as separate rows below the bank transaction.',items:'Payments by expense item',limit:'Up to 50 rows can be registered.',reason:'Purpose / description',noAccount:'Select an account first.',FILE:'Own records',INVOICE:'Invoice',EXPENSE:'Expense request',difference:'Difference',feeHint:'Fee withheld from the receipt or included in the actual withdrawal.',WRITEOFFHint:'Enter the uncollectible amount and the reason.'},
 vi:{...payrollPayableText.vi,OPENING:"Công nợ đầu kỳ",BANK:'Thu chi',FEE:'Phí',WRITEOFF:'Xử lý nợ xấu',details:'Chi tiết',link:'Liên kết chứng từ',search:'Tìm mã hoặc đối tác',select:'Chọn',empty:'Không tìm thấy tài liệu.',searchHint:'Tìm theo mã quản lý hoặc tên đối tác.',total:'Giá trị chứng từ',remaining:'Số tiền chưa đối chiếu',addFee:'Thêm dòng phí',addLoss:'Thêm dòng nợ xấu',parent:'Dòng liên kết',feeReason:'Nội dung phí',lossReason:'Lý do xử lý nợ xấu',noncash:'Không làm thay đổi số dư ngân hàng.',matched:'Số tiền đối chiếu chứng từ',bank:'Số tiền thực thu chi',hint:'Ghi phí và nợ xấu thành dòng riêng bên dưới giao dịch.',items:'Thanh toán từng khoản chi',limit:'Tối đa 50 dòng.',reason:'Mục đích / nội dung',noAccount:'Chọn tài khoản trước.',FILE:'Tự lưu trữ',INVOICE:'Hóa đơn',EXPENSE:'Đề nghị chi',difference:'Chênh lệch',feeHint:'Phí khấu trừ từ tiền thu hoặc đã bao gồm trong tiền thực chi.',WRITEOFFHint:'Nhập số tiền không thu được và lý do.'}
};

Object.assign(ledgerEntryText.ko,{editTitle:'입출금 상세',edit:'상세',delete:'삭제',deleted:'삭제됨',includeDeleted:'삭제 내역 포함',code:'비용·회계 코드',linked:'연결 증빙',memo:'비고 / 사유'});
Object.assign(ledgerEntryText.en,{editTitle:'transaction Details',edit:'Details',delete:'Delete',deleted:'Deleted',includeDeleted:'Include deleted entries',code:'Expense / accounting code',linked:'Linked evidence',memo:'Note / reason'});
Object.assign(ledgerEntryText.vi,{editTitle:'Chi tiết thu chi',edit:'Chi tiết',delete:'Xóa',deleted:'Đã xóa',includeDeleted:'Hiện giao dịch đã xóa',code:'Mã chi phí / kế toán',linked:'Chứng từ liên kết',memo:'Ghi chú / lý do'});

ledgerEntryText.ko.deleteReason='삭제 사유';ledgerEntryText.en.deleteReason='Deletion reason';ledgerEntryText.vi.deleteReason='Lý do xóa';

ledgerEntryText.ko.purpose="\uC6A9\uB3C4";ledgerEntryText.en.purpose="Purpose";ledgerEntryText.vi.purpose="M\u1ee5c \u0111\u00edch";
Object.assign(ledgerEntryText.ko,{codeDescription:'항목 설명',remark:'리마크',evidenceKind:'증빙 종류'});
Object.assign(ledgerEntryText.en,{codeDescription:'Item description',remark:'Remark',evidenceKind:'Evidence type'});
Object.assign(ledgerEntryText.ko,{netChange:'순증감',documentRemark:'REMARK'});
Object.assign(ledgerEntryText.en,{netChange:'Net change',documentRemark:'REMARK'});
Object.assign(ledgerEntryText.vi,{netChange:'Biến động ròng',documentRemark:'REMARK'});
Object.assign(ledgerEntryText.vi,{codeDescription:'Diễn giải khoản mục',remark:'Ghi chú',evidenceKind:'Loại chứng từ'});
Object.assign(ledgerEntryText.ko,{bankFeeLabel:'은행 수수료',removeFeeLabel:'은행 수수료 삭제'});
Object.assign(ledgerEntryText.en,{bankFeeLabel:'Bank fee',removeFeeLabel:'Remove bank fee'});
Object.assign(ledgerEntryText.vi,{bankFeeLabel:'Phí ngân hàng',removeFeeLabel:'Xóa phí ngân hàng'});

Object.assign(ledgerEntryText.ko,{connected:'연결됨',unlinked:'미연결',close:'닫기',addFeeCompact:'추가',amountCurrency:'금액 통화 · 표시 순서',feeCurrency:'수수료 출금 통화',actualFeeHint:'수수료는 선택한 계좌의 별도 실제 출금으로 저장됩니다. 받는 곳에 수수료를 받는 은행을 선택하세요.'});
Object.assign(ledgerEntryText.en,{connected:'Linked',unlinked:'Unlinked',close:'Close',addFeeCompact:'Add',amountCurrency:'Amount currency / display order',feeCurrency:'Fee debit currency',actualFeeHint:'The fee is saved as a separate actual withdrawal. Select the bank receiving the fee.'});
Object.assign(ledgerEntryText.vi,{connected:'Đã liên kết',unlinked:'Chưa liên kết',close:'Đóng',addFeeCompact:'Thêm',amountCurrency:'Tiền tệ / thứ tự hiển thị',feeCurrency:'Tiền tệ trừ phí',actualFeeHint:'Phí được lưu thành khoản chi thực tế riêng. Chọn ngân hàng nhận phí.'});

Object.assign(ledgerEntryText.ko,{confirm:'\uD655\uC778',BANK_FEE:ledgerEntryText.ko.bankFeeLabel});
Object.assign(ledgerEntryText.en,{confirm:'Confirm',BANK_FEE:ledgerEntryText.en.bankFeeLabel});
Object.assign(ledgerEntryText.vi,{confirm:'X\u00e1c nh\u1eadn',BANK_FEE:ledgerEntryText.vi.bankFeeLabel});
for(const language of ['ko','en','vi'])Object.assign(ledgerEntryText[language],ledgerTaxText[language]);
Object.assign(ledgerEntryText.ko,{vatUnsplit:'기존 내역은 VAT가 분리되어 있지 않습니다. 세율을 입력하면 실제 입출금액을 유지하며 분리합니다.'});
Object.assign(ledgerEntryText.en,{vatUnsplit:'This record has no VAT breakdown. Enter a rate to split it while preserving the cash amount.'});
Object.assign(ledgerEntryText.ko,{evidenceReset:'상대·통화 또는 입출금 방향이 변경되어 증빙을 다시 선택해야 합니다.'});
Object.assign(ledgerEntryText.en,{evidenceReset:'The party, currency or transaction direction changed. Select the evidence again.'});
Object.assign(ledgerEntryText.vi,{evidenceReset:'Đối tác, tiền tệ hoặc chiều thu chi đã thay đổi. Vui lòng chọn lại chứng từ.'});
Object.assign(ledgerEntryText.vi,{vatUnsplit:'Bản ghi chưa tách VAT. Nhập thuế suất để tách và giữ nguyên số tiền thu chi.'});

ledgerEntryText.ko.NONE='증빙 없음';ledgerEntryText.en.NONE='No evidence';ledgerEntryText.vi.NONE='Không có chứng từ';
