import {approvalBandOrderErrors,approvalAmountUnits} from './approvalBands.mjs';
import {ORG_ROLE_DEFAULT_LABELS} from '../constants/organizationAccess.js';
import {approvalLineText} from '../constants/approvalLine.js';

const copy={
 ko:{missing:'저장할 수 없습니다. 비어 있는 항목',fill:'해당 항목을 입력하거나 선택해 주세요.',swift:'SWIFT 코드 형식이 올바르지 않습니다. 8자리 또는 11자리 대문자·숫자로 입력하고 앞 6자리는 영문 대문자를 사용해 주세요.',stage:'결재 단계',empty:'이 단계의 조건을 충족하는 결재자 후보가 없습니다. 관리자에게 재직 상태·역할·직급·결재 제외 설정을 확인해 달라고 요청해 주세요.',choose:'결재자가 선택되지 않았습니다. 표시된 후보 중 실제 결재자를 선택해 주세요.',invalid:'선택한 결재자가 현재 이 단계의 승인 자격을 충족하지 못합니다. 현재 후보에서 다시 선택해 주세요.',policy:'필수 결재 단계를 완료하지 못해 신청할 수 없습니다. 관리자에게 결재 조건과 실제 결재자 자격을 확인해 달라고 요청해 주세요.',order:'금액 구간의 순서가 올바르지 않습니다. 같은 통화·기안자 조건의 상한은 중복 없이 증가해야 하며 제한 없는 구간은 마지막이어야 합니다.',amount:'상한 금액의 숫자 형식 또는 통화별 소수 자릿수가 올바르지 않습니다. USD는 소수 둘째 자리까지, VND·KRW는 정수로 입력해 주세요.',min:'상한 금액이 이 구간의 최소 금액보다 작습니다. 최소 금액 이상으로 입력해 주세요.',source:'이 구간의 최소 금액을 해석할 수 없습니다. 조건 창을 닫고 최신 결재 설정을 다시 확인해 주세요.'},
 en:{missing:'Cannot save. Missing fields',fill:'Enter or select these fields.',swift:'The SWIFT code format is invalid. Use 8 or 11 uppercase letters/digits, with uppercase letters in the first 6 positions.',stage:'Approval stage',empty:'No candidate meets this stage’s conditions. Ask an administrator to review active status, role, grade and approval exclusions.',choose:'No approver is selected. Select an actual approver from the displayed candidates.',invalid:'The selected approver no longer meets this stage’s eligibility. Select again from current candidates.',policy:'Required approval stages are incomplete, so submission is blocked. Ask an administrator to review the conditions and actual approver eligibility.',order:'Amount bands are out of order. Upper limits for the same currency and drafter condition must increase without duplicates, with the unlimited band last.',amount:'The upper limit has an invalid number format or currency precision. Use at most 2 decimal places for USD and whole numbers for VND/KRW.',min:'The upper limit is below this band’s minimum. Enter at least the minimum amount.',source:'This band’s minimum amount cannot be read. Close the condition dialog and review the latest approval settings.'},
 vi:{missing:'Không thể lưu. Các trường còn thiếu',fill:'Nhập hoặc chọn các trường này.',swift:'Mã SWIFT sai định dạng. Dùng 8 hoặc 11 chữ hoa/chữ số, trong đó 6 ký tự đầu là chữ cái in hoa.',stage:'Bước phê duyệt',empty:'Không có ứng viên đáp ứng điều kiện bước này. Yêu cầu quản trị viên kiểm tra trạng thái làm việc, vai trò, cấp bậc và thiết lập loại trừ duyệt.',choose:'Chưa chọn người duyệt. Chọn người duyệt thực tế từ danh sách ứng viên đang hiển thị.',invalid:'Người duyệt đã chọn hiện không đủ điều kiện cho bước này. Chọn lại từ danh sách ứng viên hiện tại.',policy:'Các bước duyệt bắt buộc chưa đầy đủ nên chưa thể gửi. Yêu cầu quản trị viên kiểm tra điều kiện và tư cách người duyệt thực tế.',order:'Thứ tự khoảng tiền không đúng. Mức trần cho cùng tiền tệ và điều kiện người lập phải tăng dần, không trùng; khoảng không giới hạn phải ở cuối.',amount:'Mức trần sai định dạng số hoặc số chữ số thập phân. USD tối đa 2 chữ số thập phân; VND/KRW phải là số nguyên.',min:'Mức trần nhỏ hơn mức tối thiểu của khoảng này. Nhập số tiền ít nhất bằng mức tối thiểu.',source:'Không đọc được mức tối thiểu của khoảng này. Đóng cửa sổ điều kiện và kiểm tra thiết lập duyệt mới nhất.'}
};

