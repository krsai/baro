import {documentNumberError} from './documentNumber.js';
import {explainNotice,shippingDeletionReason} from '../utils/noticeReason.mjs';
import {payrollManagementText} from './payrollManagement.js';
import {ledgerFlowText} from './ledgerFlow.js';
import {bankLedgerMessages} from './bankLedgerMessages.js';
import {formatLedgerMoney} from '../utils/bankLedgerMoney.mjs';
import {shippingText} from './shippingRequests.js';
export const changeApprovalText={
 ko:{noCreateApproval:'입출금 등록은 별도 결재 없이 처리합니다.',EXPENSE:'비용 신청',BANK_LEDGER:'입출금',operation:'결재 동작',CREATE:'등록',UPDATE:'수정',DELETE:'삭제',request:'신청',requestUpdate:'수정 신청',requestDelete:'삭제 신청',reason:'신청 사유',approve:'승인',reject:'반려',rejectReason:'반려 사유',cancel:'취소',retry:'재시도',pending:'결재 대기',inbox:'수정·삭제 결재',requester:'신청자',review:'요청 내용 보기',before:'현재 내용',after:'변경 요청',stage:'결재 단계',final:'최종 결재',person:'결재자',submitted:'결재 신청을 저장했습니다.',error:'결재 요청을 처리하지 못했습니다.',changed:'원문이 변경되었습니다. 원문을 다시 열어 신청해 주세요.',required:'실제 결재자를 모두 지정해 주세요.',uncertain:'처리 결과를 확인하지 못했습니다. 같은 요청으로 재시도해 주세요.',already:'진행 중인 수정·삭제 신청이 있습니다.',party:'입출금 대상',PARTNER:'거래처',EMPLOYEE:'직원',ACCOUNT:'회사 계좌',partyRequired:'입출금 대상을 선택해 주세요.',partyInvalid:'해당 회사에서 사용할 수 없는 입출금 대상입니다.',partyMismatch:'연결 증빙의 거래 대상과 일치하지 않습니다.'},
 en:{noCreateApproval:'Bank transactions are created without a separate approval.',EXPENSE:'Expense requests',BANK_LEDGER:'Transactions',operation:'Approval action',CREATE:'Create',UPDATE:'Edit',DELETE:'Delete',request:'Submit request',requestUpdate:'Request edit',requestDelete:'Request deletion',reason:'Request reason',approve:'Approve',reject:'Reject',rejectReason:'Rejection reason',cancel:'Cancel',retry:'Retry',pending:'Awaiting approval',inbox:'Edit and deletion approvals',requester:'Requested by',review:'Review request',before:'Current content',after:'Proposed change',stage:'Approval stage',final:'Final approval',person:'Approver',submitted:'Approval request saved.',error:'Unable to process the approval request.',changed:'The source changed. Reopen it before requesting again.',required:'Select every required approver.',uncertain:'The result is unknown. Retry the same request.',already:'An edit or deletion request is already pending.',party:'Transaction party',PARTNER:'Partner',EMPLOYEE:'Employee',ACCOUNT:'Company account',partyRequired:'Select a transaction party.',partyInvalid:'This transaction party is outside the company scope.',partyMismatch:'The party does not match the linked document.'},
 vi:{noCreateApproval:'Ghi nhận thu chi không cần phê duyệt riêng.',EXPENSE:'Đề nghị chi phí',BANK_LEDGER:'Thu chi',operation:'Thao tác phê duyệt',CREATE:'Tạo',UPDATE:'Sửa',DELETE:'Xóa',request:'Gửi đề nghị',requestUpdate:'Đề nghị sửa',requestDelete:'Đề nghị xóa',reason:'Lý do đề nghị',approve:'Duyệt',reject:'Từ chối',rejectReason:'Lý do từ chối',cancel:'Hủy',retry:'Thử lại',pending:'Chờ phê duyệt',inbox:'Phê duyệt sửa và xóa',requester:'Người đề nghị',review:'Xem nội dung đề nghị',before:'Nội dung hiện tại',after:'Thay đổi đề nghị',stage:'Bước phê duyệt',final:'Duyệt cuối',person:'Người duyệt',submitted:'Đã lưu đề nghị phê duyệt.',error:'Không thể xử lý đề nghị phê duyệt.',changed:'Tài liệu gốc đã thay đổi. Mở lại trước khi đề nghị.',required:'Chọn đủ người phê duyệt.',uncertain:'Chưa xác định kết quả. Thử lại cùng đề nghị.',already:'Đã có đề nghị sửa hoặc xóa đang chờ.',party:'Đối tượng thu chi',PARTNER:'Đối tác',EMPLOYEE:'Nhân viên',ACCOUNT:'Tài khoản công ty',partyRequired:'Chọn đối tượng thu chi.',partyInvalid:'Đối tượng không thuộc phạm vi công ty.',partyMismatch:'Đối tượng không khớp chứng từ liên kết.'},
};
import {paymentAccountError} from '../utils/invoicePaymentAccount.mjs';
export const changeApprovalError=(error,t)=>{
 const language=Object.keys(changeApprovalText).find(key=>changeApprovalText[key]===t)||'en';
 const deletionReason=shippingDeletionReason(error,language);if(deletionReason)return deletionReason;
 const raw=String(error?.message||''),row=/^LEDGER_ROW:(\d+):([A-Z][A-Z0-9_]+)$/.exec(raw),code=row?.[2]||raw;
 const message=paymentAccountError(code,language)||documentNumberError(code,language)||ledgerFlowText[language][code]||({CHANGE_SOURCE_CHANGED:t.changed,CHANGE_ALREADY_PENDING:t.already,EXPENSE_APPROVER_REQUIRED:t.required,SHIPPING_CUSTOMER_MAPPING_REQUIRED:shippingText[language].mapping,LEDGER_COUNTERPARTY_REQUIRED:t.partyRequired,LEDGER_COUNTERPARTY_INVALID:t.partyInvalid,LEDGER_COUNTERPARTY_MISMATCH:t.partyMismatch})[code]||t[code]||bankLedgerMessages[language].errors[code]||t.error;
 const prefix=row?`${({ko:'입출금 입력 행',en:'Transaction input row',vi:'Dòng nhập thu chi'})[language]} ${row[1]}: `:'';
 const issue=error?.details?.ledgerEvidenceIssue;
 if(code==='LEDGER_EXCEEDS_DOCUMENT'&&issue?.version===1){
  const text={ko:{EXPENSE:'비용신청',INVOICE:'청구서',item:'항목',limit:'문서 금액',used:'이미 연결된 금액',opening:'이월 연결액',requested:'이번 요청액',remaining:'연결 가능한 잔액',excess:'초과액',next:'연결 비용신청과 기존 지급 내역을 확인하고 기안자에게 이번 요청액의 수정을 요청해 주세요.'},en:{EXPENSE:'Expense request',INVOICE:'Invoice',item:'Item',limit:'Document amount',used:'Already allocated',opening:'Opening allocation',requested:'This request',remaining:'Available to allocate',excess:'Excess',next:'Review the linked document and existing payments, then ask the requester to correct this request.'},vi:{EXPENSE:'Đề nghị chi phí',INVOICE:'Hóa đơn',item:'Khoản',limit:'Giá trị chứng từ',used:'Đã liên kết',opening:'Phân bổ đầu kỳ',requested:'Đề nghị này',remaining:'Còn có thể liên kết',excess:'Vượt quá',next:'Kiểm tra chứng từ liên kết và các khoản đã thanh toán, rồi yêu cầu người lập sửa số tiền đề nghị.'}}[language];
  const money=value=>formatLedgerMoney(value,issue.currencyCode);
  if(issue.documentType==='EXPENSE')text.limit=issue.paymentScheduleId?({ko:'선택한 지급 일정 금액',en:'Selected payment schedule amount',vi:'Số tiền lịch thanh toán đã chọn'})[language]:({ko:'비용 항목 금액 (VAT 포함)',en:'Expense item amount (including VAT)',vi:'Số tiền khoản chi (gồm VAT)'})[language];
  return [prefix+[text[issue.documentType]||'',issue.documentNumber,issue.itemLine?text.item+' #'+issue.itemLine:null,issue.description].filter(Boolean).join(' · '),message,
   [text.limit+': '+money(issue.documentAmount),text.used+': '+money(issue.allocatedAmount),...(Number(issue.openingAmount)?[text.opening+': '+money(issue.openingAmount)]:[]),text.remaining+': '+money(issue.remainingAmount),text.requested+': '+money(issue.requestedAmount),text.excess+': '+money(issue.excessAmount)].join('\n'),text.next].join('\n');
 }
 return explainNotice(error,row?`${({ko:'행',en:'Row',vi:'Dòng'})[language]} ${row[1]}: ${message}`:message,language);
};

