export const isWorkLogPayrollLocked = error =>
  Number(error?.status) === 409 && [error?.code, error?.message, error?.details?.code, error?.details?.error].some(value =>
    value === 'PAYROLL_LOCKED' || value === 'payroll locked');

const locked = {
  ko: '해당 월 급여가 잠겨 있어 작업 기록을 수정할 수 없습니다. 먼저 관리자에게 급여 잠금 해제를 요청해 주세요.',
  en: 'Payroll for this month is locked, so work records cannot be edited. Ask the administrator to unlock payroll first.',
  vi: 'Bảng lương tháng này đã khóa nên không thể sửa nhật ký công việc. Vui lòng yêu cầu quản trị viên mở khóa bảng lương trước.',
};
export const workLogPayrollLockedMessage = language => locked[language] || locked.en;
