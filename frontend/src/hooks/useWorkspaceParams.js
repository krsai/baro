import {useLayoutEffect,useRef} from 'react';
import {useSearchParams} from 'react-router-dom';
import {useRequestScopeContext} from '../context/RequestScopeContext';

// Hidden workspace tabs remain mounted and share the active router location.
export default function useWorkspaceParams(){
 const {active}=useRequestScopeContext();
 const [current,setParams]=useSearchParams();
 // A child may first mount while its parent tab is still inactive.
 const last=useRef(null);
 if(last.current===null)last.current=new URLSearchParams();
 useLayoutEffect(()=>{if(active)last.current=current;},[active,current]);
 return [active?current:last.current,setParams];
}