Object.assign(changeApprovalText.ko,{CHANGE_PAYMENT_REPLACED:'연결된 지급 기록이 취소되거나 다른 수정 승인으로 대체되었습니다. 이 신청을 반려한 뒤 현재 입출금 기록에서 코드 정정을 다시 신청해 주세요.'});
Object.assign(changeApprovalText.en,{CHANGE_PAYMENT_REPLACED:'The linked payment was voided or replaced by another approved edit. Reject this request, then request the code correction from the current bank transaction.'});
Object.assign(changeApprovalText.vi,{CHANGE_PAYMENT_REPLACED:'Khoản thanh toán liên kết đã bị hủy hoặc thay thế bởi chỉnh sửa được duyệt khác. Từ chối đề nghị này, rồi đề nghị sửa mã từ giao dịch thu chi hiện tại.'});

Object.assign(changeApprovalText.ko,{PAID_EXPENSE_CORRECTION_ONLY:'입출금이 연결된 비용은 코드·품목·수량·단가·VAT를 정정할 수 있습니다. 통화별 최종 금액과 기존 지급 배분·거래처·일자는 유지해 주세요.',PAID_EXPENSE_CORRECTION_COMPLEX:'수수료·정산 또는 생산 연결이 있는 지급은 이 정정 기능으로 처리할 수 없습니다. 연결 내역을 확인해 주세요.',PAID_EXPENSE_CORRECTION_MISMATCH:'연결 지급의 금액이나 배분이 달라 전체 정정을 취소했습니다. 최신 원본을 다시 확인해 주세요.',PAID_EXPENSE_EVIDENCE_LOCKED:'입출금에 이미 연결된 비용신청은 지급 근거 보존을 위해 증빙을 교체할 수 없습니다.',EXPENSE_ALREADY_RECONCILED:'입출금이 연결된 비용입니다. 정정 가능한 항목을 확인해 주세요.'});
Object.assign(changeApprovalText.en,{PAID_EXPENSE_CORRECTION_ONLY:'Paid expenses allow code, material, quantity, price and VAT corrections. Preserve final totals by currency, existing payment allocations, parties and dates.',PAID_EXPENSE_CORRECTION_COMPLEX:'Payments with fees, settlements or production links require separate review. Check the linked records.',PAID_EXPENSE_CORRECTION_MISMATCH:'The linked payment amount or allocation changed. The entire correction was rolled back. Review the latest source.',PAID_EXPENSE_EVIDENCE_LOCKED:'Evidence for an expense linked to a ledger entry cannot be replaced because it documents the payment.',EXPENSE_ALREADY_RECONCILED:'This expense is linked to a payment. Check which fields can be corrected.'});
Object.assign(changeApprovalText.vi,{PAID_EXPENSE_CORRECTION_ONLY:'Chi phí đã thanh toán cho phép sửa mã, vật tư, số lượng, đơn giá và VAT. Giữ nguyên tổng theo tiền tệ, phân bổ thanh toán, đối tác và ngày.',PAID_EXPENSE_CORRECTION_COMPLEX:'Khoản thanh toán có phí, quyết toán hoặc liên kết sản xuất cần kiểm tra riêng. Vui lòng xem các bản ghi liên kết.',PAID_EXPENSE_CORRECTION_MISMATCH:'Số tiền hoặc phân bổ đã thay đổi. Toàn bộ chỉnh sửa đã được hoàn tác. Kiểm tra bản gốc mới nhất.',PAID_EXPENSE_EVIDENCE_LOCKED:'Không thể thay chứng từ của đề nghị chi đã liên kết với giao dịch thu chi vì cần lưu giữ căn cứ thanh toán.',EXPENSE_ALREADY_RECONCILED:'Chi phí này đã liên kết với khoản thanh toán. Hãy kiểm tra các mục có thể điều chỉnh.'});

