import React from 'react';
import {Box,Stack} from '@mui/material';
import PageSectionHeader from './PageSectionHeader';
import {ui} from '../theme/ui';

// A page-owned document editor: fixed controls and summary, scroll within items.
export default function DocumentEntryWorkspace({title,titleActions,tools,detail,...props}){
 return <Stack {...props} data-document-entry-workspace spacing={2} sx={{height:ui.layout.documentWorkspaceHeight,minHeight:ui.layout.documentWorkspaceMinHeight,minWidth:0}}>
  {(title||titleActions)&&<PageSectionHeader title={title} actions={titleActions}/>}
  {tools}
  <Box sx={{flex:'1 1 0',minHeight:0,minWidth:0,display:'flex',flexDirection:'column'}}>{detail}</Box>
 </Stack>;
}
