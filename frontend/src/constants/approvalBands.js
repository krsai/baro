import {ORG_ROLE_DEFAULT_LABELS} from './organizationAccess.js';

export const approvalBandText={
 ko:{condition:'조건 (비용)',line:'결재선',role:'역할',grade:'직급',drafter:'기안자',drafterRole:'기안자 구분',allGrades:'전체 직급',middle:'중간 결재',final:'최종 결재',addMiddle:'중간 결재 추가',addCondition:'금액 구간 추가',amount:'금액',under:'이하',over:'초과',from:'부터',unlimited:'금액 제한 없음',selectGrade:'직급 선택',remove:'삭제',left:'앞으로',right:'뒤로',future:'저장 후 생성되는 결재건부터 적용됩니다.',selfPolicy:'본인 직급의 전결 한도와 기본 결재가 적용됩니다. 금액 구간을 추가하면 해당 조건의 결재선을 직접 지정할 수 있습니다.',fallback:'그 밖의 금액은 기본 결재를 적용합니다.',OPERATOR:ORG_ROLE_DEFAULT_LABELS.OPERATOR.ko,ACCOUNTANT:ORG_ROLE_DEFAULT_LABELS.ACCOUNTANT.ko,ADMIN:ORG_ROLE_DEFAULT_LABELS.ADMIN.ko},
 en:{condition:'Condition (cost)',line:'Approval line',role:'Role',grade:'Grade',drafter:'Drafter',drafterRole:'Drafter role',allGrades:'All grades',middle:'Intermediate',final:'Final approver',addMiddle:'Add intermediate',addCondition:'Add amount band',amount:'Amount',under:'or less',over:'over',from:'from',unlimited:'Any amount',selectGrade:'Select grade',remove:'Remove',left:'Earlier',right:'Later',future:'Applies to requests created after saving.',selfPolicy:'Own-grade authority and default approvals apply. Add an amount band to specify approvers for that condition.',fallback:'Other amounts use default approvals.',OPERATOR:ORG_ROLE_DEFAULT_LABELS.OPERATOR.en,ACCOUNTANT:ORG_ROLE_DEFAULT_LABELS.ACCOUNTANT.en,ADMIN:ORG_ROLE_DEFAULT_LABELS.ADMIN.en},
 vi:{condition:'Điều kiện (chi phí)',line:'Luồng phê duyệt',role:'Vai trò',grade:'Chức danh',drafter:'Người lập',drafterRole:'Vai trò người lập',allGrades:'Tất cả chức danh',middle:'Duyệt trung gian',final:'Người duyệt cuối',addMiddle:'Thêm bước trung gian',addCondition:'Thêm khoảng tiền',amount:'Số tiền',under:'trở xuống',over:'trên',from:'từ',unlimited:'Không giới hạn tiền',selectGrade:'Chọn chức danh',remove:'Xóa',left:'Trước',right:'Sau',future:'Áp dụng cho đề nghị được tạo sau khi lưu.',selfPolicy:'Áp dụng quyền tự quyết theo chức danh và phê duyệt mặc định. Thêm khoảng tiền để chọn luồng cho điều kiện đó.',fallback:'Các khoản khác dùng phê duyệt mặc định.',OPERATOR:ORG_ROLE_DEFAULT_LABELS.OPERATOR.vi,ACCOUNTANT:ORG_ROLE_DEFAULT_LABELS.ACCOUNTANT.vi,ADMIN:ORG_ROLE_DEFAULT_LABELS.ADMIN.vi},
};
approvalBandText.ko.role='보직';
approvalBandText.ko.gradeAtLeast='{grade} 이상';
approvalBandText.en.gradeAtLeast='{grade} or higher';
approvalBandText.vi.gradeAtLeast='Từ {grade} trở lên';
Object.assign(approvalBandText.ko,{addCondition:'구간 추가',drafterGrade:'기안자 직급',orderError:"같은 통화·기안자 조건의 금액 상한은 위에서 아래로 커져야 하며 중복될 수 없습니다. 금액 제한 없는 구간은 마지막에 두세요.",reorder:'구간 순서 변경'});
Object.assign(approvalBandText.en,{addCondition:'Add band',drafterGrade:'Drafter grade',orderError:"For the same currency and drafter condition, upper limits must increase without duplicates. Put the unlimited band last.",reorder:'Reorder band'});
Object.assign(approvalBandText.vi,{addCondition:'Thêm khoảng',drafterGrade:'Chức danh người lập',orderError:"Với cùng tiền tệ và điều kiện người lập, mức trần phải tăng dần và không trùng. Đặt khoảng không giới hạn ở cuối.",reorder:'Sắp xếp khoảng'});
approvalBandText.ko.reorderStage='결재 순서 변경';
approvalBandText.en.reorderStage='Reorder approval';
approvalBandText.vi.reorderStage='Sắp xếp bước duyệt';

Object.assign(approvalBandText.ko,{condition:'조건',conditionDetails:'조건 상세',noAmountCondition:'금액 조건 없음',apply:'확인',discardConditions:'조건 변경을 적용하지 않고 닫으시겠습니까?'});
Object.assign(approvalBandText.en,{condition:'Conditions',conditionDetails:'Condition details',noAmountCondition:'No amount condition',apply:'Confirm',discardConditions:'Close without applying condition changes?'});
Object.assign(approvalBandText.vi,{condition:'Điều kiện',conditionDetails:'Chi tiết điều kiện',noAmountCondition:'Không có điều kiện số tiền',apply:'Xác nhận',discardConditions:'Đóng mà không áp dụng thay đổi điều kiện?'});

Object.assign(approvalBandText.ko,{ALL:'전체 직종',allRoles:'전체 직종',drafterRole:'기안자 직종'});
Object.assign(approvalBandText.en,{ALL:'All roles',allRoles:'All roles'});
Object.assign(approvalBandText.vi,{ALL:'Tất cả vai trò',allRoles:'Tất cả vai trò'});
approvalBandText.ko.splitAmountHint='상한 금액을 입력하면 이하 구간을 추가하고 초과 구간은 유지합니다. 비워두면 변경하지 않습니다.';
approvalBandText.en.splitAmountHint='Enter an upper limit to add a band and keep the remaining open range. Leave blank to keep it unchanged.';
approvalBandText.vi.splitAmountHint='Nhập hạn mức trên để thêm khoảng tiền và giữ khoảng vượt mức. Để trống nếu không thay đổi.';
