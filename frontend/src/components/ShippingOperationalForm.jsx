import LocalizedTextField from './LocalizedTextField';
import React from 'react';
import {Box,Button,Stack,Typography} from '@mui/material';
import InvoiceSheet from './InvoiceSheet';
import {formKeys,lineKeys,labelFor,titles} from '../utils/shippingForms.mjs';

const dates=['date','expiry','eta','etd','deliveryDate'];
const long=['shipper','consignee','notify','remarks','pickup','deliveryAddress','description','condition','issuer'];
export default function ShippingOperationalForm({kind,fields,setFields,blocked,t,save}){
 const input=(key,value,change)=><LocalizedTextField key={key} disabled={blocked} size="small" fullWidth
  label={labelFor(kind,key)} value={value??''} required={['number','date','description'].includes(key)}
  multiline={long.includes(key)} minRows={long.includes(key)?2:undefined}
  type={dates.includes(key)?'date':key==='receivedAt'?'time':'text'}
  slotProps={{inputLabel:{shrink:true},htmlInput:{maxLength:key==='number'?120:2000}}}
  sx={{gridColumn:long.includes(key)?{xs:'auto',sm:'span 2'}:'auto'}}
  onChange={e=>change(e.target.value)}/>;
 const grid={display:'grid',gap:2,gridTemplateColumns:{xs:'1fr',sm:'repeat(2,minmax(0,1fr))',md:'repeat(4,minmax(0,1fr))'}};
 const update=patch=>setFields(old=>({...old,...patch}));
 return <InvoiceSheet data-shipping-trade-form={kind} sx={{p:2.5}}>
  <Stack gap={2.5}>
   <Box className="invoice-document-top"><h1 className="invoice-heading">{titles[kind].toUpperCase()}</h1>
    <Button variant="contained" disabled={blocked} onClick={()=>save({sourceMode:'FORM',fields})}>{t.save}</Button>
   </Box>
   <Box sx={grid}>{formKeys(kind).filter(k=>k!=='remarks').map(k=>input(k,fields[k],v=>update({[k]:v})))}</Box>
   {fields.lines.map((line,index)=><Box key={index} sx={{...grid,borderTop:1,borderColor:'divider',pt:2}}>
    <Stack direction="row" justifyContent="space-between" sx={{gridColumn:'1/-1'}}>
     <Typography fontWeight={700}>{t.description} · {index+1}</Typography>
     <Button disabled={blocked||fields.lines.length===1} onClick={()=>update({lines:fields.lines.filter((_,i)=>i!==index)})}>{t.remove}</Button>
    </Stack>
    {lineKeys(kind).map(k=>input(k,line[k],v=>update({lines:fields.lines.map((item,i)=>i===index?{...item,[k]:v}:item)})))}
   </Box>)}
   <Button disabled={blocked||fields.lines.length>=100} onClick={()=>update({lines:[...fields.lines,{}]})}>+ {t.description}</Button>
   {input('remarks',fields.remarks,v=>update({remarks:v}))}
   <Stack direction="row" justifyContent="flex-end"><Button disabled={blocked} onClick={()=>setFields(null)}>{t.cancel}</Button></Stack>
  </Stack>
 </InvoiceSheet>;
}
