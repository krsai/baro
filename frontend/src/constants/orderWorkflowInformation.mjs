export const orderWorkflowInformation = {
  ko: {
    title: '주문 상태',
    paragraphs: [
      '미배정 수량이 남아 있고 생산 이력이 없습니다.',
      '전체 수량을 배정했고 생산 이력이 없습니다.',
      '일부만 배정해도 첫 작업 기록이나 유효한 생산 완료 이력이 생기면 생산으로 표시합니다. 생산 후 청구나 입금이 남아 있어도 이 상태를 유지합니다.',
      '전체 수량을 배정하고 모든 배정의 생산을 완료한 뒤 전액 청구하고 각 청구서 잔액을 모두 정산했습니다.',
      '생산 미완료는 등록일과 관계없이 생산이 남은 주문을 표시합니다. 기간을 선택하면 생산이 끝난 주문만 마지막 배정의 생산 완료일로 필터링합니다.',
      '청구 제외 주문은 전체 배정과 생산을 마치면 완료됩니다. 청구 제외는 배정과 작업 기록에 영향을 주지 않습니다.',
    ],
  },
  en: {
    title: 'Order status',
    paragraphs: [
      'Some quantity remains unassigned and production has not started.',
      'All quantities are assigned and production has not started.',
      'The first work record or valid production completion starts this stage, even with partial allocation. It includes finished production awaiting billing or payment.',
      'All quantities are assigned, every assignment is finished, billing is complete and each invoice has a zero balance.',
      'Production unfinished shows all orders with production remaining, regardless of registration date. Date ranges apply only to finished orders and use the last assignment completion date.',
      'Orders excluded from billing are complete after full assignment and production. Exclusion does not affect assignment or work logs.',
    ],
  },
  vi: {
    title: 'Trạng thái đơn hàng',
    paragraphs: [
      'Còn số lượng chưa phân công và chưa có lịch sử sản xuất.',
      'Đã phân công đủ số lượng và chưa có lịch sử sản xuất.',
      'Bắt đầu từ nhật ký làm việc hoặc xác nhận hoàn thành sản xuất hợp lệ đầu tiên, kể cả khi mới phân công một phần. Bao gồm đơn đã sản xuất xong nhưng còn chờ lập hóa đơn hoặc thu tiền.',
      'Đã phân công đủ số lượng, hoàn thành mọi phần việc, lập đủ hóa đơn và tất toán từng hóa đơn.',
      'Chưa sản xuất xong hiển thị mọi đơn còn phải sản xuất, bất kể ngày tạo. Khoảng ngày chỉ áp dụng cho đơn đã sản xuất xong, theo ngày hoàn thành phần việc cuối cùng.',
      'Đơn được miễn lập hóa đơn hoàn thành khi đã phân công đủ và sản xuất xong. Việc miễn lập hóa đơn không ảnh hưởng đến phân công hay ghi nhật ký.',
    ],
  },
};
