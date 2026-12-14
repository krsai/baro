import {DashboardReviewContext} from './DashboardReviewState';
import React,{useContext} from 'react';
import {Box,Button,ButtonBase,Chip,Typography} from '@mui/material';
import {dashboardItemSx,dashboardCardText} from './dashboardWidgetStyles';
import {getCurrentLanguageCode} from '../utils/appLanguage';
export default function DashboardAlertItem({reviewKey,initiallyConfirmed=false,title,detail,countLabel,statusColor='default',titleStatus=false,onClick,disabled=false,kind,actions,showConfirm=true,confirmLabel,onReview,languageCode=getCurrentLanguageCode()}){
 const review=useContext(DashboardReviewContext),id=reviewKey||JSON.stringify([kind,title,typeof detail==='string'?detail:null]);
 const t=dashboardCardText[languageCode]||dashboardCardText.en;
 const confirmed=Boolean(review?.confirmed?.[id]??initiallyConfirmed);
 if(review&&!review.matches(id,initiallyConfirmed))return null;
 if(review){actions=<Button size="small" disabled={disabled} onClick={onReview||(()=>review.change(id,!confirmed))}>{onReview?(confirmLabel||t.confirm):confirmed?review.t.reopen:review.t.confirm}</Button>;showConfirm=false;}

 const titleCount=titleStatus||['missing-record','production-excess'].includes(kind);
 const content=<Box sx={{textAlign:'left',width:'100%',minWidth:0,overflowWrap:'anywhere'}}><Box data-dashboard-card-title sx={{display:'flex',alignItems:'center',gap:.75,minWidth:0}}><Typography fontWeight={600} sx={{minWidth:0}}>{title}</Typography>{!titleStatus&&titleCount&&countLabel&&<Chip size="small" color={statusColor} label={countLabel} sx={{flexShrink:0}}/>}</Box>{detail&&<Typography variant="caption" color="text.secondary" component="div" sx={{whiteSpace:'pre-wrap'}}>{detail}</Typography>}{!titleCount&&countLabel&&<Chip size="small" color={statusColor} label={countLabel} sx={{mt:.5}}/>}</Box>;
 return <Box data-dashboard-card data-dashboard-alert-kind={kind} sx={dashboardItemSx}>
  <Box data-dashboard-card-main sx={{flex:1,minWidth:0,display:'flex'}}>{onClick?<ButtonBase disabled={disabled} onClick={onClick} sx={{width:'100%',display:'flex',justifyContent:'flex-start',px:1.25,py:.75,color:'text.primary'}}>{content}</ButtonBase>:<Box sx={{px:1.25,py:.75}}>{content}</Box>}</Box>
  {(titleStatus&&countLabel||actions||showConfirm&&onClick)&&<Box data-dashboard-card-actions sx={{display:'flex',flexDirection:titleStatus?'row':'column',alignItems:'center',justifyContent:'center',gap:.5,px:.75,py:.5,minWidth:64,maxWidth:'45%',boxSizing:'border-box',flexShrink:0}}>{titleStatus&&countLabel&&<Chip size="small" color={statusColor} label={countLabel} sx={{flexShrink:0}}/>}{actions}{showConfirm&&onClick&&<Button size="small" disabled={disabled} onClick={onClick}>{confirmLabel||t.confirm}</Button>}</Box>}
 </Box>;
}
