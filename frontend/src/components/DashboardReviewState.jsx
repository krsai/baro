import React,{createContext,useEffect,useState} from 'react';
import {Button,Stack,Typography} from '@mui/material';
export const DashboardReviewContext=createContext(null);
const words={ko:['잠시 숨김','숨긴 항목 보기','검토 목록 보기','다시 표시','24시간 숨김 · 원본은 변경되지 않습니다.'],en:['Hide for now','Show hidden','Show review list','Restore','Hidden for 24 hours. Source data stays unchanged.'],vi:['Tạm ẩn','Xem mục đã ẩn','Xem danh sách','Hiện lại','Ẩn trong 24 giờ. Giữ nguyên dữ liệu gốc.']};
export default function DashboardReviewState({scope,languageCode,children}){
 const key='baro:dashboard-review:'+scope,t=words[languageCode]||words.en;
 const [hidden,setHidden]=useState(()=>{try{const value=JSON.parse(localStorage.getItem(key)||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}}),[showHidden,setShowHidden]=useState(false),[error,setError]=useState(false);
 useEffect(()=>{const timer=setInterval(()=>setHidden(current=>({...current})),30000);return()=>clearInterval(timer);},[]);
 const change=(id,hide)=>{const next={...hidden};if(hide)next[id]=Date.now()+86400000;else delete next[id];try{localStorage.setItem(key,JSON.stringify(next));setHidden(next);setError(false);}catch{setError(true);}};
 return <DashboardReviewContext.Provider value={{hidden,showHidden,change,t}}><Stack spacing={1} sx={{height:'100%',minHeight:0,'& > .MuiPaper-root':{flex:1,height:0,minHeight:0,boxSizing:'border-box'}}}><Stack direction="row" alignItems="center"><Typography variant="caption" sx={{flex:1}}>{t[4]}</Typography><Button size="small" onClick={()=>setShowHidden(v=>!v)}>{t[showHidden?2:1]}</Button></Stack>{error&&<Typography color="error">{languageCode==='ko'?'숨김 상태를 저장하지 못했습니다.':'Could not save hidden state.'}</Typography>}{children}</Stack></DashboardReviewContext.Provider>;
}
