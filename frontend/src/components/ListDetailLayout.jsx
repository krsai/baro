import React from 'react';
import {Box} from '@mui/material';
import {ui} from '../theme/ui';
import usePanelViewport from '../hooks/usePanelViewport';

// Layout only: callers retain selection, draft ownership, permissions and saves.
export default function ListDetailLayout({list,detail,listWidth='minmax(0,1fr)',detailWidth='minmax(0,1fr)',breakpoint='md',fillHeight=false,fillList=false,viewportBound=false,sx={},listSx={},detailSx={}}){
 const hasList=list!==null&&list!==undefined&&list!==false,hasDetail=detail!==null&&detail!==undefined&&detail!==false,split=hasList&&hasDetail;
 const [ref,height]=usePanelViewport(viewportBound);
 const panelSx=viewportBound?{maxHeight:{xs:'40dvh',[breakpoint]:height?`${height}px`:undefined},overflowY:'auto',overscrollBehaviorY:'contain',scrollbarGutter:{xs:'auto',[breakpoint]:'stable'}}:{};
 return <Box ref={ref} data-list-detail sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',[breakpoint]:split?`${listWidth} ${detailWidth}`:'minmax(0,1fr)'},gap:ui.layout.sectionGap,alignItems:fillHeight?'stretch':'start',minWidth:0,minHeight:0,...(fillHeight?{minHeight:{xs:'max-content',[breakpoint]:0},flex:{[breakpoint]:'1 1 0'},gridTemplateRows:{[breakpoint]:'minmax(0,1fr)'},overflow:{[breakpoint]:'hidden'}}:{}),...sx}}>
  {hasList&&<Box data-list-detail-list sx={{minWidth:0,minHeight:0,...(fillHeight?{overflowY:{[breakpoint]:'auto'}}:{}),...panelSx,...(fillList&&viewportBound?{display:"flex",flexDirection:"column",height:{[breakpoint]:height?height+"px":undefined},"& > .MuiTableContainer-root":{flex:"1 1 auto",minHeight:0}}:{}),...listSx}}>{list}</Box>}
  {hasDetail&&<Box data-list-detail-content sx={{minWidth:0,minHeight:0,overflowWrap:'anywhere',...(fillHeight?{overflowY:{[breakpoint]:'auto'}}:{}),...(viewportBound?{...panelSx,maxHeight:{xs:'none',[breakpoint]:height?height+'px':undefined}}:{}),...detailSx}}>{detail}</Box>}
 </Box>;
}
