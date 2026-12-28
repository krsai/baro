// The vertical stem continues behind the bend only when more siblings follow.
export function hierarchyBranch({left,width,continued=false,color='divider',stroke=1,top=0,end='50%'}){
 const line={content:'""',position:'absolute',pointerEvents:'none',left,top,
  borderLeft:stroke,boxSizing:'border-box'};
 return {
  position:'relative',
  '&::before':{...line,bottom:end,width,borderBottom:stroke,borderColor:color,borderBottomLeftRadius:'8px'},
  ...(continued&&{[continued==='siblings'?'&:not(:last-child)::after':'&::after']:{...line,bottom:0,borderColor:color}}),
 };
}
