import {useEffect,useState} from 'react';
import {useAuth} from '../context/AuthContext';
import {requestJSON,buildQueryString} from '../utils/apiClient';

// Linked entry points use the registration policy, independently of the list page.
export default function useMaterialRegistrationAccess(orgId,enabled=true){
 const auth=useAuth(),profile=auth.accessProfile||auth.activeProfile||auth.devProfile;
 const scope=[orgId,profile?.employeeId,profile?.orgRole,profile?.gradeId,enabled].join(':');
 const [state,setState]=useState({scope:'',allowed:false});
 useEffect(()=>{
  let active=true;
  setState({scope,allowed:false});
  if(orgId&&enabled)requestJSON('/material-items/registration-preview'+buildQueryString({orgId}),{skipCache:true})
   .then(()=>{if(active)setState({scope,allowed:true});}).catch(()=>{});
  return()=>{active=false;};
 },[scope,orgId,enabled]);
 return state.scope===scope&&state.allowed;
}
