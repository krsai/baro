export const financialDocumentStatusInformation={
 ko:{title:'문서 상태 안내',paragraphs:[
  '미승인 → 승인 → 완료 순서로 진행됩니다.',
  '미승인: 아직 승인되지 않은 문서입니다.',
  '승인: 승인되었으며 아직 입출금에 연결되지 않은 문서입니다.',
  '완료: 승인 후 입출금까지 연결된 문서입니다. 지급·회수 금액 전액의 정산 완료를 뜻하지는 않습니다.',
  '반려·취소 상태는 별도로 표시합니다.',
 ]},
 en:{title:'Document status guide',paragraphs:[
  'Documents progress from Unapproved to Approved to Completed.',
  'Unapproved: The document has not yet been approved.',
  'Approved: The document is approved and has not yet been linked to the bank ledger.',
  'Completed: The approved document is linked to the bank ledger. This does not necessarily mean the full amount has been paid or collected.',
  'Rejected and cancelled statuses are shown separately.',
 ]},
 vi:{title:'Hướng dẫn trạng thái chứng từ',paragraphs:[
  'Chứng từ tiến từ Chưa duyệt đến Đã duyệt rồi Hoàn tất.',
  'Chưa duyệt: Chứng từ chưa được phê duyệt.',
  'Đã duyệt: Chứng từ đã được phê duyệt và chưa liên kết thu chi.',
  'Hoàn tất: Chứng từ đã duyệt được liên kết thu chi. Điều này không nhất thiết có nghĩa là đã thanh toán hoặc thu đủ toàn bộ số tiền.',
  'Trạng thái bị từ chối và đã hủy được hiển thị riêng.',
 ]},
};

export const invoiceDocumentStatusInformation={
 ko:{title:'청구서 상태 안내',paragraphs:[
  '청구서는 미발행 → 발행 → 완료 순서로 진행됩니다.',
  '미발행: 아직 발행하지 않은 청구서입니다. 결재가 필요한 경우 최종 승인 후 발행합니다.',
  '발행: 발행되었으며 아직 입출금에 연결하지 않은 청구서입니다.',
  '완료: 발행한 청구서를 입출금에 연결한 상태입니다. 청구 금액 전액을 회수했다는 뜻은 아닙니다.',
  '반려·취소 상태는 별도로 표시합니다.',
 ]},
 en:{title:'Invoice status guide',paragraphs:[
  'Invoices progress from Unissued to Issued to Completed.',
  'Unissued: The invoice has not been issued. If approval is required, it is issued after final approval.',
  'Issued: The invoice has been issued and is not yet linked to the bank ledger.',
  'Completed: The issued invoice is linked to the bank ledger. This does not necessarily mean the full amount has been collected.',
  'Rejected and cancelled statuses are shown separately.',
 ]},
 vi:{title:'Hướng dẫn trạng thái hóa đơn',paragraphs:[
  'Hóa đơn chuyển từ Chưa phát hành sang Đã phát hành rồi Hoàn tất.',
  'Chưa phát hành: Hóa đơn chưa được phát hành. Nếu cần phê duyệt, hóa đơn được phát hành sau khi duyệt cuối cùng.',
  'Đã phát hành: Hóa đơn đã được phát hành và chưa liên kết thu chi.',
  'Hoàn tất: Hóa đơn đã phát hành được liên kết thu chi. Điều này không nhất thiết có nghĩa là đã thu đủ toàn bộ số tiền.',
  'Trạng thái bị từ chối và đã hủy được hiển thị riêng.',
 ]},
};
