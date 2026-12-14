import {formatNumericValue} from '../utils/numericPresentation.mjs';
import React from 'react';
import {Box,Typography} from '@mui/material';

export function DashboardFacts({items,columns=2}){
 return <Box component="dl" data-dashboard-facts sx={{m:0,display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'repeat(2,minmax(0,1fr))',md:`repeat(${columns},minmax(0,1fr))`},gap:1.5}}>{items.filter(([,value])=>value!==undefined&&value!==null&&value!=='').map(([label,value,numeric=typeof value==='number'],index)=><Box key={index} sx={{minWidth:0}}><Typography component="dt" variant="caption" color="text.secondary">{label}</Typography><Typography component="dd" variant="body2" sx={{m:0,textAlign:numeric?'right':undefined,whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{numeric?formatNumericValue(value):value}</Typography></Box>)}</Box>;
}

export function DashboardMetrics({items}){
 return <Box component="dl" data-dashboard-metrics sx={{m:0,display:'grid',gridTemplateColumns:`repeat(${items.length},minmax(0,1fr))`,gap:1,p:1.5,bgcolor:'action.hover',borderRadius:1.5}}>{items.map(({label,value,tone})=><Box key={label} sx={{minWidth:0}}><Typography component="dt" variant="caption" color="text.secondary" sx={{display:'block',overflowWrap:'anywhere'}}>{label}</Typography><Typography component="dd" variant="subtitle1" sx={{m:0,mt:.5,textAlign:'right',fontWeight:700,fontVariantNumeric:'tabular-nums',color:tone||'text.primary',overflowWrap:'anywhere'}}>{['string','number'].includes(typeof value)?formatNumericValue(value):value}</Typography></Box>)}</Box>;
}
