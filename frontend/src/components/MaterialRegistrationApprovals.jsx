import {ApprovalSource,ApprovalFilter} from './ApprovalFeed';
import React,{useEffect,useRef,useState} from 'react';
import {Button,DialogActions,DialogContent,Stack,TextField,Typography} from '@mui/material';
import AppDialogTitle from './AppDialogTitle';
import AppDialog from './AppDialog';
import AppNotice from './AppNotice';
import ApprovalStageFlow from './ApprovalStageFlow';
import MaterialItemDialog from './MaterialItemDialog';
import {materialRegistrationText} from '../constants/materialRegistration';
import {materialItemName,materialUnitLabel} from '../constants/materialItems';
import {buildQueryString,requestJSON} from '../utils/apiClient';
import {isDefinitiveRequestError} from '../utils/requestFailure.mjs';
import {emitWorkspaceDataChanged} from '../utils/workspaceDataEvents';
import useWorkspaceRefreshOnEvent from '../hooks/useWorkspaceRefreshOnEvent';
import useUnsavedChanges from '../hooks/useUnsavedChanges';

const path='/material-items/registration-requests';
const topics=['material-approvals','inventory-movements'];
function description(payload,lang){
  const {base,owner,color,unit}=payload.snapshot;
  return [base?.code,materialItemName(base?.baseSnapshot||base,lang),owner?.name,payload.typeText,
    color?.code,materialItemName(color,lang),materialUnitLabel(unit,payload,lang)||unit?.code].filter(Boolean).join(' · ');
}

export default function MaterialRegistrationApprovals({orgId,languageCode,emptyLabel}){
  const t=materialRegistrationText[languageCode]||materialRegistrationText.en;
  const [rows,setRows]=useState(null),[error,setError]=useState(false),[revision,reload]=React.useReducer(n=>n+1,0);
  const [selected,select]=useState(null);
  useWorkspaceRefreshOnEvent({orgId,topics,isBlocked:!!selected,onRefresh:reload});
  useEffect(()=>{
    const controller=new AbortController();
    setError(false);
    requestJSON(path+buildQueryString({orgId,view:'personal'}),{skipCache:true,signal:controller.signal})
      .then(value=>{if(!controller.signal.aborted)setRows(value);})
      .catch(()=>{if(!controller.signal.aborted)setError(true);});
    return ()=>controller.abort();
  },[orgId,revision]);
  const status=React.useContext(ApprovalFilter);
  return <>
    <ApprovalSource name="material" loading={!rows&&!error}
     error={error&&<AppNotice severity="error" action={<Button onClick={reload}>{t.retry}</Button>}>{t.failed}</AppNotice>}
     items={error||!['UNAPPROVED','ALL'].includes(status)?[]:(rows||[]).map(row=>({
      id:row.id,date:row.createdAt,label:row.drafterName,
      content:<Stack direction="row" alignItems="center" spacing={2}>
       <Typography sx={{flex:1}}>{description(row.payload,languageCode)}</Typography>
       <Button onClick={()=>select(row)}>{t.review}</Button>
      </Stack>
     }))}/>
    {selected&&<Review {...{orgId,languageCode,t}} row={selected} close={()=>{select(null);reload();}}/>}
  </>;
}

function Review({orgId,languageCode,t,row,close}){
  const [reason,setReason]=useState(''),[typeText,setType]=useState(row.payload.typeText||'');
  const [existing,setExisting]=useState(null),[picking,setPicking]=useState(false);
  const [busy,setBusy]=useState(false),[retry,setRetry]=useState(null),[error,setError]=useState(false);
  const running=useRef(false),live=useRef(true);
  useEffect(()=>{live.current=true;return()=>{live.current=false;};},[]);
  const locked=busy||!!retry;
  useUnsavedChanges(locked||!!reason||!!existing||typeText!==(row.payload.typeText||''));
  const next=row.steps.find(step=>!step.decision);
  const final=next&&!row.steps.some(step=>step.position>next.position);
  const decide=async action=>{
    if(running.current)return;
    const body=retry||{action,revision:row.revision,reason,typeText,
      ...(action==='EXISTING'?{variantId:existing.id,variantRevision:existing.revision}:{})};
    running.current=true;setBusy(true);setError(false);
    try{
      await requestJSON(path+'/'+encodeURIComponent(row.id)+'/decision'+buildQueryString({orgId}),{method:'POST',body:JSON.stringify(body)});
      if(!live.current)return;
      emitWorkspaceDataChanged({orgId,topics:[...topics,'inventory-stock']});
      close();
    }catch(e){
      if(live.current){setRetry(isDefinitiveRequestError(e)?null:body);setError(true);}
    }finally{running.current=false;if(live.current)setBusy(false);}
  };
  return <AppDialog open disableEscapeKeyDown={locked} onClose={()=>{if(!locked)close();}} fullWidth maxWidth="md">
    <AppDialogTitle languageCode={languageCode} closeDisabled={locked} onClose={close}>{t.requests}</AppDialogTitle>
    <DialogContent><Stack spacing={2}>
      <Typography>{t.drafter} · {row.drafterName} · {row.createdAt?.slice(0,10)}</Typography>
      <Typography>{description(row.payload,languageCode)}</Typography>
      {row.policy?.requestReason&&<Typography>{row.policy.requestReason}</Typography>}
      <ApprovalStageFlow readOnly languageCode={languageCode} drafter={{name:row.drafterName}}
        stages={row.steps.map(step=>({...step.stage,key:String(step.position),status:step.decision?'approved':step===next?'pending':'waiting',reason:step.decision?.reason}))}/>
      {row.steps.map(step=>step.decision?.reason&&<Typography key={step.position}>{step.stage.name} · {step.decision.reason}</Typography>)}
      {row.canDecide&&<>
        {final&&<>
          <TextField label={t.name} value={typeText} disabled={locked||!!existing} onChange={e=>setType(e.target.value)} inputProps={{maxLength:100}}/>
          <Button disabled={locked} onClick={()=>setPicking(true)}>{t.similar}</Button>
          {existing&&<Typography>{description({snapshot:{base:existing.baseSnapshot,...existing.attributes,unit:existing.unit},typeText:materialItemName(existing.attributes.type,languageCode),...existing.attributes},languageCode)}
            <Button disabled={locked} onClick={()=>setExisting(null)}>{t.cancel}</Button></Typography>}
          {picking&&<MaterialItemDialog orgId={orgId} baseId={row.baseId} codes={[{baseId:row.baseId,base:row.payload.snapshot.base}]}
            languageCode={languageCode} canRegister={false} onClose={()=>setPicking(false)} onSelect={variant=>{setExisting(variant);setPicking(false);}}/>}
        </>}
        <TextField multiline minRows={2} label={t.reason} value={reason} disabled={locked} onChange={e=>setReason(e.target.value)} inputProps={{maxLength:2000}}/>
      </>}
      {error&&<AppNotice severity="error">{t.failed}</AppNotice>}
    </Stack></DialogContent>
    {row.canDecide&&<DialogActions>
      {retry?<Button disabled={busy} onClick={()=>decide(retry.action)}>{t.retry}</Button>:<>
        <Button disabled={busy||!reason.trim()} onClick={()=>decide('REJECT')}>{t.reject}</Button>
        <Button variant="contained" disabled={busy} onClick={()=>decide(existing?'EXISTING':'APPROVE')}>{existing?t.existing:final?t.approve:t.APPROVED}</Button>
      </>}
    </DialogActions>}
  </AppDialog>;
}
