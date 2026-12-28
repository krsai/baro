import {useCallback,useRef} from 'react';

// Debounce text edits only. Opening a screen, clearing search, paging,
// sorting and explicitly retrying the same query need no typing delay.
export default function useSearchDelay(){
 const previous=useRef(null);
 return useCallback((query,delay)=>{
  const typing=previous.current!==null&&previous.current!==query&&Boolean(query);
  previous.current=query;
  return typing?delay:0;
 },[]);
}