Object.assign(changeApprovalText.ko,{CHANGE_UPDATE_PENDING:'수정 결재가 진행 중인 항목입니다. 결재가 끝난 후 삭제를 신청해 주세요.',pendingDeletionBlocked:'수정·삭제 결재 진행 중에는 삭제를 신청할 수 없습니다.'});
Object.assign(changeApprovalText.en,{CHANGE_UPDATE_PENDING:'An edit approval is pending. Request deletion after the approval process finishes.',pendingDeletionBlocked:'Deletion is unavailable while an edit or deletion approval is pending.'});
Object.assign(changeApprovalText.vi,{CHANGE_UPDATE_PENDING:'Đang chờ phê duyệt sửa đổi. Chỉ đề nghị xóa sau khi quy trình phê duyệt kết thúc.',pendingDeletionBlocked:'Không thể đề nghị xóa khi đang chờ phê duyệt sửa đổi hoặc xóa.'});

Object.assign(changeApprovalText.ko,{lineFailed:'결재선을 불러오지 못했습니다. 결재선 다시 불러오기를 눌러 주세요.',reloadLine:'결재선 다시 불러오기'});
Object.assign(changeApprovalText.en,{lineFailed:'Unable to load the approval line. Select Reload approval line to try again.',reloadLine:'Reload approval line'});
Object.assign(changeApprovalText.vi,{lineFailed:'Không tải được luồng phê duyệt. Chọn Tải lại luồng phê duyệt để thử lại.',reloadLine:'Tải lại luồng phê duyệt'});
Object.assign(changeApprovalText.ko,{CHANGE_REASON_REQUIRED:'신청 사유를 입력해 주세요.'});
Object.assign(changeApprovalText.en,{CHANGE_REASON_REQUIRED:'Enter a reason for the request.'});
Object.assign(changeApprovalText.vi,{CHANGE_REASON_REQUIRED:'Vui lòng nhập lý do đề nghị.'});
Object.assign(changeApprovalText.ko,{LEDGER_INVALID_VAT:'공급가액·VAT 세율·세액과 실제 입출금액 합계를 확인해 주세요. E·Z 코드는 0%만 사용할 수 있습니다.'});
Object.assign(changeApprovalText.en,{LEDGER_INVALID_VAT:'Check the subtotal, VAT rate, VAT amount and cash total. E and Z codes must use 0%.'});
Object.assign(changeApprovalText.vi,{LEDGER_INVALID_VAT:'Kiểm tra tiền trước VAT, thuế suất, tiền VAT và tổng thu chi. Mã E và Z chỉ dùng 0%.'});

