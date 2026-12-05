import React,{useState} from 'react';
import {Button,Stack} from '@mui/material';
import PortLookup from './ShippingPortLookup';
import ShippingAddressBook from './ShippingAddressBook';
import {shippingEditorText} from '../constants/shippingEditor';

export default function ShippingLocationField({label,value,portCode,details,defaultParty,registeredParty,personLabel,resolveCustomer,onChange,onClose,orgId,customerId,allowPorts,allowTerminals,languageCode,disabled}){
 const [lookup,setLookup]=useState(null);
 const t=shippingEditorText[languageCode]||shippingEditorText.en;
 if(allowPorts)return <PortLookup key={orgId+':'+portCode} optionalTerminal {...{label,value,portCode,onChange,onClose,orgId,languageCode,details,disabled}}/>;
 const current=personLabel?{label:defaultParty?.name||'',address:defaultParty?.address||'',contactName:defaultParty?.contactName||'',phone:defaultParty?.phone||'',country:defaultParty?.country||'',...details,...(value?{address:value}:{})}:value||details?{...details,address:value||''}:defaultParty?{label:defaultParty.name,address:defaultParty.address,contactName:defaultParty.contactName,phone:defaultParty.phone,country:defaultParty.country||''}:{};
 return <><ShippingAddressBook key={orgId} locationLookup={allowTerminals?(apply,blocked)=><Stack direction="row" gap={1} flexWrap="wrap">{['SEA','AIR'].map(kind=><Button key={kind} disabled={blocked} onClick={()=>setLookup({kind,apply})}>{kind==='SEA'?t.searchSeaPort:t.searchAirport}</Button>)}</Stack>:undefined} personLabel={personLabel} resolveCustomer={resolveCustomer} title={label} testId="route-address-dialog" {...{orgId,customerId,languageCode,disabled,onClose}} current={current} registeredParty={registeredParty} onLoad={draft=>{const {address,...contact}=draft;onChange(address.trim(),null,Object.fromEntries(Object.entries(contact).map(([key,v])=>[key,v.trim()])));}}/>{lookup&&<PortLookup label={lookup.kind==='SEA'?t.searchSeaPort:t.searchAirport} kind={lookup.kind} orgId={orgId} languageCode={languageCode} onClose={()=>setLookup(null)} onChange={address=>{lookup.apply(address);setLookup(null);}}/>}</>;
}
