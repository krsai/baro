import LocalizedTextField from './LocalizedTextField';
import React,{useId} from 'react';
import {Box} from '@mui/material';

export default function InvoiceDocumentField({label,name,value,onChange,type,multiline=false,placeholder,maxLength=2000,readOnly=false,appearance='document',select=false,disabled=false,children,className=''}) {
  const id=useId();
  return <Box className={`invoice-cell ${className}`} data-invoice-appearance={appearance} data-invoice-readonly={readOnly||undefined} sx={appearance==='form'?{minWidth:0,'& > label':{display:'block',fontSize: 'var(--ui-body-font-size)',lineHeight:'16px',mb:0.75,color:'text.secondary'}}:undefined}><label id={`${id}-label`} className="invoice-cell-label" htmlFor={id}>{label}</label><div className="invoice-cell-value">
    <LocalizedTextField id={id} name={name} size={appearance==='form'?'small':undefined} variant={appearance==='form'?'outlined':'standard'} fullWidth select={select} disabled={disabled} type={type||'text'} value={value??''} onChange={onChange} multiline={multiline} minRows={multiline?1:undefined} maxRows={multiline?4:undefined} placeholder={placeholder} InputProps={{...(appearance==='form'?{}:{disableUnderline:true}),readOnly}} inputProps={{maxLength,'aria-label':label}} slotProps={select?{select:{'aria-labelledby':`${id}-label`}}:undefined}>{children}</LocalizedTextField>
  </div></Box>;
}
