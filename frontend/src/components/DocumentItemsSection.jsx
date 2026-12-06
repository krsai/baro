import React from 'react';
import {Box} from '@mui/material';
// Shared section boundary for expense, cash and invoice entry. Domain fields remain with their owners.
export default function DocumentItemsSection({children,scrollable=false}){
 return <Box data-document-items sx={{minWidth:0,...(scrollable?{display:'flex',flex:'1 1 0',minHeight:0,overflow:'hidden'}:{})}}>{children}</Box>;
}
