import React,{useEffect,useState} from 'react';
import {Button,Stack,Typography} from '@mui/material';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {subscribeWorkspaceDataChanged} from '../utils/workspaceDataEvents';

export const employeeAnnualLeaveText={
 ko:{title:'잔여 연차',days:'일',loading:'조회 중…',error:'연차를 불러오지 못했습니다.',retry:'다시 조회'},
 en:{title:'Annual leave remaining',days:'days',loading:'Loading…',error:'Could not load annual leave.',retry:'Retry'},
 vi:{title:'Phép năm còn lại',days:'ngày',loading:'Đang tải…',error:'Không thể tải phép năm.',retry:'Thử lại'}
};
export default function EmployeeAnnualLeave({orgId,employeeId,languageCode}){
 const t=employeeAnnualLeaveText[languageCode]||employeeAnnualLeaveText.en,key=String(orgId)+':'+employeeId;
 const [state,setState]=useState(null),[revision,setRevision]=useState(0);
 useEffect(()=>subscribeWorkspaceDataChanged(event=>{
  if(Number(event.orgId)===Number(orgId)&&event.topics?.some(topic=>['employees','attendance','work-time','work-time-policy','employee-leaves','holidays','salary-system-settings'].includes(topic)))setRevision(value=>value+1);
 }),[orgId]);
 useEffect(()=>{
  if(!orgId||!employeeId)return;
  let alive=true;setState({key,loading:true});
  requestJSON(`/employees/${encodeURIComponent(employeeId)}/annual-leave${buildQueryString({orgId})}`,{skipCache:true}).then(data=>{
   if(data.employeeId!==employeeId||!Number.isInteger(data.year)||!Number.isFinite(data.remaining))throw Error('INVALID_LEAVE_BALANCE');
   if(alive)setState({key,data});
  }).catch(()=>{if(alive)setState({key,error:true});});
  return()=>{alive=false;};
 },[key,revision]);
 const current=state?.key===key?state:null;
 return <Stack spacing={.5} data-testid="employee-annual-leave" sx={{p:1.5,border:1,borderColor:'divider',borderRadius:1}}>
  <Typography variant="caption" color="text.secondary">{current?.data?current.data.year+' · ':''}{t.title}</Typography>
  {current?.error?<><Typography variant="body2">{t.error}</Typography><Button size="small" onClick={()=>setRevision(value=>value+1)}>{t.retry}</Button></>:<Typography variant="body2" fontWeight={700}>{current?.data?`${current.data.remaining} ${t.days}`:t.loading}</Typography>}
 </Stack>;
}
