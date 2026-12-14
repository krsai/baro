import React from 'react';
import {Paper,Table} from '@mui/material';

export default function DocumentEntryCard({children,fillHeight=false}){
 return <Paper variant="outlined" data-document-entry-card sx={{overflow:'hidden',minWidth:0,borderRadius:2.5,...(fillHeight?{display:'flex',flexDirection:'column',height:'100%',minHeight:0}: {})}}>{children}</Paper>;
}

export const DocumentEntryTable = React.forwardRef(function DocumentEntryTable({sx, ...props}, ref){
 return <Table {...props} ref={ref} data-table-kind="entry" size="small" sx={[{
  tableLayout:'fixed',
  '& th':{px:.75,whiteSpace:'nowrap'},
  '& td':{px:.75,py:1.25,verticalAlign:'middle'},
 },sx]}/>;
});
