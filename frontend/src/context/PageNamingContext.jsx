import {useNavigationMenu} from './MenuBlueprintContext';
import {workspaceViews} from '../utils/workspaceViews.mjs';
import React, {createContext, useContext} from 'react';
import {useLanguage} from './LanguageContext';
import {getUiMessage} from '../constants/uiMessages';
import {resolvePageNaming} from '../utils/pageNaming.mjs';

const PageNamingContext = createContext(null);
export const usePageNaming = () => useContext(PageNamingContext);
// Each cached outlet keeps its own path, including while another tab is active.
export function PageNamingProvider({path,children,onSwitch}) {
  const {languageCode} = useLanguage();
  const value = resolvePageNaming(path,languageCode,key=>getUiMessage(key,key,languageCode));
  const views=workspaceViews(useNavigationMenu(),value?.path);
  const naming=value&&onSwitch&&views.length>1?{...value,views,onSwitch:target=>onSwitch(target,{closeTabId:value.path})}:value;
  return <PageNamingContext.Provider value={naming}>{children}</PageNamingContext.Provider>;
}
