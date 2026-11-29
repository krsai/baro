import React from 'react';
import {Stack,Typography} from '@mui/material';
import {ledgerReferenceRows} from '../utils/ledgerReferences.mjs';
import ReadOnlyField from './ReadOnlyField';
export default function LedgerReferences({row,languageCode='ko',fields=false}){
 if(fields)return <>{ledgerReferenceRows(row,languageCode).map(([label,value])=><ReadOnlyField key={label} data-entry-field="number" label={label} value={value}/>)}</>;
 return <Stack spacing={.25} data-ledger-references>{ledgerReferenceRows(row,languageCode).map(([label,value])=><Typography key={label} variant="caption" sx={{overflowWrap:'anywhere'}}><strong>{label}</strong>: {value}</Typography>)}</Stack>;
}
