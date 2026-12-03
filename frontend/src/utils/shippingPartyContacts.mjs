// Live registered contacts use the current FK projection; private/manual
// parties and explicit work text retain their saved spelling.
export function shippingPartyBlock(job,role){
 const d=job.data||{},actual=role==='notify'&&d.notifySameAsConsignee?'consignee':role;
 const p=d[actual+'Party'],live=job.partyContacts?.[actual];
 if(!live&&Object.hasOwn(d.workDetails||{},actual))return d.workDetails[actual];
 if(!live)return d[actual]||[p?.name,p?.address,p?.contactName,p?.phone,p?.email].filter(Boolean).join('\n');
 return [live.name||p?.name,p?.address,[live.contactName,live.contactPhone,live.email].filter(Boolean).join(' / ')].filter(Boolean).join('\n');
}
