import {issuedFileName} from './documentFileName.mjs';
import {buildIssuedInvoicePrintHtml} from './issuedInvoicePrint.mjs';

// English document labels; stored customer text remains verbatim and local.
export async function buildIssuedInvoicePdfBlob(invoice,languageCode='en'){
 return buildDocumentPdfBlob(buildIssuedInvoicePrintHtml(invoice,'en'),invoice.invoiceNumber);
}

export async function buildDocumentPdfBlob(html,title){
 const [{default:html2canvas},{jsPDF}]=await Promise.all([import('html2canvas'),import('jspdf')]);
 const frame=document.createElement('iframe');frame.title='Invoice PDF renderer';frame.setAttribute('aria-hidden','true');frame.setAttribute('sandbox','allow-same-origin');
 frame.style.cssText='position:fixed;left:-10000px;top:0;width:688px;height:1123px;border:0;pointer-events:none';
 try{
  const ready=new Promise((resolve,reject)=>{frame.onload=resolve;frame.onerror=reject;});frame.srcdoc=html;document.body.appendChild(frame);await ready;
  const doc=frame.contentDocument;doc.querySelector('.screen')?.remove();doc.body.style.cssText='box-sizing:border-box;margin:0;padding:0;width:688px;background:white';await doc.fonts.ready;
  await Promise.all([...doc.images].map(image=>image.decode()));
  const pdf=new jsPDF({unit:'mm',format:'a4',compress:true});pdf.setProperties({title:title||'Invoice'});
  const width=688,pageHeight=width*269/182,signature=doc.querySelector('.invoice-signature');
  // Paginate business content first; reserve the seal only on the final page.
  if(signature)signature.style.display='none';
  const total=Math.max(doc.body.scrollHeight,doc.body.getBoundingClientRect().height),blocks=[...doc.querySelectorAll('tr,section,h1,h2,.cargo,.freight,.issue,.delivery,.signature,.cell')].map(node=>({top:node.getBoundingClientRect().top-doc.body.getBoundingClientRect().top,height:node.getBoundingClientRect().height}));
  const pages=[];let start=0;
  while(start<total){
   let end=Math.min(total,start+pageHeight);
   const crossing=blocks.filter(block=>block.top>start+50&&block.top<end&&block.top+block.height>end+0.5&&block.height<pageHeight).sort((a,b)=>a.top-b.top)[0];
   if(crossing)end=crossing.top;
   pages.push({start,end});start=end;
  }
  if(signature){
   signature.style.display='flex';signature.style.marginTop='0';
   const signatureHeight=signature.getBoundingClientRect().height;
   let last=pages.at(-1);
   // Remarks and multiple bank accounts can extend below the amount summary.
   // Reserve signing space after all business content, including on long invoices.
   if(Math.max(last.start,total)+28+signatureHeight>last.start+pageHeight){last={start:last.end,end:last.end};pages.push(last);}
   const signatureTop=last.start+pageHeight-signatureHeight;
   Object.assign(signature.style,{position:'absolute',top:signatureTop+'px',right:'0',left:'0'});
   doc.body.style.position='relative';doc.body.style.height=(last.start+pageHeight)+'px';
   doc.body.dataset.invoiceLastPageStart=String(last.start);
   last.end=last.start+pageHeight;
  }
  for(const [index,range] of pages.entries()){
   const canvas=await html2canvas(doc.body,{backgroundColor:'#ffffff',scale:2,width,height:Math.ceil(range.end-range.start),x:0,y:range.start,windowWidth:width,windowHeight:1123,logging:false});
   if(index)pdf.addPage();pdf.addImage(canvas.toDataURL('image/jpeg',0.96),'JPEG',14,14,182,(range.end-range.start)*182/width,undefined,'FAST');canvas.width=canvas.height=0;
  }
  return pdf.output('blob');
 }finally{frame.remove();}
}

export function showInvoicePdf(popup,blob,invoiceNumber='Invoice'){
 if(popup.closed)return;
 const filename=issuedFileName(invoiceNumber||'Invoice','INV','pdf');
 const url=URL.createObjectURL(blob),doc=popup.document;
 doc.title=invoiceNumber||'Invoice';
 doc.body.replaceChildren();
 doc.body.style.cssText='margin:0;height:100vh;display:flex;flex-direction:column;background:#323639;color:white;font:14px sans-serif';
 const toolbar=doc.createElement('div');toolbar.style.cssText='display:flex;align-items:center;gap:20px;padding:12px 20px';
 const title=doc.createElement('span');title.textContent=filename;title.style.flex='1';
 const download=doc.createElement('a');download.textContent='Download PDF';download.href=url;download.download=filename;download.style.cssText='color:white;padding:8px';
 const print=doc.createElement('button');print.textContent='Print';print.style.cssText='padding:8px 16px;cursor:pointer';
 const viewer=doc.createElement('iframe');viewer.title=invoiceNumber||'Invoice';viewer.src=url+'#toolbar=0';viewer.style.cssText='width:100%;flex:1;border:0';
 print.onclick=()=>{viewer.contentWindow.focus();viewer.contentWindow.print();};
 toolbar.append(title,download,print);doc.body.append(toolbar,viewer);
 // Keep the URL alive for the PDF viewer's later download button.
 const timer=window.setInterval(()=>{if(popup.closed){URL.revokeObjectURL(url);window.clearInterval(timer);}},2000);
}
