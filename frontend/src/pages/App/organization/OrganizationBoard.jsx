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

const OrganizationBoard = () => {
  const { languageCode } = useLanguage();
  const {activeProfile,activeOrgId}=useAuth();
  const isService=activeProfile?.orgType==='SERVICE';
  const [headerActionsTarget,setHeaderActionsTarget] = useState(null);
  const [factoryHeaderActionsTarget,setFactoryHeaderActionsTarget] = useState(null);
  const [currentTab, setCurrentTab] = useState('business');
  const [loadedTabs, setLoadedTabs] = useState({
    business: true,
    factory: false,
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
      </>}
      toolbar={(
        <PageToolbar
          left={(
            <ToggleButtonGroup data-focus-next="group"
              value={currentTab}
              exclusive
              onChange={handleChange}
              aria-label={text.toggleAriaLabel}
            >
              <ToggleButton value="business">{text.tabBusiness}</ToggleButton>
              <ToggleButton value="factory">{isService?({ko:'사업장',en:'Workplaces',vi:'Nơi làm việc'})[languageCode]||'Workplaces':text.tabFactory}</ToggleButton>
            </ToggleButtonGroup>
          )}
        />
      )}
    >
      {loadedTabs.business && (
        <RequestScopeBoundary scopeId="business" active={currentTab === 'business'}>
          <Box sx={{ display: currentTab === 'business' ? 'block' : 'none' }}>
            <OrganizationDetail key={activeOrgId} headerActionsTarget={headerActionsTarget} />
          </Box>
        </RequestScopeBoundary>
      )}
      {loadedTabs.factory && (
        <RequestScopeBoundary scopeId="factory" active={currentTab === 'factory'}>
          <Box sx={{ display: currentTab === 'factory' ? 'block' : 'none' }}>
            {isService?<WorkplaceBoard/>:<FactoryBoard embedded headerActionsTarget={factoryHeaderActionsTarget} />}
          </Box>
        </RequestScopeBoundary>
      )}
    </AppPageContainer>
  );
};

export default OrganizationBoard;