Object.assign(changeApprovalText.ko,{INVOICE:'청구서',requestCancel:'청구서 삭제 신청',INVOICE_ACTIVE_PAYMENT:'유효한 입금이 연결되어 있습니다. 입금 취소 후 다시 신청해 주세요.',INVOICE_FINAL_LOCK_UNLOCK_REQUIRED:'최종 마감을 해제한 후 신청해 주세요.',INVOICE_CANCEL_REVERSE_ORDER_REQUIRED:'이후 청구서를 먼저 삭제해 주세요.'});
Object.assign(changeApprovalText.en,{INVOICE:'Invoices',requestCancel:'Request invoice deletion',INVOICE_ACTIVE_PAYMENT:'Active payments are linked. Void them before requesting deletion.',INVOICE_FINAL_LOCK_UNLOCK_REQUIRED:'Unlock final billing before requesting deletion.',INVOICE_CANCEL_REVERSE_ORDER_REQUIRED:'Delete later invoices first.'});
Object.assign(changeApprovalText.vi,{INVOICE:'Hóa đơn',requestCancel:'Đề nghị xóa hóa đơn',INVOICE_ACTIVE_PAYMENT:'Có khoản thu còn hiệu lực. Hủy khoản thu trước khi đề nghị.',INVOICE_FINAL_LOCK_UNLOCK_REQUIRED:'Mở khóa chốt hóa đơn trước khi đề nghị.',INVOICE_CANCEL_REVERSE_ORDER_REQUIRED:'Xóa hóa đơn sau trước.'});

