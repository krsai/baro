export const orderWorkflowInformation = {
  ko: {
    title: '상태',
    paragraphs: [
      '접수: 주문이 등록되었으며 아직 생산 이력이 없는 상태입니다. 배정만 등록한 경우도 포함합니다.',
      '생산: 직원 작업·외주 작업 또는 과거 생산 완료 이력이 있으며, 전체 생산 완료 조건은 아직 충족하지 않은 상태입니다.',
      '수금: 생산이 완료됐고 청구할 금액이나 정산할 잔액이 남아 있습니다.',
      '마감: 생산 완료 후 최종 청구 또는 전량 청구를 확인하고, 각 청구서의 잔액을 입금이나 대손으로 모두 정산했습니다. 입금 취소나 환불로 잔액이 생기면 다시 수금으로 표시합니다.',
      '판매 회사가 청구 대상에서 제외한 주문은 생산 완료 시 마감합니다.',
      '선수금이나 중도금을 받아도 생산 완료 전에는 접수 또는 생산 상태를 유지합니다. 진행률 100%만으로 생산 완료를 판정하지 않습니다.',
    ],
  },
  en: {
    title: 'Status',
    paragraphs: [
      'Received: The order is registered with no production history yet. Assignments alone also remain in this state.',
      'Production: Employee work, outsourced work or prior production completion exists, but the conditions for full production completion are not yet met.',
      'Collection: Production is complete and billing or settlement is still pending.',
      'Closed: Production is complete and all balances on final or full invoices have been settled by receipts or write-offs. A reversal or refund that leaves a balance returns the order to collection.',
      'Orders excluded from billing by the seller close when production finishes.',
      'Advance payments do not change the stage before production finishes. A progress display of 100% alone does not confirm completion.',
    ],
  },
  vi: {
    title: 'Trạng Thái',
    paragraphs: [
      'Tiếp nhận: Đơn hàng đã được đăng ký nhưng chưa có lịch sử sản xuất. Chỉ có phân công cũng thuộc trạng thái này.',
      'Sản xuất: Đã có công việc của nhân viên, công việc gia công hoặc lịch sử hoàn thành sản xuất, nhưng chưa đáp ứng đầy đủ điều kiện hoàn thành sản xuất.',
      'Thu tiền: Đã hoàn thành sản xuất nhưng còn cần lập hóa đơn hoặc tất toán công nợ.',
      'Đã chốt: Đã hoàn thành sản xuất, đã lập hóa đơn cuối cùng hoặc đủ số lượng và đã tất toán từng hóa đơn bằng tiền thu hoặc xóa nợ. Nếu hủy thu hoặc hoàn tiền làm phát sinh dư nợ, đơn hàng quay lại bước thu tiền.',
      'Đơn hàng được bên bán loại khỏi diện lập hóa đơn sẽ được chốt khi hoàn thành sản xuất.',
      'Tiền ứng trước không làm thay đổi trạng thái khi sản xuất chưa hoàn thành. Tiến độ 100% chưa đủ để xác nhận hoàn thành.',
    ],
  },
};
