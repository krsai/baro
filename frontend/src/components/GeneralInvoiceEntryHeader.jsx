import DocumentPartyFields from './DocumentPartyFields';
import React from 'react';
import {Box,Stack} from '@mui/material';
import DocumentEntryHeader from './DocumentEntryHeader';
import LocalizedDateField from './LocalizedDateField';
import ReadOnlyField from './ReadOnlyField';
import {invoiceUi} from '../constants/invoiceUi';
import {invoiceDocumentText} from '../constants/invoiceDocument';
import {invoicePartyText} from '../constants/invoiceParty';
import {cashScheduleText} from '../constants/cashSchedule';

const automatic={ko:'발행 시 자동 부여',en:'Assigned On Issue',vi:'Cấp Khi Phát Hành'};
export default function GeneralInvoiceEntryHeader({fields,date,selection,languageCode,disabled,loaded,onChange,actions}){
 const ui=invoiceUi[languageCode]||invoiceUi.en,t=invoiceDocumentText[languageCode]||invoiceDocumentText.en;
 const schedule=cashScheduleText[languageCode]||cashScheduleText.en;
 return <DocumentEntryHeader actions={actions}><Stack>
  <Box data-entry-field="date"><LocalizedDateField fullWidth size="small" label={ui.date} value={fields?.date??date} disabled={disabled} onChange={event=>onChange('date',event.target.value)}/></Box>
  <Box data-entry-field="number"><ReadOnlyField label={t.number} value={fields?.number||automatic[languageCode]||automatic.en}/></Box>
  {selection||<Box data-entry-field="payee"><DocumentPartyFields name={fields?.buyer?.name} nameLabel={(invoicePartyText[languageCode]||invoicePartyText.en).name}><ReadOnlyField label={(invoicePartyText[languageCode]||invoicePartyText.en).code} value={fields?.buyer?.code}/></DocumentPartyFields></Box>}
  <Box data-entry-field="schedule"><LocalizedDateField required fullWidth size="small" label={schedule.collection} value={fields?.expectedCollectionDate||''} disabled={disabled||!loaded} onChange={event=>onChange('expectedCollectionDate',event.target.value)}/></Box>
 </Stack></DocumentEntryHeader>;
}
