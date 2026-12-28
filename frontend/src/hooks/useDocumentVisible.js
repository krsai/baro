import {useSyncExternalStore} from 'react';

const visible=()=>document.visibilityState!=='hidden';
function subscribe(listener){
 document.addEventListener('visibilitychange',listener);
 return ()=>document.removeEventListener('visibilitychange',listener);
}
export default function useDocumentVisible(){
 return useSyncExternalStore(subscribe,visible,()=>true);
}
