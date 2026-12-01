import React,{useEffect,useState} from 'react';
import {MenuItem,TextField} from '@mui/material';
import AppPageContainer from '../../../components/AppPageContainer';
import Alert from '../../../components/AppNotice';
import LocalAiSettings from '../../../components/LocalAiSettings';
import {useLanguage} from '../../../context/LanguageContext';
import {requestJSON} from '../../../utils/apiClient';

export default function SystemLocalAi(){
 const {languageCode}=useLanguage();
 const [rows,setRows]=useState([]),[orgId,setOrgId]=useState(''),[error,setError]=useState(false);
 const labels=languageCode==='ko'?['로컬 AI 연결','대상 회사','회사 목록을 불러오지 못했습니다.']:languageCode==='vi'?['Kết nối AI nội bộ','Công ty','Không thể tải danh sách công ty.']:['Local AI connection','Company','Could not load companies.'];
 useEffect(()=>{let live=true;requestJSON('/local-ai/companies',{skipCache:true}).then(data=>{if(live)setRows(data.rows);}).catch(()=>{if(live)setError(true);});return()=>{live=false;};},[]);
 return <AppPageContainer title={labels[0]}>
  {error&&<Alert severity="error">{labels[2]}</Alert>}
  <TextField select fullWidth label={labels[1]} value={orgId} onChange={event=>setOrgId(event.target.value)}>
   {rows.map(company=><MenuItem key={company.id} value={company.id}>{company.name} ({company.id})</MenuItem>)}
  </TextField>
  {orgId&&<LocalAiSettings key={orgId} orgId={orgId} languageCode={languageCode}/>}
 </AppPageContainer>;
}
