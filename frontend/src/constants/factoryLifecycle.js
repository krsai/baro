export const factoryLifecycleText={
 ko:{active:'사용 중',inactive:'사용 중지',stop:'사용 중지',resume:'다시 사용',stopConfirm:'이 공장을 사용 중지하시겠습니까? 신규 직원 배치·생산 배정·창고 등록을 막고 기존 기록은 유지합니다.',resumeConfirm:'이 공장을 다시 사용하시겠습니까?',changed:'공장 상태가 바뀌었습니다. 다시 조회한 뒤 진행해 주세요.',saved:'공장 상태를 변경했습니다.',confirm:"'{name}' 공장을 삭제하시겠습니까? 사용 이력이 없는 공장만 삭제할 수 있습니다.",deleted:'공장을 삭제했습니다.',blocked:'연결 자료가 있어 삭제할 수 없습니다. 직원은 먼저 이동하고, 운영했던 공장은 사용 중지해 주세요.',related:'연결 자료',history:'업무 이력',failed:'처리하지 못했습니다. 다시 조회하여 상태를 확인해 주세요.'},
 en:{active:'Active',inactive:'Inactive',stop:'Deactivate',resume:'Reactivate',stopConfirm:'Deactivate this factory? New employee assignments, production assignments and warehouses will be blocked. Existing records are preserved.',resumeConfirm:'Reactivate this factory?',changed:'Factory changed. Reload before continuing.',saved:'Factory status updated.',confirm:"Delete factory '{name}'? Only unused factories can be deleted.",deleted:'Factory deleted.',blocked:'Linked records prevent deletion. Move employees first; deactivate factories that have been used.',related:'Linked records',history:'Business history',failed:'Could not complete the request. Reload to check the current status.'},
 vi:{active:'Đang sử dụng',inactive:'Ngừng sử dụng',stop:'Ngừng sử dụng',resume:'Sử dụng lại',stopConfirm:'Ngừng sử dụng nhà máy này? Không thể bố trí nhân viên, phân công sản xuất hoặc tạo kho mới. Hồ sơ hiện có được giữ nguyên.',resumeConfirm:'Sử dụng lại nhà máy này?',changed:'Nhà máy đã thay đổi. Hãy tải lại trước khi tiếp tục.',saved:'Đã cập nhật trạng thái nhà máy.',confirm:"Xóa nhà máy '{name}'? Chỉ có thể xóa nhà máy chưa sử dụng.",deleted:'Đã xóa nhà máy.',blocked:'Không thể xóa do có hồ sơ liên kết. Hãy chuyển nhân viên trước; ngừng sử dụng nhà máy đã hoạt động.',related:'Hồ sơ liên kết',history:'Lịch sử nghiệp vụ',failed:'Không thể hoàn tất. Hãy tải lại để kiểm tra trạng thái.'}
};
const labels={
 Employee:['직원(퇴사자 포함)','Employees (including departed)','Nhân viên (kể cả đã nghỉ)'],AssignmentPlan:['생산 배정','Production assignments','Phân công sản xuất'],WorkLog:['작업 기록','Work logs','Nhật ký công việc'],AttendanceEntry:['출퇴근','Attendance','Chấm công'],PayrollSnapshot:['급여','Payroll','Bảng lương'],InventoryStockItem:['재고','Stock','Tồn kho'],InventoryMovement:['입출고','Stock movements','Nhập xuất kho'],FactoryLifecycleEvent:['사용 상태 변경 이력','Status history','Lịch sử trạng thái'],FactoryUsageHistory:['직원·생산 배정 사용 이력','Employee / production assignment history','Lịch sử bố trí nhân viên / sản xuất']
};
export function factoryUsageMessage(usage,language='ko'){
 const text=factoryLifecycleText[language]||factoryLifecycleText.en,index={ko:0,en:1,vi:2}[language]??1;
 const rows=Object.entries(usage||{}).map(([key,count])=>`${labels[key]?.[index]||text.history}: ${count}`);
 return [text.blocked,...rows].join('\n');
}
export function inactiveFactoryMessage(language='ko'){
 return {ko:'사용 중지된 공장에는 새 배정을 등록할 수 없습니다.',en:'Cannot create assignments in an inactive factory.',vi:'Không thể phân công mới cho nhà máy ngừng sử dụng.'}[language]||'Cannot create assignments in an inactive factory.';
}
