import {useEffect,useMemo,useState} from 'react';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {subscribeWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import {approvalSections} from '../utils/accessControl';

const sources = {
  finance: ['/approval-reviews',{status:'UNAPPROVED',countOnly:1},['expense-approvals','expense-requests','change-approvals','bank-ledger','issued-invoices','shipping']],
  leave: ['/work-time/pending-count',{view:'inbox'},['work-time','work-time-policy']],
  inventory: ['/inventory-entry/approvals',{view:'personal',countOnly:1},['inventory-movements','inventory-approvals']],
  material: ['/material-items/registration-requests',{view:'personal',countOnly:1},['material-approvals','inventory-movements']],
};

export default function usePendingApprovals(orgId,auth){
  const [result,setResult]=useState(null);
  const scope=useMemo(()=>{
    const sections=approvalSections(auth);
    const keys=Object.keys(sources).filter(key=>sections[key]);
    return orgId&&keys.length?{orgId,keys}:null;
  },[orgId,auth]);
  useEffect(()=>{
    if(!scope)return;
    const controller=new AbortController();
    const counts={},running=new Set(),queued=new Set();
    const refresh=async key=>{
      if(document.visibilityState==='hidden'||controller.signal.aborted)return;
      if(running.has(key)){queued.add(key);return;}
      running.add(key);
      const [path,query]=sources[key];
      try{
        const value=await requestJSON(path+buildQueryString({orgId:scope.orgId,...query}),{
          skipCache:true,skipGlobalLoading:true,signal:controller.signal,
        });
        if(controller.signal.aborted||!Number.isSafeInteger(value.total))return;
        counts[key]=value.total;
        setResult({scope,count:Object.values(counts).reduce((a,b)=>a+b,0)});
      }catch{
        // Keep the last confirmed count for this section until the next refresh.
      }finally{
        running.delete(key);
        if(queued.delete(key))void refresh(key);
      }
    };
    const refreshAll=()=>scope.keys.forEach(refresh);
    refreshAll();
    document.addEventListener('visibilitychange',refreshAll);
    const unsubscribe=subscribeWorkspaceDataChanged(event=>{
      if(Number(event.orgId)!==Number(scope.orgId))return;
      for(const key of scope.keys)if(event.topics?.some(topic=>sources[key][2].includes(topic)))void refresh(key);
    });
    return()=>{controller.abort();unsubscribe();document.removeEventListener('visibilitychange',refreshAll);};
  },[scope]);
  return scope&&result?.scope===scope?result.count:0;
}
