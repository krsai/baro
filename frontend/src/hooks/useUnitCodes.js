import {useEffect,useState} from 'react';
import {requestJSON} from '../utils/apiClient';
export default function useUnitCodes(category){
 const [codes,setCodes]=useState([]);
 useEffect(()=>{let live=true;setCodes([]);requestJSON('/expense-units?category='+encodeURIComponent(category),{skipCache:true}).then(rows=>{if(live)setCodes(rows.map(row=>row.code));}).catch(()=>{});return()=>{live=false;};},[category]);
 return codes;
}
