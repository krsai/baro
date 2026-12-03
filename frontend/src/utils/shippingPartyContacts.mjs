// Current shipment text is a saved one-off snapshot, independent of later master edits.
export function shippingPartyBlock(job,role){
 const d=job.data||{},actual=role==='notify'&&d.notifySameAsConsignee?'consignee':role;
 if(Object.hasOwn(d.workDetails||{},actual))return d.workDetails[actual];
 const p=d[actual+'Party'];
 return typeof d[actual]==='string'?d[actual]:[p?.name,p?.address,p?.contactName,p?.phone,p?.email].filter(Boolean).join('\n');
}
