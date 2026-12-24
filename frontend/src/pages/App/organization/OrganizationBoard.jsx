import WorkplaceBoard from './WorkplaceBoard';
import {useAuth} from '../../../context/AuthContext';
import React, { useState } from 'react';
import { Box, ToggleButton, ToggleButtonGroup } from '@mui/material';
import AppPageContainer from '../../../components/AppPageContainer';
import PageToolbar from '../../../components/PageToolbar';
import { getUiMessage } from '../../../constants/uiMessages';
import { useLanguage } from '../../../context/LanguageContext';
import { RequestScopeBoundary } from '../../../context/RequestScopeContext';
import OrganizationDetail from './OrganizationDetail';
import FactoryBoard from './FactoryBoard';
import EmployeeSystem from '../EmployeeSystem';
import SalarySystem from '../SalarySystem';
import {canAccessPath} from '../../../utils/accessControl';
import {useLocation} from 'react-router-dom';

const OrganizationBoard = ({initialTab} = {}) => {
  const { languageCode } = useLanguage();
  const auth=useAuth(),{activeProfile,activeOrgId}=auth;
  const location=useLocation(),canViewBusiness=canAccessPath('/business',auth),canViewEmployees=canAccessPath('/employee-system',auth);
  const canViewSalary=canAccessPath('/salary-system',auth);
  const isService=activeProfile?.orgType==='SERVICE';
  const [headerActionsTarget,setHeaderActionsTarget] = useState(null);
  const [factoryHeaderActionsTarget,setFactoryHeaderActionsTarget] = useState(null);
  const [employeeHeaderActionsTarget,setEmployeeHeaderActionsTarget] = useState(null);
  const [employeeBusy,setEmployeeBusy]=useState(false);
  const [salaryHeaderActionsTarget,setSalaryHeaderActionsTarget]=useState(null),[salaryBusy,setSalaryBusy]=useState(false);
  const requestedTab=initialTab||new URLSearchParams(location.search).get('tab');
  const firstTab=requestedTab==='salary'&&canViewSalary?'salary':canViewEmployees&&(requestedTab==='employees'||!canViewBusiness)?'employees':canViewBusiness?'business':canViewSalary?'salary':'business';
  const [currentTab, setCurrentTab] = useState(firstTab);
  const [loadedTabs, setLoadedTabs] = useState({
    business: firstTab==='business',
    factory: false,
    employees:firstTab==='employees',
    salary:firstTab==='salary',
  });

  const text = {
    title: getUiMessage('organizationBoard.title', 'Organization', languageCode),
    tabBusiness: getUiMessage('organizationBoard.tabBusiness', 'Business Info', languageCode),
    tabFactory: getUiMessage('organizationBoard.tabFactory', 'Factory Info', languageCode),
    toggleAriaLabel: getUiMessage(
      'organizationBoard.toggleAriaLabel',
      'organization management toggle',
      languageCode
    ),
  };

  const handleChange = (_event, newValue) => {
    if (newValue !== null) {
      setCurrentTab(newValue);
      setLoadedTabs((prev) =>
        prev[newValue]
          ? prev
          : {
              ...prev,
              [newValue]: true,
            }
      );
    }
  };

  return (
    <AppPageContainer
      title={getUiMessage('menu.business', text.title, languageCode)}
      titleActions={<>
        <Box ref={setHeaderActionsTarget} sx={{display:currentTab==='business'?'flex':'none'}} />
        <Box ref={setFactoryHeaderActionsTarget} sx={{display:currentTab==='factory'?'flex':'none'}} />
        <Box ref={setEmployeeHeaderActionsTarget} sx={{display:currentTab==='employees'?'flex':'none'}} />
        <Box ref={setSalaryHeaderActionsTarget} sx={{display:currentTab==='salary'?'flex':'none',flexWrap:'wrap',gap:1}} />
      </>}
      toolbar={(
        <PageToolbar
          left={(
            <ToggleButtonGroup data-focus-next="group"
              sx={theme => ({
                maxWidth: '100%',
                [theme.breakpoints.down('sm')]: {
                  height: 'auto',
                  flexWrap: 'wrap',
                  '& .MuiToggleButton-root': {
                    flex: '1 1 45%',
                    height: 'auto',
                    minHeight: 36,
                    whiteSpace: 'normal',
                  },
                },
              })}
              value={currentTab}
              exclusive
              disabled={employeeBusy||salaryBusy}
              onChange={handleChange}
              aria-label={text.toggleAriaLabel}
            >
              {canViewBusiness&&<ToggleButton value="business">{text.tabBusiness}</ToggleButton>}
              {canViewBusiness&&<ToggleButton value="factory">{isService?({ko:'사업장',en:'Workplaces',vi:'Nơi làm việc'})[languageCode]||'Workplaces':text.tabFactory}</ToggleButton>}
              {canViewEmployees&&<ToggleButton value="employees">{getUiMessage('menu.employeeSystem','Employee Structure',languageCode)}</ToggleButton>}
              {canViewSalary&&<ToggleButton value="salary">{getUiMessage('menu.salarySystem','Salary Settings',languageCode)}</ToggleButton>}
            </ToggleButtonGroup>
          )}
        />
      )}
    >
      {canViewBusiness&&loadedTabs.business && (
        <RequestScopeBoundary scopeId="business" active={currentTab === 'business'}>
          <Box sx={{ display: currentTab === 'business' ? 'block' : 'none' }}>
            <OrganizationDetail key={activeOrgId} headerActionsTarget={headerActionsTarget} />
          </Box>
        </RequestScopeBoundary>
      )}
      {canViewBusiness&&loadedTabs.factory && (
        <RequestScopeBoundary scopeId="factory" active={currentTab === 'factory'}>
          <Box sx={{ display: currentTab === 'factory' ? 'block' : 'none' }}>
            {isService?<WorkplaceBoard/>:<FactoryBoard embedded headerActionsTarget={factoryHeaderActionsTarget} />}
          </Box>
        </RequestScopeBoundary>
      )}
      {canViewEmployees&&loadedTabs.employees&&<RequestScopeBoundary scopeId="employees" active={currentTab==='employees'}><Box sx={{display:currentTab==='employees'?'block':'none'}}><EmployeeSystem headerActionsTarget={employeeHeaderActionsTarget} onBusyChange={setEmployeeBusy}/></Box></RequestScopeBoundary>}
      {canViewSalary&&loadedTabs.salary&&<RequestScopeBoundary scopeId="salary" active={currentTab==='salary'}><Box sx={{display:currentTab==='salary'?'block':'none'}}><SalarySystem headerActionsTarget={salaryHeaderActionsTarget} active={currentTab==='salary'} onBusyChange={setSalaryBusy}/></Box></RequestScopeBoundary>}
    </AppPageContainer>
  );
};

export default OrganizationBoard;
