import React from 'react';
import {Box,Stack} from '@mui/material';
import PageSectionHeader from './PageSectionHeader';
import {ui} from '../theme/ui';

// A page-owned document editor. Fixed-height workspaces are opt-in.
export default function DocumentEntryWorkspace({title,titleActions,tools,detail,fillHeight=false,...props}){
 return <Stack {...props} data-document-entry-workspace spacing={2} sx={{minWidth:0,...(fillHeight?{height:ui.layout.documentWorkspaceHeight,minHeight:ui.layout.documentWorkspaceMinHeight}:{})}}>
  {(title||titleActions)&&<PageSectionHeader title={title} actions={titleActions}/>}
  {tools}
  <Box sx={{minWidth:0,...(fillHeight?{flex:'1 1 0',minHeight:0,display:'flex',flexDirection:'column'}:{})}}>{detail}</Box>
 </Stack>;
}
