import React,{createContext,useState} from 'react';
export const DashboardReviewContext=createContext(null);
export const reviewWords={ko:{confirm:'확인',confirmed:'확인됨',unconfirmed:'미확인',all:'전체',status:'상태',reopen:'미확인으로 변경',failed:'확인 상태를 저장하지 못했습니다.'},en:{confirm:'Confirm',confirmed:'Confirmed',unconfirmed:'Unconfirmed',all:'All',status:'Status',reopen:'Mark unconfirmed',failed:'Could not save review status.'},vi:{confirm:'Xác nhận',confirmed:'Đã xác nhận',unconfirmed:'Chưa xác nhận',all:'Tất cả',status:'Trạng thái',reopen:'Đánh dấu chưa xác nhận',failed:'Không thể lưu trạng thái.'}};
export default function DashboardReviewState({scope,languageCode,children}){
 const key='baro:dashboard-review-confirmed:'+scope,t=reviewWords[languageCode]||reviewWords.en;
 const [confirmed,setConfirmed]=useState(()=>{try{const value=JSON.parse(localStorage.getItem(key)||'{}');return value&&typeof value==='object'&&!Array.isArray(value)?value:{};}catch{return {};}}),[filter,setFilter]=useState('UNCONFIRMED'),[error,setError]=useState(false);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 const change=(id,value)=>{let latest=confirmed;try{const stored=JSON.parse(localStorage.getItem(key)||'{}');if(stored&&typeof stored==='object'&&!Array.isArray(stored))latest=stored;}catch{}const next={...latest};if(value)next[id]=true;else next[id]=false;try{localStorage.setItem(key,JSON.stringify(next));setConfirmed(next);(setNoticeErrorCause(null), setError(false));}catch (noticeFailure){(setNoticeErrorCause(noticeFailure), setError(true));}};
 const matches=(id,initial=false)=>filter==='ALL'||Boolean(confirmed[id]??initial)===(filter==='CONFIRMED');
 return <DashboardReviewContext.Provider value={{confirmed,filter,setFilter,matches,change,t,error,errorCause:noticeErrorCause}}>{children}</DashboardReviewContext.Provider>;
}
