import {voyageText} from '../constants/shippingVoyage.mjs';
import React from 'react';
import AppDialog from './AppDialog';
import AppDialogTitle from './AppDialogTitle';
import ShippingBillFile from './ShippingBillFile';
import OriginalIcon from '@mui/icons-material/DescriptionOutlined';
import {Box,Button,DialogContent,ToggleButton,ToggleButtonGroup,Stack,Typography,Table,TableBody,TableCell,TableContainer,TableHead,TableRow} from '@mui/material';
import {shippingDocumentReviewText,reviewFailures,reviewQueueText} from '../constants/shippingDocumentReview';
import {shippingDocumentEntryText} from '../constants/shippingDocumentEntry';

import {diffChars} from 'diff';

function reviewSources(row,finding,t){
 const bill=['HOUSE','MASTER'].includes(row.kind)&&!row.snapshot?.targetType;
 const target=row.snapshot?.fallback?t.newRead:bill?t.savedBill:row.snapshot?.targetType==='IMPORT'?t.firstRead:t.documentValue;
 const useTarget=row.snapshot?.fallback?t.useNew:bill?t.useBill:row.snapshot?.targetType==='IMPORT'?t.useFirst:t.useActual;
 switch(finding.source){
  case 'REREAD':return [t.firstRead,t.newRead,t.useFirst,t.useNew];
  case 'FILE':return [t.firstRead,target,t.useFirst,useTarget];
  case 'RELATED':return [t.related,target,t.useRelated,useTarget];
  case 'HOUSES':return [t.houses,target,null,useTarget];
  case 'DOCUMENT':return [t.required,t.registered,null,useTarget];
  default:return [t.transport,target,null,useTarget];
 }
}

function reviewValue(field,value){
 const text=String(value??'');
 return /(^|\.)unit$/.test(field)?text.replace(/^(\s*(?:[\d.,]+\s*)?)(?:PLT|PALLETS?)\.?\s*$/i,'$1PLT'):text;
}

const displaySides=finding=>finding.source==='REREAD'?['actual','expected']:['expected','actual'];

// Codes are positional. A shared substring at another offset is not a match.
function codeParts(values,side){
 const shape=text=>text.replace(/[0-9]/g,'0').replace(/[a-z]/gi,'A');
 const differentFormat=shape(values[0])!==shape(values[1]);
 const parts=[];
 for(let i=0;i<values[side].length;i++){
  const changed=differentFormat||values[0][i].toUpperCase()!==values[1][i].toUpperCase();
  if(parts.at(-1)?.changed===changed)parts.at(-1).count++;
  else parts.push({changed,count:1});
 }
 return parts;
}

function valueStyle(current,selected){
 return {'&&&':{position:'relative',pr:selected?4:1.5,bgcolor:selected?(current?'#dcf7ef':'#e3efff'):current?'#f1fbf8':'background.paper'}};
}

function SelectionCheck({label,current=false}){
 return <Box component="span" role="img" aria-label={label} sx={{position:'absolute',right:12,top:10,color:current?'#08775e':'#165fc8',fontWeight:800}}>✓</Box>;
}

function comparisonCells(finding,sources,headers,choice,t,currentSide,saved){
 const values=displaySides(finding).map(side=>reviewValue(finding.field,finding[side]));
 const positional=values.every(text=>/^[A-Za-z0-9./_-]+$/.test(text))&&
  (values.every(text=>/\d/.test(text))||/^(voyage|number|bill|container|seal)$/.test(finding.field));
 const changes=positional?null:diffChars(...values,{ignoreCase:true,maxEditLength:1500});
 return values.map((value,side)=>{
  const current=side===currentSide;
  const selected=choice===displaySides(finding)[side]||(current&&choice==='keep');
  const parts=positional?codeParts(values,side):changes?.filter(change=>side?!change.removed:!change.added);
  const chars=Array.from(value);
  let offset=0;
  return <TableCell key={side} data-selected={selected||undefined} sx={valueStyle(current,selected)}>
   {selected&&<SelectionCheck label={t.selected} current={current}/>}
   <Typography variant="caption" color="text.secondary" display={{xs:'block',sm:headers[side]===sources[side]?'none':'block'}}>{sources[side]}</Typography>
   {!value?'—':parts?.map((part,index)=>{
    const text=chars.slice(offset,offset+part.count).join('');
    offset+=part.count;
    return part.changed||part.added||part.removed?<Box component="mark" key={index} sx={{
     bgcolor:side?'#ffdfdf':'#fff0b5',color:side?'#941b24':'#694400',fontWeight:700,
     textDecoration:'underline',textUnderlineOffset:'2px',whiteSpace:'pre-wrap'
    }}>{text}</Box>:text;
   })??<mark>{value}</mark>}
   {current&&saved!==undefined&&<Box sx={{mt:.5,color:'#08775e'}}>
    <Typography variant="caption">{t.transport} · {saved}</Typography>
   </Box>}
   {!side&&finding.documents?.length>0&&<Typography variant="caption" display="block" color="text.secondary">{finding.documents.join(', ')}</Typography>}
  </TableCell>;
 });
}

