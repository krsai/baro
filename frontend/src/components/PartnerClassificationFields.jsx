import {keyboardAction} from '../utils/keyboardPolicy.mjs';
import SelectionSummaryRow from './SelectionSummaryRow';
import Autocomplete from './SearchableSelect';
import React,{useEffect,useRef,useState} from 'react';
import {Box,Button,Checkbox,Chip,FormControlLabel,IconButton,Stack,TextField,Tooltip,Typography,createFilterOptions} from '@mui/material';
import Alert from "./AppNotice";
import Close from '@mui/icons-material/Close';
import ViewSidebarOutlined from '@mui/icons-material/ViewSidebarOutlined';
import {createPortal} from 'react-dom';
import {partnerClassificationPanelText} from '../constants/partnerClassificationPanel';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {classificationName,PARTNER_CLASSIFICATION_TEXT} from '../utils/partnerClassification.mjs';

export default function PartnerClassificationFields({partyKind,value,onChange,orgId,enabled=true,disabled=false,languageCode='ko',onReady,inline=false,expandable=false,sidePanelTarget,sidePanelOpen=false,onPanelOpenChange,catalogue,deriveRoles=false,title,onIndustrySelect}){
 const text=PARTNER_CLASSIFICATION_TEXT[languageCode]||PARTNER_CLASSIFICATION_TEXT.en;
 const [options,setOptions]=useState({roles:[],industries:[]}),[error,setError]=useState(false),[loading,setLoading]=useState(true),[reload,setReload]=useState(0);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 const [search,setSearch]=useState(''),panelText=partnerClassificationPanelText[languageCode]||partnerClassificationPanelText.en;
 const readyCallback=useRef(onReady);readyCallback.current=onReady;
 useEffect(()=>{
  if(catalogue){setOptions(catalogue);setLoading(false);(setNoticeErrorCause(null), setError(false));readyCallback.current?.(true);return;}
  if(!enabled||!orgId)return;
  let alive=true;setLoading(true);(setNoticeErrorCause(null), setError(false));readyCallback.current?.(false);
  requestJSON('/partner-classifications/options'+buildQueryString({orgId}),{skipCache:true}).then(data=>{
   if(!alive)return;setOptions(data);readyCallback.current?.(true);
  }).catch((noticeFailure)=>{if(alive)(setNoticeErrorCause(noticeFailure), setError(true));}).finally(()=>{if(alive)setLoading(false);});
  return()=>{alive=false;};
 },[orgId,enabled,reload,catalogue]);
 const industries=[...options.industries,...(value?.industries||[]).filter(row=>!options.industries.some(option=>option.id===row.id))].filter(row=>row.code!=='GENERAL'&&(row.code!=='GENERAL_CORPORATE_CUSTOMER'||partyKind!=='INDIVIDUAL'||value.industryIds.includes(row.id)));
 const roles=options.roles;
 const name=row=>classificationName(row,languageCode);
 const filterOptions=createFilterOptions({stringify:row=>[row.code,row.nameEn,row.nameKo,row.nameVi].join(' ')});
 const change=(roleIds,industryIds)=>onChange({...value,roleIds,industryIds,industries:industries.filter(row=>industryIds.includes(row.id))});
 const toggleIndustry=row=>{const ids=value.industryIds.includes(row.id)?value.industryIds.filter(id=>id!==row.id):[...value.industryIds,row.id];change([...new Set(industries.filter(item=>ids.includes(item.id)).map(item=>item.partnerRoleId))],ids);if(!value.industryIds.includes(row.id))onIndustrySelect?.(row.id);};
 if(expandable){
  const matches=filterOptions(industries.map(row=>({...row,nameEn:[row.nameEn,roles.find(role=>role.id===row.partnerRoleId)?.nameEn].join(' '),nameKo:[row.nameKo,roles.find(role=>role.id===row.partnerRoleId)?.nameKo].join(' '),nameVi:[row.nameVi,roles.find(role=>role.id===row.partnerRoleId)?.nameVi].join(' ')})),{inputValue:search,getOptionLabel:name});
  const visible=roles.filter(role=>role.code!=='LOGISTICS_CUSTOMER'||industries.some(row=>row.partnerRoleId===role.id)).filter(role=>!search||filterOptions([role],{inputValue:search,getOptionLabel:name}).length||matches.some(row=>row.partnerRoleId===role.id));
  return <Stack spacing={1}>
   {error&&<Alert cause={noticeErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{text.retry}</Button>}>{text.loadError}</Alert>}
   <SelectionSummaryRow title={title||text.industry} action={<Button size="small" startIcon={<ViewSidebarOutlined/>} disabled={disabled||loading||error} aria-label={panelText.select} aria-expanded={sidePanelOpen} onClick={()=>{setSearch('');onPanelOpenChange(!sidePanelOpen);}}>{panelText.select}</Button>}>
    {industries.filter(row=>value.industryIds.includes(row.id)).map(row=><Tooltip key={row.id} title={name(roles.find(role=>role.id===row.partnerRoleId))}><Chip size="small" label={name(row)} onDelete={disabled?undefined:()=>toggleIndustry(row)}/></Tooltip>)}
    {!value.industryIds.length&&<Typography variant="body2" color="text.secondary">—</Typography>}
   </SelectionSummaryRow>
   {sidePanelTarget&&createPortal(<Box component="aside" aria-label={panelText.select} onKeyDown={event=>{if(keyboardAction(event,'lookup')==='dismiss'){event.stopPropagation();onPanelOpenChange(false);}}} sx={{border:1,borderColor:'divider',borderRadius:2,minWidth:0,display:'flex',flexDirection:'column',maxHeight:{xs:'60dvh',md:'70dvh'},position:{md:'sticky'},top:0}}>
    <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{p:1,borderBottom:1,borderColor:'divider'}}><Typography variant="subtitle2">{panelText.select}</Typography><IconButton aria-label={panelText.close} onClick={()=>onPanelOpenChange(false)}><Close fontSize="small"/></IconButton></Stack>
    <Box sx={{p:1}}><TextField fullWidth size="small" label={panelText.search} value={search} onChange={event=>setSearch(event.target.value)}/></Box>
    <Box sx={{overflowY:'auto',minHeight:0}}>{visible.map(role=><Box key={role.id} sx={{borderTop:1,borderColor:'divider'}}>
     <Typography variant="subtitle2" sx={{px:2,py:1.25,bgcolor:'grey.50'}}>{name(role)}</Typography>
     {industries.filter(row=>row.partnerRoleId===role.id&&(!search||matches.some(item=>item.id===row.id))).map(row=><FormControlLabel key={row.id} sx={{display:'flex',m:0,pl:3,pr:1,'& .MuiFormControlLabel-label':{overflowWrap:'anywhere'}}} control={<Checkbox checked={value.industryIds.includes(row.id)} disabled={disabled} onChange={()=>toggleIndustry(row)}/>} label={name(row)}/>)}
    </Box>)}{!visible.length&&<Typography sx={{p:2}}>{panelText.noResults}</Typography>}</Box>
   </Box>,sidePanelTarget)}
  </Stack>;
 }
 return <Stack spacing={2}>
  {error&&<Alert cause={noticeErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(n=>n+1)}>{text.retry}</Button>}>{text.loadError}</Alert>}
  <Box data-testid={inline?'classification-inline':undefined} sx={{display:'grid',gridTemplateColumns:inline?{xs:'minmax(0,1fr)',sm:'repeat(2,minmax(0,1fr))'}:'minmax(0,1fr)',gap:2,alignItems:'start'}}>
  <Autocomplete hideCode multiple disableCloseOnSelect options={roles} value={roles.filter(row=>value?.roleIds?.includes(row.id))} disabled={disabled||loading||error||deriveRoles} loading={loading} getOptionLabel={name} isOptionEqualToValue={(row,selected)=>row.id===selected.id} filterOptions={filterOptions}
   getOptionDisabled={row=>!industries.some(industry=>industry.partnerRoleId===row.id)}
   onChange={(_,selected)=>{const roleIds=selected.map(row=>row.id);change(roleIds,(value?.industryIds||[]).filter(id=>industries.some(row=>row.id===id&&roleIds.includes(row.partnerRoleId))));}}
   renderOption={(props,row,{selected})=>{const {key,...rest}=props;return <li key={key} {...rest}><Checkbox checked={selected}/>{name(row)}</li>;}}
   renderInput={params=><TextField {...params} required size="small" label={text.category}/>}/>
  <Autocomplete hideCode multiple disableCloseOnSelect options={industries.filter(row=>deriveRoles||value?.roleIds?.includes(row.partnerRoleId))} value={industries.filter(row=>value?.industryIds?.includes(row.id))} disabled={disabled||loading||error} getOptionLabel={name} isOptionEqualToValue={(row,selected)=>row.id===selected.id} filterOptions={filterOptions}
   getOptionDisabled={row=>deriveRoles&&row.isActive===false&&!value.industryIds.includes(row.id)} onChange={(_,selected)=>change(deriveRoles?[...new Set(selected.map(row=>row.partnerRoleId))]:value.roleIds,selected.map(row=>row.id))}
   renderOption={(props,row,{selected})=>{const {key,...rest}=props;return <li key={key} {...rest}><Checkbox checked={selected}/>{name(row)}</li>;}}
   renderInput={params=><TextField {...params} required size="small" label={text.industry}/>}/></Box>
 </Stack>;
}
