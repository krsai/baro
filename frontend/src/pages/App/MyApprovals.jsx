import useWorkspaceParams from '../../hooks/useWorkspaceParams';
import InventoryApprovalPanel from './inventory/InventoryApprovalPanel';
import React,{useEffect,useState} from 'react';
import {Tabs,Tab,Stack,Typography} from '@mui/material';
import AppPageContainer from '../../components/AppPageContainer';
import ApprovalDashboardCard from '../../components/ApprovalDashboardCard';
import WorkTimeRequests from './WorkTimeRequests';
import {useAuth} from '../../context/AuthContext';
import {useLanguage} from '../../context/LanguageContext';
import {useAppActions} from '../../context/AppContext';
import MaterialRegistrationApprovals from '../../components/MaterialRegistrationApprovals';
import {changeApprovalText} from '../../constants/changeApprovals';
import {materialRegistrationText} from '../../constants/materialRegistration';
import {approvalSections} from '../../utils/accessControl';
import {personalWorkspaceText} from '../../constants/personalWorkspace';

export default function MyApprovals(){
 const [params]=useWorkspaceParams();
 const linkedRequest=params.get('requestId');
 const auth=useAuth(),{languageCode}=useLanguage(),{navigateToPath}=useAppActions();
 const t=personalWorkspaceText[languageCode]||personalWorkspaceText.en;
 const brand=auth.accessProfile?.orgType==='BRAND';
 const {finance,leave,inventory,material}=approvalSections(auth),[selected,setSelected]=useState('finance');
 useEffect(()=>{if(linkedRequest&&/^[-\w]{1,100}$/.test(linkedRequest))setSelected('leave');},[linkedRequest]);
 const available=[...(finance?['finance']:[]),...(leave?['leave']:[]),...(inventory?['inventory']:[]),...(material?['material']:[])],tab=available.includes(selected)?selected:available[0]||false;
 return <AppPageContainer title={t.myApprovals}><Stack spacing={2} key={[auth.activeOrgId,auth.accessProfile?.employeeId,auth.accessProfile?.orgRole,auth.accessProfile?.email].join(':')}>
  <Tabs value={tab} onChange={(_,value)=>setSelected(value)} variant="scrollable">{finance&&<Tab value="finance" label={brand?(changeApprovalText[languageCode]||changeApprovalText.en).SHIPPING:t.financialApprovals}/>} {leave&&<Tab value="leave" label={t.leaveApprovals}/>}{inventory&&<Tab value="inventory" label={t.inventoryApprovals}/>}{material&&<Tab value="material" label={(materialRegistrationText[languageCode]||materialRegistrationText.en).requests}/>}</Tabs>
  {tab==='material'&&material&&<MaterialRegistrationApprovals orgId={auth.activeOrgId} languageCode={languageCode} emptyLabel={t.empty}/>}
  {tab==='finance'&&finance&&<ApprovalDashboardCard standalone orgId={auth.activeOrgId} languageCode={languageCode} onNavigate={navigateToPath}/>}
  {tab==='inventory'&&inventory&&<InventoryApprovalPanel personalOnly key={auth.activeOrgId} emptyLabel={t.empty} onChanged={()=>{}}/>}
  {!available.length&&<Typography color="text.secondary">{t.noAvailableApprovals}</Typography>}
  {tab==='leave'&&leave&&<WorkTimeRequests mode="inbox"/>}
 </Stack></AppPageContainer>;
}
