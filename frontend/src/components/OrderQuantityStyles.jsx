import React from 'react';
import {GlobalStyles} from '@mui/material';

// Share MUI's autofill keyframes across the matrix instead of inserting a
// global <style> for every input. Keep the InputBase animation event hooks.
export const quantityInputProps = {disableInjectingGlobalStyles:true};
const animations = {
  '@keyframes mui-auto-fill': {from:{display:'block'}},
  '@keyframes mui-auto-fill-cancel': {from:{display:'block'}},
  '[data-order-quantity] input': {animationName:'mui-auto-fill-cancel',animationDuration:'10ms'},
  '[data-order-quantity] input:-webkit-autofill': {animationName:'mui-auto-fill',animationDuration:'5000s'},
};
export default function OrderQuantityStyles(){
  return <GlobalStyles styles={animations}/>;
}
