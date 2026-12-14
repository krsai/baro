import React from 'react';
import {Stack,Typography} from '@mui/material';
import ApprovalTranslations from './ApprovalTranslations';

const words={
 ko:{reason:'반려 사유',original:'원문',pending:'반려 사유 번역 중',failed:'번역에 실패했습니다. 원문을 확인해 주세요.'},
 en:{reason:'Rejection reason',original:'Original',pending:'Translating rejection reason',failed:'Translation failed. Please read the original.'},
 vi:{reason:'Lý do từ chối',original:'Bản gốc',pending:'Đang dịch lý do từ chối',failed:'Dịch thất bại. Vui lòng xem bản gốc.'},
};
export default function ApprovalDecisionReason({row,detail,reason,languageCode}){
 const t=words[languageCode]||words.en;
 return <ApprovalTranslations kind={row.kind} id={row.id} sourceVersion={detail} sourceText={reason} languageCode={languageCode} renderReason={(translated,status)=><Stack spacing={.5} data-approval-rejection-reason>
  <Typography variant="body2" sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}><strong>{t.reason}: </strong>{translated}</Typography>
  {translated!==reason&&<Typography variant="caption" color="text.secondary" sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{t.original}: {reason}</Typography>}
  {['PENDING','PROCESSING','FAILED'].includes(status)&&<Typography variant="caption" color="text.secondary">{status==='FAILED'?t.failed:t.pending}</Typography>}
 </Stack>}/>;
}