Object.assign(changeApprovalText.ko,{LEDGER_BANK_FEE_CODE_UNAVAILABLE:"은행 수수료 면세 코드(BNFE)를 사용할 수 없습니다. 회계 코드 설정을 확인해 주세요."});
Object.assign(changeApprovalText.en,{LEDGER_BANK_FEE_CODE_UNAVAILABLE:"Bank fee exempt code BNFE is unavailable. Check accounting code settings."});
Object.assign(changeApprovalText.vi,{LEDGER_BANK_FEE_CODE_UNAVAILABLE:"Không thể dùng mã phí ngân hàng miễn thuế BNFE. Kiểm tra thiết lập mã kế toán."});

for (const language of ['ko','en','vi']) Object.assign(changeApprovalText[language], Object.fromEntries(Object.entries(payrollManagementText[language]).filter(([key]) => key.startsWith('PAYROLL_'))));

Object.assign(changeApprovalText.ko,{INVOICE_DELETE_LINKED_DATA:'입금·원장 증빙·감액·유효 기초잔액·개정·마감 또는 다른 자료 연결이 있어 청구서를 삭제할 수 없습니다. 삭제된 AR 정리 이력만 있고 입출금 배분·교체 연결이 없는 경우에는 삭제 결재 승인 시 함께 완전 삭제합니다.',INVOICE_CMT_CODE_UNAVAILABLE:'회사 회계 코드에 활성 봉제 공임(CMT) 코드를 설정해 주세요.'});
Object.assign(changeApprovalText.en,{INVOICE_DELETE_LINKED_DATA:'Payments, ledger evidence, credits, active opening balances, revisions, final billing or other linked records prevent invoice deletion. Reversed AR balancing records without payment allocations or replacement links are permanently removed with the invoice after deletion approval.'});
Object.assign(changeApprovalText.vi,{INVOICE_DELETE_LINKED_DATA:'Không thể xóa hóa đơn do có khoản thu, chứng từ sổ, giảm trừ, số dư đầu kỳ còn hiệu lực, bản sửa đổi, chốt hoặc dữ liệu liên kết khác. Lịch sử cân đối AR đã hủy, không có phân bổ thu chi hoặc liên kết thay thế, sẽ bị xóa vĩnh viễn cùng hóa đơn sau khi duyệt xóa.'});
Object.assign(changeApprovalText.ko,{PAID_EXPENSE_CORRECTION_ONLY:'입출금이 연결된 비용은 코드·품목·수량·단가·VAT를 정정할 수 있습니다. 통화별 최종 금액과 기존 지급 배분·거래처·일자는 유지해 주세요.',PAID_MATERIAL_UNIT_MISMATCH:'선택한 자재 품목의 단위가 기존 비용과 다릅니다. 같은 단위의 품목을 선택해 주세요.',MATERIAL_ITEM_REQUIRED:'등록된 자재 품목을 선택해 주세요.',VARIANT_IN_USE:'입출고와 연결된 자재 품목은 다른 품목으로 바꿀 수 없습니다.'});
Object.assign(changeApprovalText.en,{PAID_EXPENSE_CORRECTION_ONLY:'Paid expenses allow code, material, quantity, price and VAT corrections. Preserve final totals by currency, existing payment allocations, parties and dates.',PAID_MATERIAL_UNIT_MISMATCH:'The material item unit differs from the original expense. Select an item with the same unit.',MATERIAL_ITEM_REQUIRED:'Select a registered material item.',VARIANT_IN_USE:'A material item linked to stock movements cannot be replaced.'});
Object.assign(changeApprovalText.vi,{PAID_EXPENSE_CORRECTION_ONLY:'Chi phí đã thanh toán cho phép sửa mã, vật tư, số lượng, đơn giá và VAT. Giữ nguyên tổng theo tiền tệ, phân bổ thanh toán, đối tác và ngày.',PAID_MATERIAL_UNIT_MISMATCH:'Đơn vị mặt hàng vật tư khác chi phí gốc. Chọn mặt hàng có cùng đơn vị.',MATERIAL_ITEM_REQUIRED:'Chọn mặt hàng vật tư đã đăng ký.',VARIANT_IN_USE:'Không thể thay mặt hàng vật tư đã liên kết nhập xuất kho.'});
Object.assign(changeApprovalText.ko,{ACCOUNTING_INDUSTRY_CHANGED:'자재 설정 또는 품목이 변경되었습니다. 창을 닫고 자재 품목을 다시 선택해 주세요.',INVALID_MATERIAL_ITEM:'선택한 코드와 같은 회사의 등록된 자재 품목을 선택해 주세요.'});
Object.assign(changeApprovalText.en,{ACCOUNTING_INDUSTRY_CHANGED:'Material settings or the item changed. Close this dialog and select the material item again.',INVALID_MATERIAL_ITEM:'Select a registered material item for this company and code.'});
Object.assign(changeApprovalText.vi,{ACCOUNTING_INDUSTRY_CHANGED:'Thiết lập hoặc mặt hàng vật tư đã thay đổi. Đóng cửa sổ và chọn lại mặt hàng.',INVALID_MATERIAL_ITEM:'Chọn mặt hàng vật tư đã đăng ký cho công ty và mã này.'});

