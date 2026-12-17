import Dialog from './AppDialog';
import React,{useEffect,useId,useState} from 'react';
import {Box,DialogContent,IconButton,Stack,Tooltip,Typography} from '@mui/material';
import {alpha} from '@mui/material/styles';
import AppDialogTitle from './AppDialogTitle';
import InfoOutlinedIcon from '@mui/icons-material/InfoOutlined';
import {useLanguage} from '../context/LanguageContext';

const LABELS={ko:{info:'설명 보기'},en:{info:'View explanation'},vi:{info:'Xem giải thích'}};
// Explanatory content belongs to the feature; interaction and language selection are shared.
export default function InformationButton(props){
 return props.languageCode?<InformationButtonContent {...props}/>:<LocalizedInformationButton {...props}/>;
}
function LocalizedInformationButton(props){
 const {languageCode}=useLanguage();
 return <InformationButtonContent {...props} languageCode={languageCode||'en'}/>;
}
function InformationButtonContent({content,languageCode:lang,renderContent,disabled=false}){
 const text=content[lang]||content.en,labels=LABELS[lang]||LABELS.en;
 const [open,setOpen]=useState(false),titleId=useId(),bodyId=useId();
 useEffect(()=>{setOpen(false);},[lang,text.title,disabled]);
 const close=()=>setOpen(false),paragraphs=text.paragraphs||[];
 return <><Tooltip title={text.title}><span style={{display:'inline-flex',flexShrink:0}}><IconButton data-information-button size="small" disabled={disabled} aria-label={text.title+' · '+labels.info} aria-haspopup="dialog" aria-expanded={open} aria-controls={open?titleId+'-dialog':undefined} onClick={event=>{event.stopPropagation();setOpen(true);}} sx={{width:28,height:28,color:'text.secondary',borderRadius:'50%',bgcolor:'action.hover','& .MuiSvgIcon-root':{fontSize:18},'&:hover':{color:'primary.main',bgcolor:theme=>alpha(theme.palette.primary.main,.1)},'&.Mui-focusVisible':{outline:'2px solid',outlineColor:'primary.main',outlineOffset:2}}}><InfoOutlinedIcon/></IconButton></span></Tooltip>
  <Dialog id={titleId+'-dialog'} data-information-dialog open={open} onClose={close} fullWidth maxWidth="sm" aria-labelledby={titleId} aria-describedby={bodyId}>
   <AppDialogTitle id={titleId} languageCode={lang} onClose={close}>{text.title}</AppDialogTitle>
   <DialogContent id={bodyId} sx={{'& .MuiTypography-body2':{fontSize:14,lineHeight:1.85,overflowWrap:'anywhere'},pb:3}}>
    {renderContent?renderContent(text):<Stack spacing={2.5}>
     {paragraphs[0]&&<Box data-information-summary sx={{px:2,py:1.75,bgcolor:'action.hover',borderRadius:2,borderLeft:3,borderColor:'primary.main'}}><Typography variant="body2" sx={{fontWeight:500}}>{paragraphs[0]}</Typography></Box>}
     {paragraphs.length>1&&<Stack component="ul" spacing={2} sx={{m:0,p:0,listStyle:'none'}}>{paragraphs.slice(1).map((paragraph,index)=><Box component="li" key={index} sx={{display:'flex',alignItems:'baseline',gap:1.5}}><Box component="span" aria-hidden sx={{width:5,height:5,borderRadius:'50%',bgcolor:'text.disabled',flexShrink:0,position:'relative',top:-2}}/><Typography variant="body2">{paragraph}</Typography></Box>)}</Stack>}
    </Stack>}
   </DialogContent>
  </Dialog></>;
}
