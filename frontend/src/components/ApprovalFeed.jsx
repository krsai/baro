import React,{createContext,useContext,useLayoutEffect,useState} from 'react';
import {Box,CircularProgress,Stack,Typography} from '@mui/material';
import DashboardFilter from './DashboardFilter';
import {approvalWorkflowText} from '../constants/approvalWorkflow';
import {personalWorkspaceText} from '../constants/personalWorkspace';

const Publish=createContext(null);
export const ApprovalFilter=createContext(null);

// Each domain retains its own request lifecycle, detail dialogs and decision handlers.
export function ApprovalSource({name,items,loading,error,controls,footer}){
 const publish=useContext(Publish);
 useLayoutEffect(()=>{
  publish(prev=>({...prev,[name]:{items,loading,error,controls,footer}}));
  return ()=>publish(prev=>{const next={...prev};delete next[name];return next;});
 },[publish,name,items,loading,error,controls,footer]);
 return null;
}

const words={
 ko:['분류','전체'],en:['Category','All'],vi:['Phân loại','Tất cả']
};

export default function ApprovalFeed({languageCode,categories,children}){
 const [sources,publish]=useState({});
 const [category,setCategory]=useState('ALL');
 const [status,setStatus]=useState('UNAPPROVED');
 const t=approvalWorkflowText[languageCode]||approvalWorkflowText.en;
 const personal=personalWorkspaceText[languageCode]||personalWorkspaceText.en;
 const [label,all]=words[languageCode]||words.en;
 const visible=Object.keys(categories).filter(key=>category==='ALL'||key===category);
 const active=visible.map(key=>sources[key]);
 const loading=active.some(source=>!source||source.loading);
 const items=visible.flatMap(name=>(sources[name]?.items||[]).map(item=>({...item,name})))
  .sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0)||a.name.localeCompare(b.name));
 return <Stack spacing={1.5} data-testid="approval-dashboard">
  <Stack direction="row" gap={1} flexWrap="wrap">
   <DashboardFilter id="approval-category" label={label} value={category} onChange={setCategory}
    options={Object.entries({ALL:all,...categories}).map(([value,label])=>({value,label}))}/>
   <DashboardFilter id="approval-overview-status" label={t.status} value={status} onChange={setStatus}
    options={['UNAPPROVED','APPROVED','REJECTED','ALL'].map(value=>({value,label:value==='ALL'?all:t.overviewStatuses[value]}))}/>
  </Stack>
  <Publish.Provider value={publish}><ApprovalFilter.Provider value={status}>{children}</ApprovalFilter.Provider></Publish.Provider>
  {visible.map(name=><React.Fragment key={name}>{sources[name]?.controls&&<Box><Typography variant="caption">{categories[name]}</Typography>{sources[name].controls}</Box>}{sources[name]?.error}</React.Fragment>)}
  {loading&&<CircularProgress size={22}/>}
  {!loading&&!items.length&&!active.some(source=>source?.error)&&<Typography color="text.secondary">{personal.empty}</Typography>}
  {items.map(item=><Box key={item.name+':'+item.id} data-approval-category={item.name} sx={{borderBottom:1,borderColor:'divider',pb:1.5}}>
   <Typography component="div" variant="caption" color="primary.main" fontWeight={600} sx={{mb:.5}}>
    {[categories[item.name],item.label].filter(Boolean).join(' · ')}
   </Typography>
   {item.content}
  </Box>)}
  {visible.map(name=><React.Fragment key={name}>{sources[name]?.footer}</React.Fragment>)}
 </Stack>;
}
