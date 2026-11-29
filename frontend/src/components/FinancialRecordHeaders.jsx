import React from 'react';
import {TableActionsHeader} from './TableActions';
// Headers share typography, numeric alignment and the trailing action contract.
// Callers retain their domain columns and matching body cells.
export default function FinancialRecordHeaders({columns,languageCode,as}){
 return columns.map((column,index)=><TableActionsHeader key={column.key||index} languageCode={languageCode} as={as} when={index===columns.length-1} align={column.numeric?'right':'left'} className={column.className} sx={column.sx}>{column.label??column.title}</TableActionsHeader>);
}
