export const approvalSettingsText={
 ko:{
  title:'결재선 설정',drafter:'기안자',approver:'승인자',none:'추가 승인 불필요',
  hint:'설정한 금액 조건과 결재 순서를 따릅니다. 회계 담당자는 필수가 아니며 관리자만 지정할 수 있습니다.',
  save:'저장',saved:'결재선을 저장했습니다.',error:'결재 설정을 확인해 주세요.',missing:"필수 결재 단계에 실제 결재자가 지정되지 않았습니다. 각 단계에서 자격을 충족하는 결재자를 선택해 주세요.",
  senior:'선임 회계사',lead:'책임 회계사',admin:'관리자',limit:'승인 한도 (이하)',grade:'직급',vacant:'담당자 없음 · 상위 승인으로 우회',
  amountHint:'VAT 포함 통화별 합계를 각 한도와 비교합니다. 혼합 통화는 가장 높은 승인 단계를 적용합니다. USD·KRW 한도는 사용 전에 설정하세요.',
  rules:'통화별 승인 한도',self:'기안자는 접속자 본인으로 고정됩니다. 회계사는 본인 직급까지의 단계를 생략하고 필요한 상위 승인을 받습니다.',
  preview:'저장 시 적용될 결재선',total:'신청 금액',over:'책임 한도 초과 시 관리자 승인 필수',limitMissing:'신청 통화의 승인 한도를 설정해 주세요.',
  selfError:'기안자와 관리자 승인자가 같습니다. 다른 관리자 승인자를 지정해 주세요.',notReady:'신청 금액을 입력하면 결재선을 표시합니다.',readonly:'회사 결재 규칙은 관리자만 변경할 수 있습니다.'
 },
 en:{
  title:'Approval settings',drafter:'Drafter',approver:'Approver',none:'No further approval',
  hint:'Approvals follow the configured amount conditions and stages. An accountant is optional; administrator-only approval is allowed.',
  save:'Save',saved:'Approval settings saved.',error:'Check the approval settings.',missing:"An actual approver has not been selected for a required stage. Select an eligible approver for every required stage.",
  senior:'Senior accountant',lead:'Lead accountant',admin:'Administrator',limit:'Approval limit (inclusive)',grade:'Grade',vacant:'Vacant · escalate',
  amountHint:'Compare tax-inclusive totals separately by currency. Mixed currencies use the highest required approval level. Configure USD and KRW limits before use.',
  rules:'Approval limits by currency',self:'The signed-in user is the fixed drafter. Accountants skip stages up to their own grade and obtain required higher approvals.',
  preview:'Approval line on save',total:'Request amount',over:'Administrator approval is mandatory above the lead limit',limitMissing:'Configure approval limits for this currency.',
  selfError:'The drafter is also the designated administrator. Select another administrator.',notReady:'Enter request amounts to preview the approval line.',readonly:'Only administrators may change company approval rules.'
 },
 vi:{
  title:'Cài đặt phê duyệt',drafter:'Người lập',approver:'Người duyệt',none:'Không cần duyệt thêm',
  hint:'Phê duyệt theo điều kiện số tiền và các bước đã thiết lập. Kế toán không bắt buộc; có thể chỉ chọn quản trị viên.',
  save:'Lưu',saved:'Đã lưu thiết lập phê duyệt.',error:'Kiểm tra thiết lập phê duyệt.',missing:"Chưa chọn người duyệt thực tế cho một bước bắt buộc. Chọn người đủ điều kiện cho từng bước bắt buộc.",
  senior:'Kế toán cấp cao',lead:'Kế toán phụ trách',admin:'Quản trị viên',limit:'Hạn mức duyệt (trở xuống)',grade:'Chức danh',vacant:'Chưa có · chuyển cấp trên',
  amountHint:'So sánh tổng gồm VAT theo từng loại tiền. Đề nghị nhiều loại tiền dùng cấp duyệt cao nhất. Thiết lập hạn mức USD và KRW trước khi sử dụng.',
  rules:'Hạn mức duyệt theo loại tiền',self:'Người đăng nhập là người lập cố định. Kế toán bỏ qua các bước đến cấp của mình và xin duyệt cấp cao hơn khi cần.',
  preview:'Luồng phê duyệt khi lưu',total:'Số tiền đề nghị',over:'Vượt hạn mức phụ trách phải được quản trị viên duyệt',limitMissing:'Thiết lập hạn mức duyệt cho loại tiền của đề nghị.',
  selfError:'Người lập cũng là quản trị viên phê duyệt. Chọn quản trị viên khác.',notReady:'Nhập số tiền để xem luồng phê duyệt.',readonly:'Chỉ quản trị viên được thay đổi quy tắc của công ty.'
 }
};
Object.assign(approvalSettingsText.ko,{loading:'설정을 불러오는 중입니다.',noChanges:'저장할 변경 사항이 없습니다.',invalidChanges:'변경한 결재선의 입력값·편집 권한·조회 오류를 확인해 주세요.'});
Object.assign(approvalSettingsText.en,{loading:'Loading settings.',noChanges:'No changes to save.',invalidChanges:'Check the edited approval lines, edit permissions and loading errors.'});
Object.assign(approvalSettingsText.vi,{loading:'Đang tải thiết lập.',noChanges:'Không có thay đổi để lưu.',invalidChanges:'Kiểm tra dữ liệu luồng duyệt đã sửa, quyền chỉnh sửa và lỗi tải.'});
approvalSettingsText.ko.accountantRequired='설정한 결재 단계의 담당자를 확인해 주세요.';
approvalSettingsText.en.accountantRequired='Check the approvers for the configured stages.';
approvalSettingsText.vi.accountantRequired='Kiểm tra người duyệt cho các bước đã thiết lập.';
