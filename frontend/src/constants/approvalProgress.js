export const approvalProgressText={
 ko:{progress:'결재 중',pending:'승인 대기',excluded:'결재자 제외 · 대결 필요',count:'승인'},
 en:{progress:'In progress',pending:'Awaiting approval',excluded:'Approver excluded · delegation required',count:'Approved'},
 vi:{progress:'Đang duyệt',pending:'Chờ phê duyệt',excluded:'Người duyệt bị loại · cần duyệt thay',count:'Đã duyệt'},
};
export function approvalProgressDetail(row,language){
 const p=row.approvalProgress;if(!p)return '';
 const t=approvalProgressText[language]||approvalProgressText.en;
 return [p.total?`${t.count} ${p.approved}/${p.total}`:'',p.pendingExcluded?t.excluded:p.pendingName?`${t.pending}: ${p.pendingName}`:''].filter(Boolean).join(' · ');
}
