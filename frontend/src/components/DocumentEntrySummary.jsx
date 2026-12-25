import React from 'react';
import {Box,Stack,Typography} from '@mui/material';
import {formatNumericValue} from '../utils/numericPresentation.mjs';

// Presentation only: callers own currency arithmetic, validation and persistence.
export default function DocumentEntrySummary({children,totals,totalsProps,remarkNotes,...props}){
 return <Box {...props} data-document-entry-summary sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',md:children?'minmax(0,1fr) 360px':'minmax(0,1fr)'},gap:3,p:3,bgcolor:'action.hover',minWidth:0,
  '& > [data-accounting-review-notes]':{gridColumn:'1 / -1'},
  '& [data-document-remarks]':{
   minWidth:0,
   '& > [data-approval-remark], & > [data-invoice-entry-notes]':{flexGrow:1},
   '& .MuiTextField-root:has(textarea)':{flexGrow:1},
   '& .MuiInputBase-multiline':{flexGrow:1,alignItems:'flex-start'},
   '& textarea:not([aria-hidden])':{height:'100% !important',overflow:'auto !important'}
  }
 }}>
  {children&&<Stack spacing={1} data-document-remarks>{children}</Stack>}
  <Stack {...totalsProps} spacing={2} data-document-entry-totals sx={{minWidth:0,...(!children?{width:360,maxWidth:'100%',ml:'auto'}:{})}}>{totals}</Stack>
  {remarkNotes}
 </Box>;
}

export function DocumentCurrencyTotal({currency,rows,totalLabel,total}){
 return <Stack spacing={1} sx={{minWidth:0,width:'100%'}}>
  <Typography variant="subtitle2">{currency}</Typography>
  {rows?.map(row=><Stack key={row.key} direction="row" justifyContent="space-between" gap={2}><Typography color="text.secondary">{row.label}</Typography><Typography align="right" sx={{fontVariantNumeric:'tabular-nums'}}>{formatNumericValue(row.value)}</Typography></Stack>)}
  <Stack direction="row" justifyContent="space-between" gap={2} sx={{pt:1,borderTop:1,borderColor:'divider'}}><Typography fontWeight={700}>{totalLabel}</Typography><Typography align="right" fontWeight={700} color="primary.main" sx={{fontVariantNumeric:'tabular-nums'}}>{formatNumericValue(total)}</Typography></Stack>
 </Stack>;
}
