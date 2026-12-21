import {cashScheduleText} from '../constants/cashSchedule';
import React,{useId,useState} from 'react';
import {Box,Button,Collapse,Stack,TextField,Tooltip,Typography} from '@mui/material';
import DocumentEntryHeader from './DocumentEntryHeader';
import LocalizedDateField from './LocalizedDateField';
import InvoiceDocumentField from './InvoiceDocumentField';
import ReadOnlyField from './ReadOnlyField';
import {invoiceUi} from '../constants/invoiceUi';
import {invoiceDocumentText} from '../constants/invoiceDocument';
import {invoicePartyLabels,invoicePartyRows,invoicePartyOrder} from '../utils/invoicePartyLayout.mjs';

export default function InvoiceFormHeader({fields,languageCode,onChange,readOnly=false,hideIdentifiers=false,hideNumber=false,currencyControl=null,title,disabled=false,numberLabel,dateLabel,numberPlaceholder,numberReadOnly=false,compactParties=false}){
  const [partiesOpen,setPartiesOpen]=useState(false),partiesId=useId();
  const detailsText=({ko:'거래처 정보',en:'Company details',vi:'Thông tin đối tác'})[languageCode]||'Company details';
  const ui=invoiceUi[languageCode]||invoiceUi.en,text=invoiceDocumentText[languageCode]||invoiceDocumentText.en;
  const labels={ko:{code:'회사 코드',automatic:'발행 시 자동 채번'},en:{code:'Company code',automatic:'Assigned on issue'},vi:{code:'Mã công ty',automatic:'Cấp khi phát hành'}}[languageCode]||{code:'Company code',automatic:'Assigned on issue'};
  const appearance=readOnly?'document':'form',partyLabels=invoicePartyLabels(languageCode);
  const field=(party,key)=><InvoiceDocumentField key={key} name={key==='name'?'companyName':key==='taxId'?'taxNumber':key} className={key==='address'?'invoice-party-address':''} appearance={appearance} label={partyLabels[key]} value={fields[party]?.[key]} readOnly={readOnly} disabled={disabled} multiline={readOnly&&key==='address'} onChange={e=>onChange(party,{...fields[party],[key]:e.target.value})} maxLength={1000}/>;
  if(!readOnly)return <Box data-invoice-form-header="editing">
    {!hideIdentifiers&&<DocumentEntryHeader><Stack>
      <Box data-entry-field="date"><LocalizedDateField fullWidth size="small" label={dateLabel||ui.date} value={fields.date} disabled={disabled} slotProps={{inputLabel:{shrink:true}}} onChange={e=>onChange('date',e.target.value)}/></Box>
      {!hideNumber&&<Box data-entry-field="number">{numberReadOnly?<ReadOnlyField name="number" label={numberLabel||text.number} value={fields.number||(numberPlaceholder??labels.automatic)} disabled={disabled}/>:<TextField fullWidth size="small" name="number" label={numberLabel||text.number} value={fields.number??''} placeholder={numberPlaceholder??labels.automatic} disabled={disabled} onChange={e=>onChange('number',e.target.value)} slotProps={{inputLabel:{shrink:true},htmlInput:{maxLength:200}}}/>}</Box>}
      <Box data-entry-field="date"><LocalizedDateField required fullWidth size="small" label={(cashScheduleText[languageCode]||cashScheduleText.en).collection} value={fields.expectedCollectionDate||''} disabled={disabled} onChange={e=>onChange('expectedCollectionDate',e.target.value)}/></Box>
      {currencyControl}
    </Stack></DocumentEntryHeader>}
    {compactParties&&<Box data-invoice-party-summary sx={{display:'flex',alignItems:'center',gap:2,px:2,py:.5,borderBottom:1,borderColor:'divider',minWidth:0}}>
      <Box sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'repeat(2,minmax(0,1fr))'},gap:{xs:.25,sm:2},flex:1,minWidth:0}}>{invoicePartyOrder.map(party=><Stack key={party} direction="row" spacing={1} alignItems="center" sx={{minWidth:0}}>
        <Typography variant="caption" color="text.secondary" sx={{flexShrink:0}}>{text[party]}</Typography>
        <Tooltip title={fields[party]?.name||''}><Typography variant="body2" noWrap sx={{minWidth:0}}>{fields[party]?.name||'—'}</Typography></Tooltip>
      </Stack>)}</Box>
      <Button data-invoice-party-toggle size="small" disabled={disabled} aria-expanded={partiesOpen} aria-controls={partiesId} onClick={()=>setPartiesOpen(value=>!value)} sx={{flexShrink:0}}>{detailsText}</Button>
    </Box>}
    <Collapse in={!compactParties||partiesOpen} unmountOnExit id={partiesId}>
    <Box data-invoice-party-fields sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',md:'repeat(2,minmax(0,1fr))'},gap:2,p:2,borderBottom:1,borderColor:'divider'}}>{invoicePartyOrder.map(party=><Stack key={party} spacing={1.5}>
      <Typography variant="subtitle2">{text[party]}</Typography>
      {invoicePartyRows.map(row=><Box key={row.className} sx={{display:'grid',gridTemplateColumns:row.keys.length===1?'minmax(0,1fr)':{xs:'minmax(0,1fr)',sm:`repeat(${row.keys.length},minmax(0,1fr))`},gap:1.5}}>{row.keys.map(key=>field(party,key))}</Box>)}
    </Stack>)}</Box>
    </Collapse>
  </Box>;
  return <Box data-invoice-form-header="readonly" sx={{p:2,borderBottom:1,borderColor:'divider'}}>
    <Box className="invoice-document-top">
      <Typography component="h2" className="invoice-heading">{title||text.title}</Typography>
      {!hideIdentifiers&&<Box className={`invoice-document-identifiers${hideNumber&&!currencyControl?' invoice-document-date-only':''}`}>
        {!hideNumber&&<InvoiceDocumentField name="number" appearance={appearance} label={numberLabel||text.number} value={fields.number} placeholder={numberPlaceholder??labels.automatic} readOnly={readOnly||numberReadOnly} disabled={disabled} onChange={e=>onChange('number',e.target.value)} maxLength={200}/>}
        <InvoiceDocumentField appearance={appearance} label={dateLabel||ui.date} type="date" value={fields.date} readOnly={readOnly} disabled={disabled} onChange={e=>onChange('date',e.target.value)}/>
        {currencyControl}
      </Box>}
    </Box>
    <Box className="invoice-parties">{invoicePartyOrder.map(party=><Box className="invoice-party" key={party}>
      <Typography component="h3" className="invoice-party-title">{text[party]}</Typography>
      {invoicePartyRows.map(row=><Box key={row.className} className={`invoice-party-row ${row.className}`}>{row.keys.map(key=>field(party,key))}</Box>)}
    </Box>)}</Box>

  </Box>;
}
