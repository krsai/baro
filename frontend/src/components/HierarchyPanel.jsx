import {hierarchyBranch} from './hierarchyStyles';
import {formatNumericValue} from '../utils/numericPresentation.mjs';
import ListDetailLayout from './ListDetailLayout';
import React from 'react';
import {Box,List,ListItemButton,Paper,Typography} from '@mui/material';
import ChevronRight from '@mui/icons-material/ChevronRight';
import DragIndicator from '@mui/icons-material/DragIndicator';
import {DragDropContext,Draggable,Droppable} from '@hello-pangea/dnd';

// Shared category → detail layout. Selection and relationship identifiers stay
// with the caller; this component owns spacing, hierarchy cues and boundaries.
export default function HierarchyPanel({label,listHeader,items,selectedId,onSelect,children,contentKey,onReorder,reorderDisabled=false}){
 const renderItems=provided=><List ref={provided?.innerRef} {...provided?.droppableProps} disablePadding sx={{position:'relative'}}>
  {items.map((item,index)=>{
   const selected=item.id===selectedId;
   const depth=Math.max(0,Number(item.depth)||0);
   const hasFollowingSibling=level=>{
    const next=items.slice(index+1).find(candidate=>(Number(candidate.depth)||0)<=level);
    return next&&(Number(next.depth)||0)===level;
   };
   const hasChildren=(Number(items[index+1]?.depth)||0)>depth;
   const lineSx={position:'absolute',width:'1px',bgcolor:'#dce4ef',pointerEvents:'none'};
   const renderRow=drag=><Box ref={drag?.innerRef} {...drag?.draggableProps} data-hierarchy-depth={depth} sx={{position:'relative',display:'flex',alignItems:'center',pl:depth*4}}>
    {!onReorder&&Array.from({length:depth},(_,offset)=>offset+1).map(level=>{
     const continued=hasFollowingSibling(level);
     if(level!==depth&&!continued)return null;
     const left=theme=>theme.spacing(level*4-1);
     const center=theme=>`calc(50% + ${theme.spacing(.25)})`;
     return <Box key={level} aria-hidden data-hierarchy-stem={level} sx={level===depth?
      {...hierarchyBranch({left:0,width:'100%',continued,color:'#dce4ef',end:continued?center:0}),
       position:'absolute',pointerEvents:'none',left,width:theme=>theme.spacing(1),top:0,bottom:continued?0:center}:
      {...lineSx,left,top:0,bottom:0}}/>;
    })}
    {!onReorder&&hasChildren&&<Box aria-hidden data-hierarchy-descend sx={{...lineSx,left:theme=>theme.spacing(depth*4+3),height:theme=>theme.spacing(.5),bottom:0}}/>}
    {onReorder&&<Box {...drag?.dragHandleProps} aria-label={item.label} sx={{display:'flex',alignItems:'center',color:'text.disabled',touchAction:'none',px:.25}}><DragIndicator fontSize="small"/></Box>}
    <ListItemButton disabled={reorderDisabled} selected={selected} aria-current={selected?'true':undefined} onClick={()=>onSelect(item.id)} sx={{position:'relative',flex:1,minWidth:0,borderRadius:1,mb:.5,minHeight:36,px:1.5,'&.Mui-selected':{bgcolor:'#eaf1ff',color:'primary.main',boxShadow:'inset 3px 0 0 #2f75ed'},'&.Mui-selected:hover':{bgcolor:'#e3edff'}}}>
     <Typography sx={{flex:1,fontWeight:selected?600:400}}>{item.label}</Typography>
     {item.count!=null&&<Typography align="right" variant="caption" color="text.secondary" sx={{ml:1}}>{formatNumericValue(item.count)}</Typography>}
     <ChevronRight sx={{fontSize:18,ml:.5,color:selected?'primary.main':'#98a5b8'}}/>
    </ListItemButton>{item.actions}
   </Box>;
   return onReorder?<Draggable key={item.id} draggableId={String(item.id)} index={index} isDragDisabled={reorderDisabled}>{renderRow}</Draggable>:<React.Fragment key={item.id}>{renderRow()}</React.Fragment>;
  })}{provided?.placeholder}
 </List>;
 return <Paper variant="outlined" data-testid="hierarchy-panel" sx={{overflow:'hidden'}}>
  <ListDetailLayout viewportBound listWidth="360px" sx={{gap:0,alignItems:'stretch'}} listSx={{display:'flex',flexDirection:'column'}} list={<Box component="nav" aria-label={label} sx={{flex:1,p:2,bgcolor:'#f8fafc',borderRight:{xs:0,md:'1px solid #e5eaf2'},borderBottom:{xs:'1px solid #e5eaf2',md:0}}}>
   <Typography variant="subtitle2" color="text.secondary" sx={{mb:1.5}}>{label}</Typography>
   {listHeader&&<Box sx={{position:'sticky',top:0,zIndex:1,bgcolor:'inherit',py:1,mt:-1}}>{listHeader}</Box>}
   {onReorder?<DragDropContext onDragEnd={({source,destination})=>{if(!reorderDisabled&&destination&&source.index!==destination.index)onReorder(source.index,destination.index);}}><Droppable droppableId="hierarchy-categories">{renderItems}</Droppable></DragDropContext>:renderItems()}
  </Box>} detail={<Box key={contentKey} sx={{p:{xs:2,md:2.5},minWidth:0}}>{children}</Box>}/>
 </Paper>;
}
