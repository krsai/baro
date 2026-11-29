import React from 'react';
import {Box,Typography} from '@mui/material';
const text={ko:'항목',en:'Items',vi:'Hạng Mục'};
// Shared section boundary for expense, cash and invoice entry. Domain fields remain with their owners.
export default function DocumentItemsSection({children,languageCode,count}){
 return <Box data-document-items><Box sx={{px:2,py:1.5,borderBottom:1,borderColor:'divider'}}><Typography variant="subtitle2">{text[languageCode]||text.en}{count!=null?' · '+count:''}</Typography></Box>{children}</Box>;
}
