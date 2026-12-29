import ApprovalFeed from '../../components/ApprovalFeed';
import InventoryApprovalPanel from './inventory/InventoryApprovalPanel';
import React from 'react';
import {Typography} from '@mui/material';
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
 const auth=useAuth(),{languageCode}=useLanguage(),{navigateToPath}=useAppActions();
 const t=personalWorkspaceText[languageCode]||personalWorkspaceText.en;
 const brand=auth.accessProfile?.orgType==='BRAND';
 const {finance,leave,inventory,material}=approvalSections(auth);
 const categories={
  ...(finance&&{finance:brand?(changeApprovalText[languageCode]||changeApprovalText.en).SHIPPING:t.financialApprovals}),
  ...(leave&&{leave:t.leaveApprovals}),
  ...(inventory&&{inventory:t.inventoryApprovals}),
  ...(material&&{material:(materialRegistrationText[languageCode]||materialRegistrationText.en).requests})
 };
 const scope=JSON.stringify([auth.activeOrgId,auth.accessProfile?.employeeId,auth.accessProfile?.orgRole,auth.accessProfile?.email,Object.keys(categories)]);
 return <AppPageContainer title={t.myApprovals}>
  {!Object.keys(categories).length?<Typography color="text.secondary">{t.noAvailableApprovals}</Typography>:
  <ApprovalFeed key={scope} languageCode={languageCode} categories={categories}>
   {finance&&<ApprovalDashboardCard standalone orgId={auth.activeOrgId} languageCode={languageCode} onNavigate={navigateToPath}/>}
   {leave&&<WorkTimeRequests mode="inbox"/>}
   {inventory&&<InventoryApprovalPanel personalOnly onChanged={()=>{}}/>}
   {material&&<MaterialRegistrationApprovals orgId={auth.activeOrgId} languageCode={languageCode}/>}
  </ApprovalFeed>}
 </AppPageContainer>;
}
