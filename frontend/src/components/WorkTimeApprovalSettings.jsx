import {approvalDefaultsText} from '../constants/approvalDefaults';
import ApprovalRoleGradeStages from './ApprovalRoleGradeStages';
import ApprovalDrafterFields from './ApprovalDrafterFields';
import {policyDrafterRoles,policyDrafterScope,rolesForDrafterScope} from '../utils/approvalPolicyDrafter.mjs';
import React from 'react';
import {Box,Button,Checkbox,IconButton,MenuItem,Paper,Stack,TextField,Typography} from '@mui/material';

import Add from '@mui/icons-material/Add';
import ArrowForward from '@mui/icons-material/ArrowForward';
import Close from '@mui/icons-material/Close';
import DragIndicator from '@mui/icons-material/DragIndicator';
import {DragDropContext,Draggable,Droppable} from '@hello-pangea/dnd';
import {approvalPolicyNodeSx,approvalPolicyConnectorSx,approvalPolicyColumns} from './approvalPolicyLayout';
import {approvalBandText} from '../constants/approvalBands';
import ApprovalPersonSelect from './ApprovalPersonSelect';
import {workTimeText} from '../constants/workTime';

export default function WorkTimeApprovalSettings({form,managers=[],onChange,disabled,languageCode,showProxy=true,roleGradeStages,grades=[],onStagesChange}){
 const t=workTimeText[languageCode]||workTimeText.en;
 const b=approvalBandText[languageCode]||approvalBandText.en;
 const allowed=policyDrafterRoles(showProxy),drafterScope=policyDrafterScope(form,allowed);
 const effectiveRoles=key=>[...new Set(['ADMIN',...(form[key]||[])])];
 const permissionOptions=key=>key==='drafterRoles'&&showProxy?['ADMIN','OPERATOR','ACCOUNTANT','WORKER']:['ADMIN','OPERATOR','ACCOUNTANT'];
 const selectPermissions=(key,value)=>{const selected=typeof value==='string'?value.split(','):value;onChange({[key]:['ADMIN',...permissionOptions(key).filter(role=>role!=='ADMIN'&&selected.includes(role))]});};
 const permissionSelect=(key,label)=> <TextField data-work-time-permissions={key==='drafterRoles'?true:undefined} data-work-time-proxy={key==='proxyRoles'?true:undefined} fullWidth select size="small" label={label} value={effectiveRoles(key)} disabled={disabled} onChange={event=>selectPermissions(key,event.target.value)} slotProps={{select:{multiple:true,renderValue:selected=>selected.map(role=>t[role]).join(', '),inputProps:{'aria-label':key==='drafterRoles'?t.draftRoles:t.proxyRoles}}}}>{permissionOptions(key).map(role=><MenuItem key={role} value={role} disabled={role==='ADMIN'}><Checkbox size="small" checked={effectiveRoles(key).includes(role)} disabled={role==='ADMIN'}/>{t[role]}</MenuItem>)}</TextField>;
 const stageCount=roleGradeStages?roleGradeStages.length:form.approverIds.length;
 const add=position=>{if(roleGradeStages){const stages=[...roleGradeStages];stages.splice(position,0,{role:'ACCOUNTANT',gradeId:null,gradeMatch:'ANY'});onStagesChange(stages);return;}const approverIds=[...form.approverIds];approverIds.splice(position,0,null);onChange({approverIds});};
 const reorder=({source,destination})=>{if(disabled||!destination||source.index===destination.index)return;const approverIds=[...form.approverIds],moved=approverIds.splice(source.index,1)[0];approverIds.splice(destination.index,0,moved);onChange({approverIds});};
 return <Stack spacing={2} data-testid="work-time-approval-settings">
  <Paper variant="outlined" sx={{borderRadius:2,overflowX:'auto',minWidth:0}}><Box sx={{minWidth:{xs:620,md:0}}}>
   <Box sx={{display:'grid',gridTemplateColumns:approvalPolicyColumns,bgcolor:'action.hover',borderBottom:1,borderColor:'divider'}}><Typography variant="caption" fontWeight={600} sx={{pl:4,py:1.5}}>{b.condition}</Typography><Stack direction="row" alignItems="center" justifyContent="space-between" sx={{px:1.5,py:.5}}><Typography variant="subtitle2">{b.line}</Typography><Button startIcon={<Add/>} sx={{whiteSpace:'nowrap'}} onClick={()=>add(stageCount)} disabled={disabled||stageCount>=10}>{t.add}</Button></Stack></Box>
   <Box sx={{display:'grid',gridTemplateColumns:approvalPolicyColumns}}>
    <Box data-work-time-condition sx={{px:4,py:.75,borderRight:1,borderColor:'divider',display:'flex',alignItems:'center',minWidth:0}}><Paper variant="outlined" sx={{width:'100%',minHeight:70,p:1,display:'flex',alignItems:'center'}}><Typography variant="body2">{b.noAmountCondition}</Typography></Paper></Box>
    <Stack direction="row" alignItems="center" sx={{px:1,py:.75,minWidth:0,overflowX:'auto'}}>
     {stageCount===0&&<Typography variant="body2" color="text.secondary" sx={{px:1}}>{(approvalDefaultsText[languageCode]||approvalDefaultsText.en).noApproval}</Typography>}
     <Paper variant="outlined" sx={approvalPolicyNodeSx}><Stack spacing={.25}><Typography variant="caption" color="text.secondary" sx={{height:18}}>{b.drafter}</Typography><ApprovalDrafterFields value={drafterScope} grades={grades} roles={['OPERATOR','ACCOUNTANT','ADMIN',...(showProxy?['WORKER']:[])]} legacyRoles={form.drafterRoles||[]} allowGradeRange languageCode={languageCode} disabled={disabled} onChange={scope=>onChange({drafterScope:scope,drafterRoles:rolesForDrafterScope(scope,allowed)})}/></Stack></Paper>
     {roleGradeStages?<ApprovalRoleGradeStages stages={roleGradeStages} grades={grades} onChange={onStagesChange} disabled={disabled} languageCode={languageCode}/>:(<DragDropContext onDragEnd={reorder}><Droppable droppableId="work-time-approvers" direction="horizontal">{provided=><Stack ref={provided.innerRef} {...provided.droppableProps} direction="row" sx={{flexShrink:0}}>{form.approverIds.map((id,index)=><Draggable key={id||'empty-'+index} draggableId={'work-time-approver-'+(id||'empty-'+index)} index={index} isDragDisabled={disabled}>{drag=><Stack ref={drag.innerRef} {...drag.draggableProps} direction="row" alignItems="center" sx={{flexShrink:0}}><Box sx={approvalPolicyConnectorSx}><ArrowForward sx={{fontSize:16,color:'text.disabled'}}/><IconButton size="small" aria-label={b.addMiddle} disabled={disabled||stageCount>=10} color="primary" sx={{position:'absolute',top:44,p:.25}} onClick={()=>add(index)}><Add sx={{fontSize:16}}/></IconButton></Box><Paper variant="outlined" data-work-time-stage={index} data-stage-final={index===form.approverIds.length-1?'true':undefined} sx={approvalPolicyNodeSx}><Stack spacing={.25}><Stack direction="row" alignItems="center" spacing={.5} sx={{height:18}}><Box {...drag.dragHandleProps} data-work-time-stage-handle={index} aria-label={`${b.reorderStage} ${index+1}`} sx={{display:'flex',color:'text.disabled',touchAction:'none'}}><DragIndicator sx={{fontSize:15}}/></Box><Typography variant="caption" color="text.secondary" sx={{flex:1}}>{index===form.approverIds.length-1?b.final:`${b.middle} ${index+1}`}</Typography><IconButton size="small" aria-label={t.remove} onClick={()=>onChange({approverIds:form.approverIds.filter((_,i)=>i!==index)})} disabled={disabled} sx={{p:.25}}><Close sx={{fontSize:16}}/></IconButton></Stack><ApprovalPersonSelect languageCode={languageCode} fullWidth textFieldProps={{placeholder:t.manager,inputProps:{'aria-label':t.manager+' '+(index+1)}}} options={managers} value={managers.find(person=>person.id===id)||null} getOptionLabel={person=>person.name} isOptionEqualToValue={(a,b)=>a.id===b.id} getOptionDisabled={person=>form.approverIds.includes(person.id)&&person.id!==id} onChange={(_,person)=>onChange({approverIds:form.approverIds.map((value,i)=>i===index?person?.id||null:value)})} disabled={disabled}/></Stack></Paper></Stack>}</Draggable>)}{provided.placeholder}</Stack>}</Droppable></DragDropContext>)}
    </Stack>
   </Box>
  </Box></Paper>
  {showProxy&&<Box sx={{width:{xs:'100%',sm:320},pt:1}}>{permissionSelect('proxyRoles',t.proxyRoles)}</Box>}

 </Stack>;
}
