export const expensePaymentText={
 ko:{toggle:'분납',cancel:'분납 취소',discard:'분납을 취소하고 입력한 지급 일정을 삭제할까요?',times:n=>n+'회 분납',mode:'지급 방식',single:'일시 지급',split:'분할 지급',title:'지급 일정',label:'구분',date:'지급 예정일',currency:'통화',amount:'예정 금액',paid:'지급액',remaining:'남은 금액',add:'회차 추가',remove:'회차 삭제',advance:'선급금',balance:'잔금',installment:'중도금',select:'지급 회차',choose:'회차를 선택하세요',invalid:'각 회차의 구분·예정일·통화·금액을 입력해 주세요. 분할 지급은 2회 이상이어야 합니다.',mismatch:'회차별 금액 합계가 통화별 비용 신청 총액과 같아야 합니다.',referenced:'지급 이력이 있는 회차는 보존해야 합니다. 새 회차로 등록해 주세요.',planned:'지급 계획이며 실제 지급 완료는 확정된 입출금 기준으로 표시됩니다.'},
 en:{toggle:'Pay in installments',cancel:'Cancel installments',discard:'Cancel installments and remove the payment schedule?',times:n=>n+' installments',mode:'Payment method',single:'Single payment',split:'Installments',title:'Payment schedule',label:'Type',date:'Scheduled date',currency:'Currency',amount:'Planned amount',paid:'Paid',remaining:'Remaining',add:'Add installment',remove:'Remove installment',advance:'Advance',balance:'Balance',installment:'Interim',select:'Payment installment',choose:'Select an installment',invalid:'Enter a description, date, currency and amount for each installment. At least two installments are required.',mismatch:'Installments must equal the request total in each currency.',referenced:'Preserve installments with payment history. Create a new installment instead.',planned:'This is a plan. Payment completion uses posted bank transactions.'},
 vi:{toggle:'Thanh toán nhiều đợt',cancel:'Hủy thanh toán nhiều đợt',discard:'Hủy thanh toán nhiều đợt và xóa lịch thanh toán?',times:n=>n+' đợt',mode:'Phương thức thanh toán',single:'Thanh toán một lần',split:'Thanh toán nhiều đợt',title:'Lịch thanh toán',label:'Loại',date:'Ngày dự kiến',currency:'Tiền tệ',amount:'Số tiền dự kiến',paid:'Đã thanh toán',remaining:'Còn lại',add:'Thêm đợt',remove:'Xóa đợt',advance:'Tạm ứng',balance:'Còn lại',installment:'Đợt giữa',select:'Đợt thanh toán',choose:'Chọn đợt thanh toán',invalid:'Nhập nội dung, ngày, tiền tệ và số tiền cho từng đợt. Cần ít nhất hai đợt.',mismatch:'Tổng các đợt phải bằng tổng đề nghị theo từng loại tiền.',referenced:'Giữ lại đợt có lịch sử thanh toán. Vui lòng tạo đợt mới.',planned:'Đây là kế hoạch. Trạng thái đã thanh toán dựa trên giao dịch đã ghi sổ.'}
};

// Only reserved values are translated. Historical free text stays verbatim.
export const paymentStages = new Map([
 ['PAYMENT:ADVANCE','advance'],
 ['PAYMENT:INTERIM','installment'],
 ['PAYMENT:BALANCE','balance'],
]);
export const paymentStageLabel = (value,text) => text[paymentStages.get(value)] ?? value;
