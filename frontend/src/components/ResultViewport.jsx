import React,{forwardRef} from 'react';
import {Box} from '@mui/material';
import {ui} from '../theme/ui';

// Result count never owns the surrounding page/dialog geometry. Forms and
// documents retain their own layout; only declared query results use this frame.
export const resultViewportSx={
 height:`var(--ui-result-height, ${ui.results.pageHeight})`,
 minHeight:0,minWidth:0,overflow:'auto',scrollbarGutter:'stable',
 overscrollBehavior:'contain',flexShrink:0,
 '& > table > thead > tr > th':{position:'sticky',top:0,zIndex:2,backgroundColor:'var(--color-background-dark, #f8fafc)'},
 '@media print':{height:'auto',maxHeight:'none',overflow:'visible'},
};
export const resultTableContainerSx={
 '&:not([data-result-layout="content"]):has(> table[data-table-kind="records"]), &:not([data-result-layout="content"]):has(> table[data-table-kind="lookup"]), &[data-result-viewport]':resultViewportSx,
};
export default forwardRef(function ResultViewport({sx,...props},ref){
 return <Box ref={ref} data-result-viewport {...props} sx={[resultViewportSx,...(Array.isArray(sx)?sx:[sx])]}/>;
});
