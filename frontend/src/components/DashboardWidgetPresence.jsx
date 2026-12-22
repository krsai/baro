import React,{createContext,useContext,useEffect,useState} from 'react';
import {Box} from '@mui/material';
const PresenceContext=createContext(null);
export function useDashboardWidgetPresence(visible){
 const report=useContext(PresenceContext);
 useEffect(()=>{if(visible!==undefined)report?.(Boolean(visible));},[report,visible]);
}
export default function DashboardWidgetPresence({conditional=false,children,sx,...props}){
 const [visible,setVisible]=useState(!conditional);
 return <Box {...props} sx={{...sx,...(conditional&&!visible?{display:'none'}:{})}}><PresenceContext.Provider value={conditional?setVisible:null}>{children}</PresenceContext.Provider></Box>;
}
