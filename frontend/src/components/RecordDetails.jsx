import {formatNumericValue,isNumericField} from '../utils/numericPresentation.mjs';
import DialogDetailPanel from './DialogDetailPanel';
import React from 'react';
import {Box,Typography} from '@mui/material';

// Only explicitly supplied fields are shown; never enumerate API objects.
export default function RecordDetails({title,fields=[],framed=true}){
 const content=<Box component="dl" data-record-details sx={{m:0,display:'grid',gridTemplateColumns:'minmax(80px,.7fr) minmax(0,1.5fr)',gap:1}}>
   {fields.map(({key,label,value,numeric=isNumericField(key)})=><React.Fragment key={key}><Typography component="dt" variant="caption" color="text.secondary">{label}</Typography><Typography component="dd" variant="body2" sx={{m:0,textAlign:numeric?'right':undefined,whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontVariantNumeric:'tabular-nums',userSelect:'text'}}>{numeric&&['string','number'].includes(typeof value)?formatNumericValue(value):value==null||value===''?'\u2014':value}</Typography></React.Fragment>)}
  </Box>;
 return framed?<DialogDetailPanel title={title}>{content}</DialogDetailPanel>:content;
}
