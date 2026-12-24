import {displayEntityPhone} from './entityPhone.mjs';

// Only project the two generated SR layouts. Free-form edits stay verbatim.
export function displayShippingParty(data,role,text){
 const actual=role==='notify'&&data.notifySameAsConsignee?'consignee':role;
 const p=data[actual+'Party'];
 if(!p?.phone||(!p.country&&!p.phone.startsWith('+'))||!text)return text;
 const block=(phone,separator)=>[p.name,p.address,[p.contactName,phone,p.email].filter(Boolean).join(separator)].filter(Boolean).join('\n');
 for(const separator of [' / ','\n']){
  if(text===block(p.phone,separator))return block(displayEntityPhone(p.phone,p.country),separator);
 }
 return text;
}

// Current shipment text is a saved one-off snapshot, independent of later master edits.
export function shippingPartyBlock(job,role){
 const d=job.data||{},actual=role==='notify'&&d.notifySameAsConsignee?'consignee':role;
 if(Object.hasOwn(d.workDetails||{},actual))return displayShippingParty(d,role,d.workDetails[actual]);
 const p=d[actual+'Party'];
 const text=typeof d[actual]==='string'?d[actual]:[p?.name,p?.address,p?.contactName,p?.phone,p?.email].filter(Boolean).join('\n');
 return displayShippingParty(d,role,text);
}