Object.assign(changeApprovalText.ko,{INVOICE_DELETE_PAYMENT_LINKED:'입출금 증빙으로 사용된 청구서는 삭제할 수 없습니다. 연결된 입출금과 함께 처리가 필요하므로 관리자에게 문의하세요.'});
Object.assign(changeApprovalText.en,{INVOICE_DELETE_PAYMENT_LINKED:'This invoice is used as receipt/payment evidence and cannot be deleted. Contact an administrator to handle the linked receipts/payments together.'});
Object.assign(changeApprovalText.vi,{INVOICE_DELETE_PAYMENT_LINKED:'Kh\u00f4ng th\u1ec3 x\u00f3a h\u00f3a \u0111\u01a1n \u0111\u00e3 d\u00f9ng l\u00e0m ch\u1ee9ng t\u1eeb thu chi. Vui l\u00f2ng li\u00ean h\u1ec7 qu\u1ea3n tr\u1ecb vi\u00ean \u0111\u1ec3 x\u1eed l\u00fd c\u00f9ng c\u00e1c kho\u1ea3n thu chi li\u00ean k\u1ebft.'});

Object.assign(changeApprovalText.ko,{SHIPPING:'\uc6b4\uc1a1',SHIPPING_APPROVAL_REQUIRED:"운송의 등록·수정·삭제에는 해당 작업의 결재 설정과 승인된 신청이 필요합니다. 관리자에게 해당 결재 설정을 확인해 주세요.",SHIPPING_DELETE_BLOCKED:"저장된 매출 DN·매입 CN 또는 금융 문서 연결이 있어 운송을 삭제할 수 없습니다. 운송 정산의 DN·CN과 연결 문서를 확인해 주세요. 관리자 승인으로 이 제한을 해제할 수 없습니다."});
Object.assign(changeApprovalText.en,{SHIPPING:'Transport',SHIPPING_APPROVAL_REQUIRED:"Transport creation, editing and deletion require approval settings for the action and an approved request. Ask an administrator to review the relevant approval settings.",SHIPPING_DELETE_BLOCKED:"Saved sales DN, purchase CN or financial document links prevent transport deletion. Review DN/CN and linked documents in transport settlement. Administrator approval cannot override this restriction."});
Object.assign(changeApprovalText.vi,{SHIPPING:'V\u1eadn chuy\u1ec3n',SHIPPING_APPROVAL_REQUIRED:"Tạo, sửa và xóa vận chuyển cần thiết lập phê duyệt cho thao tác và đề nghị đã được duyệt. Yêu cầu quản trị viên kiểm tra thiết lập tương ứng.",SHIPPING_DELETE_BLOCKED:"Không thể xóa vận chuyển vì đã lưu DN bán hàng, CN mua hàng hoặc liên kết chứng từ tài chính. Kiểm tra DN/CN và chứng từ liên kết trong quyết toán. Phê duyệt của quản trị viên không bỏ qua hạn chế này."});

