import React,{createContext,useContext} from 'react';

const HeaderActions=createContext(null);
export const useDashboardDocumentActions=()=>useContext(HeaderActions);
export function DashboardDocumentActionsProvider({actions,children}){
 return <HeaderActions.Provider value={actions}>{children}</HeaderActions.Provider>;
}
