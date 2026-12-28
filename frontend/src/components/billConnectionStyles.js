// Use the same origin for the master dot, vertical trunk and rounded house branches.
export const billNode=(master,hasChildren=false)=>({
   position:'relative',minWidth:0,pl:master?'32px':'54px',
   '&::before':{content:'""',position:'absolute',left:master?13:37,top:'50%',transform:'translateY(-50%)',
    width:master?10:8,height:master?10:8,boxSizing:'border-box',borderRadius:'50%',border:2,borderColor:'primary.main',
    bgcolor:master?'primary.main':'background.paper',zIndex:1},
   ...(hasChildren&&{'&::after':{content:'""',position:'absolute',left:17,top:'50%',bottom:0,borderLeft:2,borderColor:'primary.light'}}),
});

export const billBranch={
  position:'relative',
  '&::before':{content:'""',position:'absolute',left:17,top:0,height:'50%',width:24,borderLeft:2,borderBottom:2,
   borderColor:'primary.light',borderBottomLeftRadius:8,boxSizing:'border-box'},
  '&:not(:last-child)::after':{content:'""',position:'absolute',left:17,top:0,bottom:0,borderLeft:2,borderColor:'primary.light'},
};
