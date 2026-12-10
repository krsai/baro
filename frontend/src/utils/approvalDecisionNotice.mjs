const notices={
 ko:{ALREADY_PROCESSED:'이미 처리된 결재입니다.',APPROVAL_EXCLUDED:'현재 결재 참여 제외 대상으로 설정되어 있습니다.',SELF_APPROVAL_NOT_ALLOWED:'본인이 신청한 건은 직접 승인할 수 없습니다. 별도 결재자가 승인해야 합니다.',WAITING_FOR_PREVIOUS_STAGE:'앞 단계 결재가 완료된 후 승인할 수 있습니다.',NOT_ASSIGNED_APPROVER:'현재 단계의 지정 결재자가 아닙니다. 아래 결재선의 대기 담당자를 확인해 주세요.',APPROVER_ROLE_CHANGED:'신청 당시 지정된 결재 역할과 현재 역할이 일치하지 않습니다.',APPROVER_GRADE_CHANGED:'신청 당시 지정된 직급과 현재 유효한 직급이 일치하지 않습니다.'},
 en:{ALREADY_PROCESSED:'This approval has already been processed.',APPROVAL_EXCLUDED:'You are currently excluded from approval participation.',SELF_APPROVAL_NOT_ALLOWED:'You cannot approve your own request. A separate approver must approve it.',WAITING_FOR_PREVIOUS_STAGE:'The previous approval stage must finish first.',NOT_ASSIGNED_APPROVER:'You are not the assigned approver for the current stage. Check the pending approver below.',APPROVER_ROLE_CHANGED:'Your current role does not match the role assigned when this request was submitted.',APPROVER_GRADE_CHANGED:'Your current active grade does not match the grade assigned when this request was submitted.'},
 vi:{ALREADY_PROCESSED:'Đề nghị này đã được xử lý.',APPROVAL_EXCLUDED:'Bạn hiện được loại khỏi danh sách tham gia phê duyệt.',SELF_APPROVAL_NOT_ALLOWED:'Bạn không thể tự duyệt đề nghị của mình. Cần người phê duyệt khác.',WAITING_FOR_PREVIOUS_STAGE:'Cần hoàn tất bước phê duyệt trước đó.',NOT_ASSIGNED_APPROVER:'Bạn không phải người được chỉ định duyệt bước hiện tại. Hãy xem người đang chờ duyệt bên dưới.',APPROVER_ROLE_CHANGED:'Vai trò hiện tại không khớp vai trò được chỉ định khi gửi đề nghị.',APPROVER_GRADE_CHANGED:'Cấp bậc còn hiệu lực hiện tại không khớp cấp bậc được chỉ định khi gửi đề nghị.'}
};
export const approvalDecisionNotice=(code,language,fallback)=>(notices[language]||notices.en)[code]||fallback;

export function approvalWaitingNotice(stages=[],language='ko'){
 const stage=stages.find(stage=>stage.state==='REQUESTED');
 const name=stage?.person?.name||stage?.candidates?.map(person=>person.name).filter(Boolean).join(' / ');
 if(language==='ko')return name?`현재 결재선에서 ${name} 님의 승인을 기다리고 있습니다.`:'현재 결재선의 중간 결재 승인을 기다리고 있습니다.';
 if(language==='vi')return name?`Đang chờ ${name} phê duyệt trong luồng duyệt này.`:'Đang chờ phê duyệt trung gian trong luồng duyệt này.';
 return name?`Waiting for ${name} to approve this request.`:'Waiting for intermediate approval of this request.';
}