changeApprovalText.ko.SHIPPING_ADMIN_APPROVAL_REQUIRED="운송 삭제는 신청자와 다른 현재 회사의 활성 관리자가 최종 승인해야 합니다. 해당 관리자가 없으면 관리자 배정을 요청해 주세요. 이전 결재 기준으로 신청한 건은 반려 후 다시 신청해야 합니다.";

changeApprovalText.ko.SHIPPING_DELETED="이미 삭제 승인된 운송입니다. 목록을 새로 조회해 주세요. 기존 BL·서류·변경 이력은 보존되며 수정할 수 없습니다.";

changeApprovalText.ko.shippingDeletionPolicy="DN·CN이나 금융 연결이 없는 운송만 설정된 공통 결재 조건에 따라 삭제됩니다. BL·서류·변경 이력은 보존됩니다.";

changeApprovalText.ko.shippingAdminRequired="설정된 결재선을 적용합니다. 기안자가 최종 결재 조건을 충족하면 신청과 함께 승인되며, 결재선이 비어 있으면 결재 없이 처리됩니다.";

changeApprovalText.en.SHIPPING_ADMIN_APPROVAL_REQUIRED="Transport deletion needs final approval by a different active administrator in the current company. Ask for an administrator assignment if none is eligible. Requests using the previous policy must be rejected and submitted again.";

changeApprovalText.en.SHIPPING_DELETED="This transport was already approved for deletion. Reload the list. Existing BLs, documents and change history are retained and cannot be edited.";

changeApprovalText.en.shippingDeletionPolicy="A transport without DN/CN or financial links can be deleted under the configured shared approval conditions. BLs, documents and change history are retained.";

changeApprovalText.en.shippingAdminRequired="The configured approval line applies. A drafter meeting the final approval conditions is approved on submission. An empty line is processed without approval.";

changeApprovalText.vi.SHIPPING_ADMIN_APPROVAL_REQUIRED="Xóa vận chuyển cần quản trị viên đang hoạt động khác người đề nghị trong công ty hiện tại duyệt cuối. Nếu không có người đủ điều kiện, yêu cầu bố trí quản trị viên. Đề nghị theo chính sách cũ phải được từ chối rồi gửi lại.";

changeApprovalText.vi.SHIPPING_DELETED="Vận chuyển này đã được duyệt xóa. Tải lại danh sách. BL, chứng từ và lịch sử thay đổi được giữ nguyên và không thể sửa.";

changeApprovalText.vi.shippingDeletionPolicy="Vận chuyển chưa có DN/CN hoặc liên kết tài chính được xóa theo điều kiện phê duyệt chung đã thiết lập. BL, chứng từ và lịch sử thay đổi được giữ nguyên.";

changeApprovalText.vi.shippingAdminRequired="Áp dụng tuyến phê duyệt đã thiết lập. Người đề nghị đủ điều kiện duyệt cuối được duyệt khi gửi. Tuyến trống được xử lý không cần phê duyệt.";
