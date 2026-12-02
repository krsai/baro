import Dialog from './AppDialog';
import React, { useCallback, useId, useState } from 'react';
import {Box,DialogTitle,Tab,Tabs} from '@mui/material';
import { managementTargetText } from '../constants/managementTargets';
import useUnsavedChanges from '../hooks/useUnsavedChanges';
import ManagementTargetSettings from './ManagementTargetSettings';
import PageSettingsButton from './PageSettingsButton';
import { usePageDialogs } from './PageDialogProvider';

function TargetPanel({kind,onStateChange,...props}){
  const report=useCallback(value=>onStateChange(kind,value),[kind,onStateChange]);
  return <ManagementTargetSettings {...props} kind={kind} onStateChange={report}/>;
}

export default function ManagementTargetSettingsButton({ orgId, languageCode = 'en', kind, kinds }) {
  const text = managementTargetText[languageCode] || managementTargetText.en;
  const titleId = useId();
  const dialogs = usePageDialogs();
  const [open, setOpen] = useState(false);
  const options=kinds||[kind],combined=options.length>1;
  const [active,setActive]=useState(options[0]);
  const [visited,setVisited]=useState([options[0]]);
  const [states,setStates]=useState({});
  const report=useCallback((target,value)=>setStates(current=>({...current,[target]:value})),[]);
  const state={dirty:Object.values(states).some(value=>value.dirty),locked:Object.values(states).some(value=>value.locked)};
  const title=combined?text.targets:text[kind];

  useUnsavedChanges(open && state.dirty);

  const close = async () => {
    if (state.locked) return;
    if (state.dirty && !await dialogs.confirm(text.discard, { purpose: 'discard' })) return;
    setOpen(false);
    setStates({});
  };

  return <>
    <PageSettingsButton label={title} disabled={!orgId} onClick={() => {setActive(options[0]);setVisited([options[0]]);setStates({});setOpen(true);}} />
    <Dialog open={open} onClose={close} fullWidth maxWidth="md" aria-labelledby={titleId}>
      <DialogTitle id={titleId}>{title}</DialogTitle>
      {combined&&<Tabs value={active} onChange={(_,value)=>{if(state.locked)return;setActive(value);setVisited(current=>current.includes(value)?current:[...current,value]);}} variant="fullWidth" aria-label={title}>
        {options.map(target=><Tab key={target} value={target} label={text[target+'Tab']} disabled={state.locked} id={`${titleId}-${target}-tab`} aria-controls={`${titleId}-${target}-panel`}/>)}
      </Tabs>}
      {open && <Box sx={{ overflowY: 'auto' }}>
        {options.filter(target=>visited.includes(target)).map(target=><Box key={target} hidden={active!==target} role={combined?'tabpanel':undefined} id={`${titleId}-${target}-panel`} aria-labelledby={combined?`${titleId}-${target}-tab`:undefined}><TargetPanel
          embedded
          open
          kind={target}
          orgId={orgId}
          languageCode={languageCode}
          onStateChange={report}
        /></Box>)}
      </Box>}
    </Dialog>
  </>;
}