export function bankAccountWarning(value,{currencyKey='currencyId',labels,accountName,language='en'}){
 const t=copy[language]||copy.en,missing=[];
 if(!value?.[currencyKey])missing.push(labels.currency);
 if(value?.accountKind==='CASH'){if(!value.displayName?.trim())missing.push(accountName);}
 else for(const [key,label] of [['bankName',labels.bank],['accountNumber',labels.number],['accountHolder',labels.holder]])if(!value?.[key]?.trim())missing.push(label);
 const messages=missing.length?[`${t.missing}: ${missing.join(' · ')}. ${t.fill}`]:[];
 if(value?.accountKind!=='CASH'&&value?.swiftCode&&!/^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(value.swiftCode))messages.push(t.swift);
 return messages.join('\n');
}

export function incompleteApprovalWarning(stages=[],language='en'){
 const t=copy[language]||copy.en;
 const messages=stages.flatMap((stage,index)=>{
  if(stage.vacant||stage.employeeId&&!stage.invalid)return [];
  const role=ORG_ROLE_DEFAULT_LABELS[stage.role]?.[language]||'',grade=stage.requiredGrade;
  const gradeName=grade?.[language==='ko'?'nameKo':language==='vi'?'nameVi':'nameEn']||grade?.name||'';
  const line=approvalLineText[language]||approvalLineText.en;
  const unavailable=({ALREADY_SELECTED:line.alreadySelected,DRAFTER_ONLY:line.drafterOnly,GRADE_NOT_CONFIGURED:line.gradeNotConfigured})[stage.unavailableReason];
  const reason=stage.invalid?t.invalid:unavailable||(Array.isArray(stage.candidates)&&stage.candidates.length===0?t.empty:t.choose);
  return [`${t.stage} ${index+1}${role||gradeName?' ('+[role,gradeName].filter(Boolean).join(' · ')+')':''}: ${reason}`];
 });
 return messages.length?messages.join('\n'):t.policy;
}

export function approvalOrderWarning(rules,language='en'){
 const t=copy[language]||copy.en,invalid=approvalBandOrderErrors(rules);
 const currencies=[...new Set(rules.filter(row=>invalid.has(row.id)).map(row=>row.currency))];
 return invalid.size?`${currencies.join(' · ')}: ${t.order}`:'';
}

export function approvalAmountWarning(value,min,currency,language='en'){
 const t=copy[language]||copy.en,amount=approvalAmountUnits(value,currency),minimum=approvalAmountUnits(min,currency);
 return amount===null?`${currency}: ${t.amount}`:minimum===null?`${currency}: ${t.source}`:amount<minimum?`${currency}: ${t.min} (${min})`:'';
}

export function approvalConditionWarning(rules,problems=[],language='en'){
 const limit={ko:'금액 구간은 전체 30개까지 저장할 수 있습니다. 불필요한 구간을 제거해 주세요.',en:'At most 30 amount bands can be saved. Remove unnecessary bands.',vi:'Chỉ lưu tối đa 30 khoảng tiền. Xóa khoảng không cần thiết.'};
 return [...new Set([...problems,approvalOrderWarning(rules,language),rules.length>30?(limit[language]||limit.en):''].filter(Boolean))].join('\n');
}

