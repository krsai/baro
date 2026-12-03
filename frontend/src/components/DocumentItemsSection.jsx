import React from 'react';
import {Box} from '@mui/material';
// Shared section boundary for expense, cash and invoice entry. Domain fields remain with their owners.
export default function DocumentItemsSection({children}){
 return <Box data-document-items sx={{minWidth:0}}>{children}</Box>;
}
