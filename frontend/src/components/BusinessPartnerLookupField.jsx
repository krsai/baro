import React,{useEffect,useRef,useState} from 'react';
import {Button} from '@mui/material';
import AppNotice from './AppNotice';
import BusinessPartnerDialog from './BusinessPartnerDialog';
import ExpenseLookupField from './ExpenseLookupField';

const text={ko:{add:'거래처 등록',failed:'거래처 목록을 불러오지 못했습니다.',retry:'다시 시도'},en:{add:'Add partner',failed:'Failed to load partners.',retry:'Retry'},vi:{add:'Thêm đối tác',failed:'Không thể tải danh sách đối tác.',retry:'Thử lại'}};

// Uses the same partner registration and company search as the apparel workspace.
// Registration refreshes candidates; the document changes only on explicit selection.
export default function BusinessPartnerLookupField({orgId,loadOptions,onOptionsLoaded,languageCode,disabled,initialType='LOGISTICS_PROVIDER',...props}){
 const [create,setCreate]=useState(false),[refreshing,setRefreshing]=useState(false),[failure,setFailure]=useState(null);
 const scope=useRef(0),t=text[languageCode]||text.en;
 useEffect(()=>{scope.current++;setCreate(false);setFailure(null);setRefreshing(false);return()=>{scope.current++;};},[orgId]);
 const refresh=async()=>{const current=scope.current;setRefreshing(true);setFailure(null);try{const rows=await loadOptions();if(scope.current===current)onOptionsLoaded(rows);}catch(error){if(scope.current===current)setFailure(error);}finally{if(scope.current===current)setRefreshing(false);}};
 return <>
  <ExpenseLookupField key={orgId} {...props} languageCode={languageCode} disabled={disabled} onNew={()=>setCreate(true)} newLabel={t.add} newDisabled={refreshing} dialogHeight={520} searchTools={failure&&<AppNotice severity="error" cause={failure} languageCode={languageCode} action={<Button onClick={refresh} disabled={refreshing}>{t.retry}</Button>}>{t.failed}</AppNotice>}/>
  {create&&<BusinessPartnerDialog key={orgId} open activeOrgId={orgId} languageCode={languageCode} initialType={initialType} onClose={()=>setCreate(false)} onCreated={refresh} onSaved={refresh}/>}
 </>;
}
