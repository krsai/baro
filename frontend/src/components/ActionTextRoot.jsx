import React,{forwardRef} from 'react';

// Keep icons and loading indicators outside the shrinking text area.
export default forwardRef(function ActionTextRoot({children,href,title,...props},ref){
 const Tag=href?'a':'button';
 return <Tag {...props} {...(href?{href}:{type:props.type||'button',disabled:props.disabled||props['aria-disabled']===true||props['aria-disabled']==='true'})} ref={ref} title={title}>{React.Children.map(children,child=>
  typeof child==='string'||typeof child==='number'
   ?<span data-action-text title={String(child)}>{child}</span>:child
 )}</Tag>;
});
