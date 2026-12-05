import React from 'react';
import {Box,Chip,CircularProgress,ListItemButton,Paper,Stack,Typography} from '@mui/material';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import DragIndicatorIcon from '@mui/icons-material/DragIndicator';
import {DragDropContext,Draggable,Droppable} from '@hello-pangea/dnd';
import ListPagination from './ListPagination';
import {managementTargetText} from '../constants/managementTargets';

// Transfer controls deliberately move a draft on one click, Enter, touch
// or drag. They are not ordinary record rows and never open a detail page.
export default function TargetSelectionPanels({groups,onMove,onDragEnd,onPageChange,isChanged=()=>false,disabled=false,loading=false,languageCode='en'}){
 const t=managementTargetText[languageCode]||managementTargetText.en;
 const dragEnd=result=>{
  if(onDragEnd)return onDragEnd(result);
  const {source,destination,draggableId}=result;
  if(disabled||loading||!destination||source.droppableId===destination.droppableId)return;
  const row=groups.flatMap(group=>group.rows).find(row=>String(row.id)===draggableId);
  if(row&&!row.blocked)onMove(row,destination.droppableId==='true');
 };
 return <DragDropContext onDragEnd={dragEnd}><Box data-target-selection-panels sx={{display:'grid',gridTemplateColumns:{xs:'minmax(0,1fr)',sm:'minmax(0,1fr) minmax(0,1fr)'},gap:2}}>
  {groups.map(({excluded,rows,page=0,hasMore=false})=><Paper key={String(excluded)} data-target-group={String(excluded)} variant="outlined" sx={{minWidth:0,overflow:'hidden'}}>
   <Typography variant="subtitle2" sx={{p:1.5,bgcolor:'action.hover',borderBottom:1,borderColor:'divider'}}>{excluded?t.excluded:t.included}</Typography>
   <Droppable droppableId={String(excluded)}>{(provided,snapshot)=><Box ref={provided.innerRef} {...provided.droppableProps} sx={{p:1,height:{xs:240,sm:380},overflowY:'auto',bgcolor:snapshot.isDraggingOver?'action.hover':'background.paper'}} aria-busy={loading}>
    {loading&&<CircularProgress size={20}/>}
    {!loading&&!rows.length&&<Typography color="text.secondary" variant="body2" sx={{p:1}}>{t.empty}</Typography>}
    {rows.map((row,index)=><Draggable key={row.id} draggableId={String(row.id)} index={index} isDragDisabled={disabled||loading||row.blocked}>{(drag,state)=><ListItemButton ref={drag.innerRef} {...drag.draggableProps} {...drag.dragHandleProps} disabled={disabled||loading||row.blocked} onKeyUp={event=>{if(event.key===' ')event.preventDefault();}} onClick={()=>{if(!state.isDragging)onMove(row,!excluded);}} aria-label={`${row.title} ${excluded?t.included:t.excluded}`} sx={{border:1,borderColor:isChanged(row)?'primary.main':'divider',borderRadius:1,mb:1,gap:1,minHeight:64,boxShadow:state.isDragging?4:0}}>
     <Box component="span" aria-hidden="true" sx={{display:'flex',color:'text.disabled'}}><DragIndicatorIcon fontSize="small"/></Box>
     <Box sx={{flex:1,minWidth:0}}><Stack direction="row" alignItems="center" gap={1}><Typography fontWeight={700} variant="body2" sx={{overflowWrap:'anywhere'}}>{row.title}</Typography>{isChanged(row)&&<Chip size="small" label={excluded?t.excluded:t.included}/>}</Stack><Typography variant="body2" color="text.secondary" sx={{overflowWrap:'anywhere'}}>{row.displaySubtitle??row.subtitle}</Typography></Box>
     {excluded?<ArrowBackIcon fontSize="small"/>:<ArrowForwardIcon fontSize="small"/>}
    </ListItemButton>}</Draggable>)}
    {provided.placeholder}
   </Box>}</Droppable>
   <ListPagination languageCode={languageCode} onPrevious={()=>onPageChange(excluded,page-1)} onNext={()=>onPageChange(excluded,page+1)} previousDisabled={disabled||loading||page===0} nextDisabled={disabled||loading||!hasMore} previousLabel={t.previous} nextLabel={t.next}><Typography variant="caption">{page+1}</Typography></ListPagination>
  </Paper>)}
 </Box></DragDropContext>;
}
