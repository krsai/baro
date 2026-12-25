import {formatNumericValue} from '../utils/numericPresentation.mjs';
import {RecordPreviewRow} from './RecordInteraction';
import Dialog from './AppDialog';
import AnalysisNumberField from './AnalysisNumberField';
import React,{useEffect,useState} from 'react';
import {Button,CircularProgress,DialogActions,DialogContent,DialogTitle,MenuItem,Radio,Stack,Tab,Table,TableBody,TableCell,TableContainer,TableHead,TableRow,Tabs,TextField,Typography,Stepper,Step,StepLabel,Box} from '@mui/material';
import Alert from "./AppNotice";
import {revenueFlowText} from '../constants/revenueFlow';
import {revenueSelectionText} from '../constants/revenueSelection';
import {orderProfitText} from '../constants/orderProfit';
import {requestJSON,buildQueryString} from '../utils/apiClient';
import {formatCurrency} from '../utils/currencyFormat';
export default function RevenueTargetPicker({open,onClose,onSelect,orders,orderStyles=[],orgId,languageCode,selection,onTargetChange,flowSteps=[]}){
 const t=revenueSelectionText[languageCode]||revenueSelectionText.en,o=orderProfitText[languageCode]||orderProfitText.en;
 const f=revenueFlowText[languageCode]||revenueFlowText.en;
 const [step,setStep]=useState(0);
 const [mode,setMode]=useState('ORDER'),[search,setSearch]=useState(''),[order,setOrder]=useState(null),[style,setStyle]=useState(null),[quantity,setQuantity]=useState(''),[gender,setGender]=useState(''),[styles,setStyles]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(false),[reload,setReload]=useState(0);
 const [noticeErrorCause,setNoticeErrorCause]=useState(null);
 useEffect(()=>{if(open){setStep(0);setMode(selection?.mode||'ORDER');setOrder(orders.find(row=>row.id===selection?.orderId)||null);setStyle(selection?.style||null);setQuantity(selection?.quantity??'');setGender(selection?.gender||'');setSearch('');}},[open]);
 useEffect(()=>{
  if(!open||mode!=='STYLE')return;let live=true;const controller=new AbortController();setBusy(true);(setNoticeErrorCause(null), setError(false));
  const timer=setTimeout(()=>requestJSON('/revenue-analysis/styles'+buildQueryString({orgId,search}),{skipCache:true,signal:controller.signal}).then(value=>{if(live)setStyles(value.styles);}).catch(failure=>{if(live&&failure.name!=='AbortError')(setNoticeErrorCause(failure), setError(true));}).finally(()=>{if(live)setBusy(false);}),180);
  return()=>{live=false;clearTimeout(timer);controller.abort();};
 },[open,mode,orgId,search,reload]);
 const filtered=orders.filter(row=>`${row.orderNumber} ${row.customer}`.toLowerCase().includes(search.toLowerCase())),valid=Number.isSafeInteger(Number(quantity))&&Number(quantity)>0&&Number(quantity)<=1000000000;
 const choose=()=>{if(mode==='ORDER'&&order)onSelect({mode,orderId:order.id});else if(mode==='STYLE'&&style&&valid)onSelect({mode,style,quantity:Number(quantity),gender:gender||null});};
 return <Dialog resultLayout="list" open={open} onClose={onClose} fullWidth maxWidth="md" fullScreen={false} sx={{'& .MuiDialog-paper':{m:{xs:1.5,sm:4},width:{xs:'calc(100% - 24px)',sm:'100%'},maxHeight:{xs:'calc(100% - 24px)',sm:'calc(100% - 64px)'}}}}>
  <DialogTitle>{flowSteps.length?f.input:t.title}</DialogTitle><DialogContent dividers><Stack spacing={2}>
   {flowSteps.length>0&&<Stepper activeStep={step} alternativeLabel sx={{'& .MuiStepLabel-label':{fontSize: 'var(--ui-body-font-size)'}}}>{f.steps.slice(0,flowSteps.length+1).map(label=><Step key={label}><StepLabel>{label}</StepLabel></Step>)}</Stepper>}
   {step>0&&<Typography variant="subtitle2">{mode==='ORDER'?order?.orderNumber:style?.code}{mode==='STYLE'?' / '+Number(quantity).toLocaleString('en-US'):''}</Typography>}
   <Box hidden={step!==0}><Stack spacing={2}>
   <Tabs value={mode} onChange={(_,value)=>{setMode(value);setSearch('');}} variant="fullWidth"><Tab value="ORDER" label={t.orders}/><Tab value="STYLE" label={t.styles}/></Tabs>
   <TextField size="small" fullWidth label={t.search} value={search} onChange={event=>setSearch(event.target.value)}/>

   {error&&<Alert cause={noticeErrorCause} languageCode={languageCode} severity="error" action={<Button onClick={()=>setReload(value=>value+1)}>{t.retry}</Button>}>{t.error}</Alert>}
   {busy&&<CircularProgress size={24}/>}
   <TableContainer sx={{maxHeight:420}}><Table data-table-kind="lookup" size="small" stickyHeader><TableHead><TableRow>{['',mode==='ORDER'?o.order:o.style,o.customer,mode==='ORDER'?o.quantity:o.style,mode==='ORDER'?o.sales:''].map((header,index)=><TableCell key={index} align={index>=3?'right':'left'}>{header}</TableCell>)}</TableRow></TableHead><TableBody>
    {mode==='ORDER'?filtered.map(row=><RecordPreviewRow interactionRole="preview" key={row.id} hover selected={order?.id===row.id} onPreview={()=>setOrder(row)} sx={{cursor:'pointer'}} data-order-option={row.id}><TableCell><Radio checked={order?.id===row.id} onChange={()=>setOrder(row)} inputProps={{'aria-label':row.orderNumber}}/></TableCell><TableCell><Typography fontWeight={600}>{row.orderNumber}</Typography><Typography variant="caption">{formatNumericValue(row.styleCount)} {o.styles}</Typography></TableCell><TableCell>{row.customer}</TableCell><TableCell align="right">{row.quantity.toLocaleString('en-US')}</TableCell><TableCell align="right">{row.salesAmount==null?'—':formatCurrency(row.salesAmount,{currencyCode:row.currency,languageCode})}</TableCell></RecordPreviewRow>):styles.map(row=><RecordPreviewRow interactionRole="preview" key={row.id} hover selected={style?.id===row.id} onPreview={()=>setStyle(row)} sx={{cursor:'pointer'}} data-style-option={row.id}><TableCell><Radio checked={style?.id===row.id} onChange={()=>setStyle(row)} inputProps={{'aria-label':row.code}}/></TableCell><TableCell><Typography fontWeight={600}>{row.code}</Typography></TableCell><TableCell>{row.customer}</TableCell><TableCell colSpan={2}>{row.name}</TableCell></RecordPreviewRow>)}
   </TableBody></Table></TableContainer>
   {!busy&&(mode==='ORDER'?!filtered.length:!styles.length)&&<Typography color="text.secondary">{t.empty}</Typography>}
   {mode==='ORDER'&&order&&orderStyles.some(row=>row.orderId===order.id)&&<Stack spacing={.5}><Typography variant="subtitle2">{order.orderNumber}</Typography>{orderStyles.filter(row=>row.orderId===order.id).map(row=><Stack key={row.styleId} direction="row" justifyContent="space-between" spacing={2}><Typography variant="body2">{row.styleCode}</Typography><Typography variant="body2">{row.quantity.toLocaleString('en-US')} · {row.salesAmount==null?'—':formatCurrency(row.salesAmount,{currencyCode:row.currency,languageCode})}</Typography></Stack>)}</Stack>}
   {mode==='STYLE'&&<Stack spacing={1}><Typography variant="subtitle2">{style?`${style.code} · ${style.name}`:t.quantityHint}</Typography><Stack direction={{xs:'column',sm:'row'}} spacing={2}><AnalysisNumberField size="small" label={t.quantity} value={quantity} onValueChange={setQuantity} precision={0}/><TextField select id="revenue-style-gender" size="small" label={t.gender} value={gender} onChange={event=>setGender(event.target.value)} sx={{minWidth:180}} slotProps={{select:{displayEmpty:true},inputLabel:{shrink:true}}}>{[['',t.unspecified],['M',t.male],['W',t.female],['U',t.unisex]].map(([value,label])=><MenuItem key={value} value={value}>{label}</MenuItem>)}</TextField></Stack></Stack>}
  </Stack></Box>{flowSteps.map((content,index)=><Box key={index} hidden={step!==index+1}>{content}</Box>)}
  </Stack></DialogContent><DialogActions><Button disabled={step===0} onClick={()=>setStep(value=>value-1)}>{f.back}</Button><Button variant="contained" disabled={mode==='ORDER'?!order:!style||!valid||busy} onClick={()=>{if(step<flowSteps.length){if(step===0)onTargetChange?.(mode==='ORDER'?{mode,orderId:order.id}:{mode,style,quantity:Number(quantity),gender:gender||null});setStep(value=>value+1);}else choose();}}>{flowSteps.length?(step<flowSteps.length?f.next:f.run):t.apply}</Button></DialogActions>
 </Dialog>;
}