export default function ShippingDocumentReview({jobId,orgId,rows,bills,languageCode,onConfirm,disabled,confirmError,workDirty}){
 const [preview,setPreview]=React.useState(null);
 const [drafts,setDrafts]=React.useState({});
 const t={...(shippingDocumentReviewText[languageCode]||shippingDocumentReviewText.en),houseBill:'HBL'},documentLabel=(shippingDocumentEntryText[languageCode]||shippingDocumentEntryText.en).document;
 const queue=reviewQueueText[languageCode]||reviewQueueText.en;
 const failures=reviewFailures[languageCode]||reviewFailures.en;
 if(!bills.length)return null;
 return <Stack spacing={.5} data-document-reviews>{bills.map(bill=>{
  const row=rows.find(item=>item.billId===bill.id),findings=row?.status==='READY'||row?.stale?row?.result?.findings||[]:[];
  const choices=findings.map((_,i)=>row.choices?.[i]||drafts[row.id]?.[i]||'keep');
  const sources=findings.map(finding=>reviewSources(row,finding,t));
  const headers=[t.reference,t.actual].map((fallback,i)=>sources.length&&sources.every(pair=>pair[i]===sources[0][i])?sources[0][i]:fallback);
  const separateCurrent=findings.some((_,i)=>row.options?.[i]?.expected&&row.options[i].actual);
  const changed=choices.some(side=>side!=='keep'),selected=new Map();
  const conflict=choices.some((side,i)=>{
   if(side==='keep')return false;
   const key=findings[i].field,value=findings[i][side];
   if(selected.has(key)&&selected.get(key)!==value)return true;
   selected.set(key,value);return false;
  });
  const choose=(i,side)=>{if(side)setDrafts(old=>({...old,[row.id]:{...old[row.id],[i]:side}}));};
  const status=!row?t.none:row.stale?t.stale:row.confirmedBy?t.confirmed:row.status==='READY'?(row.result?.checkedCount===0?t.insufficient:findings.length?t.issues+' '+findings.length:t.READY+' · '+t.clear):t[row.status];
  return <Box key={bill.id} data-bill-review={bill.id}>
   <Stack direction="row" alignItems="center" gap={1} flexWrap="wrap">
    <Typography variant="subtitle1" fontWeight={700}>{bill.number} · {status}</Typography>
    {bill.originalId&&<Button size="small" startIcon={<OriginalIcon/>} onClick={()=>setPreview(bill.id)}>{t.viewOriginal}</Button>}
   </Stack>
   {bill.originalId&&preview===bill.id&&<AppDialog open fullWidth maxWidth="lg" onClose={()=>setPreview(null)}>
    <AppDialogTitle languageCode={languageCode} onClose={()=>setPreview(null)}>{bill.number} · {t.viewOriginal}</AppDialogTitle>
    <DialogContent><ShippingBillFile key={bill.originalId} jobId={jobId} orgId={orgId} importId={bill.originalId} languageCode={languageCode}/></DialogContent>
   </AppDialog>}
   {row&&!row.stale&&['PENDING','PROCESSING'].includes(row.status)&&<Typography role="status" variant="body2" color={row.workerOnline===false?'warning.main':'text.secondary'}>
    {row.workerOnline===false?queue.offline:row.status==='PENDING'?queue.queued:queue.working}
   </Typography>}
   {row?.status==='FAILED'&&<Box role="status" sx={{mt:1,p:1.5,borderLeft:3,borderColor:'error.main',bgcolor:'action.hover'}}>
    <Typography variant="body2" fontWeight={600}>
     {Object.hasOwn(failures,row.errorCode)&&row.errorCode!=='retry'?failures[row.errorCode]:failures.BL_REVIEW_FAILED}
    </Typography>
    <Typography variant="body2" color="text.secondary" sx={{mt:.5}}>{failures.retry}</Typography>
   </Box>}
   {row?.confirmedBy&&<Typography variant="body2" color={row.stale?'text.secondary':'success.main'}>
    {t.confirmed} · {row.confirmedName||row.confirmedBy} · {new Date(row.confirmedAt).toLocaleString(languageCode,{timeZone:'Asia/Ho_Chi_Minh'})}
   </Typography>}
   {!!findings.length&&!row.confirmedBy&&!row.stale&&<Typography variant="body2" color="text.secondary">{t.hintApply}</Typography>}
   {findings.length>0&&<TableContainer sx={{mt:1}}>
    <Table data-table-kind="review" data-table-layout="document" size="small" aria-label={bill.number+' · '+t.issues} sx={{
     tableLayout:'fixed',
     '&& td, && th':{height:'auto',verticalAlign:'top',whiteSpace:'pre-wrap',overflowWrap:'anywhere',textOverflow:'clip',px:1.5,py:1.25},
     '& thead th:first-of-type':{width:'16%'},
     '& thead':{display:{xs:'none',sm:'table-header-group'}},
     '& tbody, & tr, & td, & th':{display:{xs:'block',sm:'revert'}}
    }}>
     <TableHead><TableRow><TableCell>{t.field}</TableCell>{separateCurrent&&<TableCell>{t.transport}</TableCell>}<TableCell>{headers[0]}</TableCell><TableCell>{headers[1]}</TableCell></TableRow></TableHead>
     <TableBody>{findings.map((finding,index)=>{
      const option=row.options?.[index];
      const canChoose=Boolean(option?.expected||option?.actual);
      const transport=sources[index][0]===t.transport;
      const saved=reviewValue(finding.field,option?.current)||'—';
      const keep=canChoose&&choices[index]==='keep';
      // With two choices the read-only comparison cell also shows the saved value.
      const currentSide=!canChoose?-1:transport?0:separateCurrent?-1:displaySides(finding).findIndex(side=>!option[side]);
      return <React.Fragment key={index}>
      <TableRow data-review-finding={finding.field}>
       <TableCell component="th" scope="row">
        {t[finding.field]||finding.field}
        {finding.source==='DOCUMENT'&&<Typography variant="caption" display="block" color="text.secondary">{documentLabel}</Typography>}
       </TableCell>
       {separateCurrent&&<TableCell data-selected={keep&&!transport||undefined} sx={valueStyle(canChoose&&!transport,keep&&!transport)}>
        {canChoose&&!transport&&<>
         {keep&&<SelectionCheck label={t.selected} current/>}
         <Typography variant="caption" display={{xs:'block',sm:'none'}}>{t.transport}</Typography>
         {saved}
        </>}
       </TableCell>}
       {comparisonCells(finding,sources[index],headers,choices[index],t,currentSide,transport?undefined:saved)}
      </TableRow>
      <TableRow><TableCell colSpan={separateCurrent?4:3}>
       <Stack direction={{xs:'column',sm:'row'}} gap={1} alignItems={{sm:'center'}} justifyContent="space-between">
        <Box>
         <Typography variant="body2" color="text.secondary">{finding.messages?.[languageCode]||finding.messages?.en}</Typography>
        </Box>
        {row.confirmedBy?<Typography variant="body2" color="success.main">{choices[index]==='keep'?t.keep:sources[index][2+displaySides(finding).indexOf(choices[index])]}</Typography>
         :!row.stale&&(canChoose?
          <ToggleButtonGroup data-focus-next="group" size="small" exclusive disabled={disabled||workDirty} value={choices[index]}
            aria-label={t[finding.field]||finding.field} onChange={(_,side)=>choose(index,side)}
            sx={{maxWidth:'100%',bgcolor:'background.paper','& button':{px:1.5,textTransform:'none'},
             '& button.Mui-selected':{color:choices[index]==='keep'?'#08775e':'#165fc8',bgcolor:choices[index]==='keep'?'#dcf7ef':'#e3efff','&:hover':{bgcolor:choices[index]==='keep'?'#cff1e7':'#d5e7ff'}}}}>
           <ToggleButton value="keep">{t.keep}</ToggleButton>
           {displaySides(finding).map((side,i)=>row.options[index][side]&&<ToggleButton key={side} value={side}>{sources[index][2+i]}</ToggleButton>)}
          </ToggleButtonGroup>:<Typography variant="caption" color="text.secondary">{t.noChoice}</Typography>)}
       </Stack>
      </TableCell></TableRow>
     </React.Fragment>;})}</TableBody>
    </Table>
   </TableContainer>}
   {confirmError&&confirmError.id===row?.id&&<Typography role="alert" color="error">{confirmError.code==='FREIGHT_VOYAGE_MISMATCH'?voyageText(languageCode).mismatch:t.confirmFailed}</Typography>}
   {!!findings.length&&!row.stale&&!row.confirmedBy&&row.status==='READY'&&
    <Box sx={{display:'flex',justifyContent:'flex-end',my:2}}>
     {(workDirty||conflict)&&<Typography role="alert" color="warning.main" sx={{mr:2}}>{workDirty?t.dirtyWork:t.conflictChoice}</Typography>}
     <Button variant="contained" disabled={disabled||workDirty||conflict} onClick={()=>onConfirm(row.id,{version:row.jobVersion,choices})}>{changed?t.apply:t.confirm}</Button>
    </Box>}
  </Box>;
 })}</Stack>;
}
