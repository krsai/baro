// Native print uses the same A4 content area and final-page seal as the PDF exporter.
// Only temporary DOM copies are paginated; the stored document is never changed.
function installInvoicePrintLayout(){
 let pages=null,source=null,previousWidth='',previousPriority='';
 const restore=()=>{pages?.remove();pages=null;if(source)source.style.display='';document.body.style.setProperty('width',previousWidth,previousPriority);source=null;};
 window.addEventListener('beforeprint',()=>{
  if(pages)return;
  source=document.querySelector('main.invoice-print');if(!source)return;
  const signature=source.querySelector('.invoice-signature');if(!signature){source=null;return;}
  previousWidth=document.body.style.width;previousPriority=document.body.style.getPropertyPriority('width');document.body.style.setProperty('width','182mm','important');
  signature.style.display='none';
  const height=269*96/25.4,top=source.getBoundingClientRect().top;
  const total=source.getBoundingClientRect().height;
  const blocks=[...source.querySelectorAll('tr,section,h1,h2')].map(node=>({top:node.getBoundingClientRect().top-top,height:node.getBoundingClientRect().height}));
  const ranges=[];let start=0;
  while(start<total){
   let end=Math.min(total,start+height);
   const crossing=blocks.filter(block=>block.top>start+50&&block.top<end&&block.top+block.height>end+.5&&block.height<height).sort((a,b)=>a.top-b.top)[0];
   if(crossing)end=crossing.top;
   ranges.push({start,end});start=end;
  }
  signature.style.display='flex';
  const sealHeight=signature.getBoundingClientRect().height;
  if(!ranges.length)ranges.push({start:0,end:0});
  if(ranges.at(-1).end-ranges.at(-1).start+28+sealHeight>height)ranges.push({start:total,end:total});
  pages=document.createElement('div');pages.dataset.invoicePrintPages='true';
  ranges.forEach((range,index)=>{
   const page=document.createElement('div');page.style.cssText=`position:relative;width:182mm;height:269mm;overflow:hidden;break-after:${index===ranges.length-1?'auto':'page'}`;
   const clip=document.createElement('div');clip.style.cssText=`height:${range.end-range.start}px;overflow:hidden;position:relative`;
   const copy=source.cloneNode(true);copy.style.cssText=`position:absolute;top:${-range.start}px;left:0;width:182mm;margin:0`;
   copy.querySelector('.invoice-signature')?.remove();clip.append(copy);page.append(clip);
   if(index===ranges.length-1){
    const seal=signature.cloneNode(true);seal.style.cssText='display:flex;position:absolute;bottom:0;right:0;left:0;margin:0';
    const sheet=document.createElement('div');sheet.className='invoice-sheet invoice-print';sheet.append(seal);page.append(sheet);
   }
   pages.append(page);
  });
  signature.style.display='';source.style.display='none';document.body.append(pages);
 });
 window.addEventListener('afterprint',restore);
}
export const invoiceNativePrintScript=`<script>(${installInvoicePrintLayout.toString()})();</script>`;
