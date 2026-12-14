import React from 'react';
import {Stack,Typography} from '@mui/material';
import ReadOnlyField from './ReadOnlyField';
import ApprovalTranslations from './ApprovalTranslations';
import RemarkTranslations from './RemarkTranslations';

const words={
 ko:{original:'원문',pending:'리마크 번역 대기 / 처리 중',failed:'리마크 번역 실패 — 원문을 확인해 주세요.'},
 en:{original:'Original',pending:'Remark translation pending / processing',failed:'Remark translation failed. Please read the original.'},
 vi:{original:'Bản gốc',pending:'Đang chờ / đang dịch ghi chú',failed:'Dịch ghi chú thất bại. Vui lòng xem bản gốc.'},
};
export default function ApprovalRemarkField({approval,remarkTranslation,value,languageCode,...props}){
 const t=words[languageCode]||words.en;
 if((!approval&&!remarkTranslation?.id)||!value?.trim())return <ReadOnlyField {...props} value={value}/>;
 const Translations=approval?ApprovalTranslations:RemarkTranslations;
 return <Translations {...(approval||remarkTranslation)} languageCode={languageCode} sourceText={value} renderReason={(translated,status)=><Stack spacing={.5} data-approval-remark>
  <ReadOnlyField {...props} value={translated}/>
  {translated!==value&&<Typography variant="caption" color="text.secondary" sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{t.original}: {value}</Typography>}
  {['PENDING','PROCESSING','FAILED'].includes(status)&&<Typography variant="caption" color="text.secondary">{status==='FAILED'?t.failed:t.pending}</Typography>}
 </Stack>}/>;
}