const local={
 ko:{popup:'브라우저가 인쇄·PDF 창을 열어주지 않았습니다. 이 사이트의 팝업 허용 설정을 확인한 뒤 다시 시도해 주세요.',source:'이 알림에 열 수 있는 원문 연결이 없어 내용을 조회할 수 없습니다. 알림 목록을 새로 조회하고 계속되면 관리자에게 해당 알림을 알려 주세요.',company:'선택한 회사가 현재 계정의 접근 가능한 회사 목록에 없습니다. 다른 회사를 선택하거나 관리자에게 회사 연결·직원 등록·접근 권한을 확인해 달라고 요청해 주세요.',ctMissing:'배정카드에 CT가 저장되지 않아 작업시간 계산 근거를 불러올 수 없습니다. 해당 배정의 확정 공정 버전과 CT 저장 여부를 확인해 주세요.',ctEmpty:'CT가 저장된 배정카드가 없어 작업시간 계산 근거를 제공할 수 없습니다. 이 공장의 실제 배정카드와 확정 공정 시간을 확인해 주세요.',date:'출고일이 비어 있어 등록할 수 없습니다. 실제 출고일을 선택해 주세요.',quantity:'출고 수량은 0~2,147,483,647 범위의 정수로 입력해야 합니다. 잘못 입력한 셀을 수정해 주세요.',positive:'0보다 큰 출고 수량이 없어 등록할 수 없습니다. 실제 출고한 셀에 수량을 입력해 주세요.',parties:'주문에 선택할 수 있는 연결 업체가 없습니다. 업체 관계를 등록하거나 관리자에게 현재 회사의 연결 관계를 확인해 달라고 요청해 주세요.',buyer:'구매자',seller:'판매자'},
 en:{popup:'The browser did not open the print/PDF window. Check popup permission for this site and retry.',source:'This alert has no supported source link, so its original cannot be opened. Reload alerts and report this alert to an administrator if it persists.',company:'The selected company is not in this account’s accessible company list. Select another company or ask an administrator to check company connections, employee registration and access.',ctMissing:'The assignment has no saved CT, so the work-time calculation basis cannot be loaded. Check its confirmed process version and saved CT.',ctEmpty:'No assignment card has saved CT, so a work-time calculation basis is unavailable. Check this factory’s actual assignments and confirmed process times.',date:'The shipment date is empty, so registration is blocked. Select the actual shipment date.',quantity:'Shipment quantities must be whole numbers from 0 to 2,147,483,647. Correct the invalid cells.',positive:'No shipment quantity is greater than zero, so registration is blocked. Enter actual quantities in the shipped cells.',parties:'No linked partner is available for this order. Register the company relationship or ask an administrator to check this company’s connections.',buyer:'Buyer',seller:'Seller'},
 vi:{popup:'Trình duyệt chưa mở cửa sổ in/PDF. Kiểm tra quyền bật cửa sổ cho trang này rồi thử lại.',source:'Thông báo này không có liên kết bản gốc được hỗ trợ nên chưa thể mở nội dung. Tải lại thông báo và báo quản trị viên nếu vẫn xảy ra.',company:'Công ty đã chọn không nằm trong danh sách công ty tài khoản này được truy cập. Chọn công ty khác hoặc yêu cầu quản trị viên kiểm tra liên kết công ty, đăng ký nhân viên và quyền truy cập.',ctMissing:'Phân công chưa lưu CT nên không tải được cơ sở tính thời gian làm việc. Kiểm tra phiên bản công đoạn đã xác nhận và CT đã lưu.',ctEmpty:'Không có thẻ phân công đã lưu CT nên chưa có cơ sở tính thời gian làm việc. Kiểm tra phân công thực tế và thời gian công đoạn đã xác nhận của nhà máy.',date:'Ngày xuất hàng đang trống nên chưa thể đăng ký. Chọn ngày xuất thực tế.',quantity:'Số lượng xuất phải là số nguyên từ 0 đến 2.147.483.647. Sửa các ô không hợp lệ.',positive:'Không có số lượng xuất lớn hơn 0 nên chưa thể đăng ký. Nhập số lượng thực tế vào các ô đã xuất.',parties:'Không có đối tác liên kết để chọn cho đơn hàng. Đăng ký quan hệ công ty hoặc yêu cầu quản trị viên kiểm tra liên kết của công ty hiện tại.',buyer:'Bên mua',seller:'Bên bán'}
};
export const localWarning=(key,language='en')=>(local[language]||local.en)[key]||'';
export function shipmentInputWarning(date,quantities,language='en'){
 if(!date)return localWarning('date',language);
 if(quantities.some(value=>!/^\d+$/.test(String(value))||!Number.isSafeInteger(Number(value))||Number(value)>2147483647))return localWarning('quantity',language);
 return quantities.some(value=>Number(value)>0)?'':localWarning('positive',language);
}

export function masterSelectionWarning(parent,language='en'){
 return ({ko:`${parent}이 선택되지 않아 하위 항목을 표시할 수 없습니다. 왼쪽 목록에서 ${parent}을 선택해 주세요.`,en:`No ${parent} is selected, so its child items cannot be displayed. Select ${parent} in the left list.`,vi:`Chưa chọn ${parent} nên không thể hiển thị mục con. Chọn ${parent} trong danh sách bên trái.`})[language]||'';
}

export function duplicateCodeWarning(codes,language='en'){
 const message={ko:'같은 섹션 안에 중복 코드가 있어 저장할 수 없습니다. 표시된 코드를 서로 다르게 수정해 주세요.',en:'Duplicate codes in the same section prevent saving. Change the listed codes so each is unique.',vi:'Mã trùng trong cùng mục khiến không thể lưu. Sửa các mã được liệt kê để mỗi mã là duy nhất.'};
 return `${message[language]||message.en} ${codes.join(' · ')}`;
}

export function classificationWarning(scopes,language='en'){
 const message={ko:'변경한 업체 분류의 구분·세부 업종 연결 조건이 충족되지 않았습니다. 구분마다 연결된 실제 세부 업종을 하나 이상 선택하고 일반(GENERAL) 항목은 제외해 주세요.',en:'The changed partner classification does not meet role/industry linking rules. Select at least one actual industry for each selected role and exclude GENERAL entries.',vi:'Phân loại đối tác đã sửa chưa đáp ứng điều kiện liên kết loại và ngành. Chọn ít nhất một ngành thực tế cho mỗi loại đã chọn và không dùng mục GENERAL.'};
 return `${message[language]||message.en} ${scopes.filter(Boolean).join(' · ')}`;
}
