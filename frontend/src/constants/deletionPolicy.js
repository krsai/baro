export const unusedDeletionText={
 ko:{blocked:'다른 업무에 사용되었거나 연결·확정 이력이 있어 삭제할 수 없습니다. 연결 자료를 확인해 주세요.',confirm:'이 자료를 삭제하시겠습니까? 사용되지 않은 자료만 삭제할 수 있습니다.'},
 en:{blocked:'This record has business use, linked records or confirmed history and cannot be deleted. Review its related records.',confirm:'Delete this record? Only unused records can be deleted.'},
 vi:{blocked:'Không thể xóa do đã sử dụng trong nghiệp vụ hoặc có hồ sơ liên kết, lịch sử xác nhận. Hãy kiểm tra hồ sơ liên quan.',confirm:'Xóa hồ sơ này? Chỉ có thể xóa hồ sơ chưa sử dụng.'}
};
export function deletionErrorMessage(error,language='ko'){
 return error?.details?.error==='RECORD_DELETE_IN_USE'||error?.code==='RECORD_DELETE_IN_USE'||error?.message==='RECORD_DELETE_IN_USE'?(unusedDeletionText[language]||unusedDeletionText.en).blocked:null;
}
