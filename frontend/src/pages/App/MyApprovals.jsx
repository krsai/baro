import {useLocation} from 'react-router-dom';
import InventoryApprovalPanel from './inventory/InventoryApprovalPanel';
import React,{useEffect,useState} from 'react';
import {Tabs,Tab,Stack,Typography} from '@mui/material';
import AppPageContainer from '../../components/AppPageContainer';
import ApprovalDashboardCard from '../../components/ApprovalDashboardCard';
import WorkTimeRequests from './WorkTimeRequests';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useAppActions} from '../../context/AppContext';
import {canShowApprovals} from '../../utils/dashboardAccess.mjs';
import {canAccessPath} from '../../utils/accessControl';
import {personalWorkspaceText} from '../../constants/personalWorkspace';

export default function MyApprovals(){
 const location=useLocation();
 const auth=useAuth(),{languageCode}=useLanguage(),{navigateToPath}=useAppActions();
 const t=personalWorkspaceText[languageCode]||personalWorkspaceText.en;
 const finance=canShowApprovals(auth),leave=canAccessPath('/work-time',auth),inventory=canAccessPath('/inventory/movements',auth),[selected,setSelected]=useState('finance');
 useEffect(()=>{if(new URLSearchParams(location.search).has('requestId'))setSelected('leave');},[location.search]);
 const available=[...(finance?['finance']:[]),...(leave?['leave']:[]),...(inventory?['inventory']:[])],tab=available.includes(selected)?selected:available[0]||false;
 return <AppPageContainer title={t.myApprovals}><Stack spacing={2} key={auth.activeOrgId}>
  <Tabs value={tab} onChange={(_,value)=>setSelected(value)} variant="scrollable">{finance&&<Tab value="finance" label={t.financialApprovals}/>} {leave&&<Tab value="leave" label={t.leaveApprovals}/>}{inventory&&<Tab value="inventory" label={t.inventoryApprovals}/>}</Tabs>
  {tab==='finance'&&finance&&<ApprovalDashboardCard standalone orgId={auth.activeOrgId} languageCode={languageCode} onNavigate={navigateToPath}/>}
  {tab==='inventory'&&inventory&&<InventoryApprovalPanel personalOnly key={auth.activeOrgId} emptyLabel={t.empty} onChanged={()=>{}}/>}
  {!available.length&&<Typography color="text.secondary">{t.noAvailableApprovals}</Typography>}
  {tab==='leave'&&leave&&<WorkTimeRequests mode="inbox"/>}
 </Stack></AppPageContainer>;
}
