// Schedule one follow-up read, resuming once if it came due while hidden.
export function visiblePoll(read,delay){
 const resume=()=>{
  if(document.visibilityState==='hidden')return;
  document.removeEventListener('visibilitychange',resume);
  read();
 };
 const timer=setTimeout(()=>{
  if(document.visibilityState==='hidden')document.addEventListener('visibilitychange',resume);
  else read();
 },delay);
 return ()=>{clearTimeout(timer);document.removeEventListener('visibilitychange',resume);};
}
