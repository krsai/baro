import React from 'react';
import {Box} from '@mui/material';
import ReadOnlyField from './ReadOnlyField';

// Lookup owns selection; the adjacent name only displays that same selection.
export default function DocumentPartyFields({children,name,nameLabel,nameTestId,...props}){
 return <Box {...props} data-document-party-fields sx={{display:'grid',gridTemplateColumns:'104px minmax(0,1fr)',gap:1,minWidth:0,width:'100%',maxWidth:328,alignItems:'center'}}>
  {children}
  <ReadOnlyField data-testid={nameTestId} data-document-party-name hideLabel label={nameLabel} value={name||''} sx={{maxWidth:216}}/>
 </Box>;
}
