import {bundleSpecLabel,materialConversionText} from '../constants/materialConversion';
import React from 'react';
import {IconButton,Table,TableCell,TableContainer,TableHead,TableRow} from '@mui/material';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutline';
import {TableActionsCell,TableActionsHeader} from './TableActions';
import {RecordInteractionScope,RecordRow,RecordOpenButton} from './RecordInteraction';
import TableStatusRow from './TableStatusRow';
import DeleteActionButton from './DeleteActionButton';
import {materialVariantManagementText} from '../constants/materialVariantManagement';
import {materialRepresentativeUnitText,materialUnitLabel,materialItemName,materialItemText} from '../constants/materialItems';
import {isWindingUnit,windingSpecLabel} from '../utils/materialWinding.mjs';
import {materialWindingText} from '../constants/materialWinding';
export const materialVariantOwner=(row,language)=>materialItemName(row.attributes?.owner,language)||row.attributes?.owner?.name||'';
export const materialVariantType=(row,language)=>[materialItemName(row.attributes?.type,language),['length','width','height'].map(axis=>row.attributes?.dimensions?.[axis]).filter(Boolean).join(' × ')].filter(Boolean).join(' · ');
export const materialVariantSearch=row=>[row.attributes?.owner?.name,...['owner','type','color'].flatMap(key=>['nameEn','nameKo','nameVi','code'].map(field=>row.attributes?.[key]?.[field])),...Object.values(row.attributes?.dimensions||{}),windingSpecLabel(row.attributes),bundleSpecLabel(row.attributes)].filter(Boolean).join(' ').toLocaleLowerCase();
const purchaseLabels={
 ko:'평균 구매 단가(부가세 포함)',
 en:'Avg. purchase price (incl. VAT)',
 vi:'Đơn giá mua TB (gồm VAT)'
};
export default function MaterialVariantRows({rows,showPurchasePrices=false,languageCode,onEdit,onDelete,onPick,disabled,showCode=false,showName=false,loading=false,error=false,onRetry,editingId,renderEditor,showUnitCategories=false,showRepresentativeUnit=false}){
 const t=materialItemText[languageCode]||materialItemText.en,m=materialVariantManagementText[languageCode]||materialVariantManagementText.en;
 const hasBundle=rows.some(row=>row.attributes?.bundle);
 const hasWinding=rows.some(row=>row.attributes?.winding||row.attributes?.bundle||isWindingUnit(row.unit));
 const interactive=Boolean(onEdit||onPick),columns=(showCode?1:0)+(showName||showCode?1:0)+5+(showPurchasePrices?1:0)+(hasWinding?1:0);
 return <TableContainer sx={{minHeight:0,overflow:'auto',border:1,borderColor:'divider',borderRadius:1}}><Table data-table-kind="records" data-table-layout="fixed" size="small" stickyHeader sx={{width:'100%',tableLayout:'fixed',minWidth:showPurchasePrices?780:showCode?820:showName?720:580}} aria-label={t.items}>
  <TableHead><TableRow>{[...(showCode?[t.code]:[]),...(showName||showCode?[t.name]:[]),t.owner,t.type,t.color,showRepresentativeUnit?(materialRepresentativeUnitText[languageCode]||materialRepresentativeUnitText.en):t.unit,...(hasWinding?[hasBundle?(materialConversionText[languageCode]||materialConversionText.en).spec:(materialWindingText[languageCode]||materialWindingText.en).spec]:[])].map(label=><TableCell key={label} sx={showPurchasePrices&&label===t.type?{width:'23%'}:undefined}>{label}</TableCell>)}{showPurchasePrices&&<TableCell align="right" sx={{width:196,whiteSpace:'normal'}}>{purchaseLabels[languageCode]||purchaseLabels.en}</TableCell>}<TableActionsHeader languageCode={languageCode}/></TableRow></TableHead>
  <RecordInteractionScope>{!loading&&!error&&rows.map(row=><React.Fragment key={row.id}><RecordRow recordKey={row.id} disabled={disabled} openPresentation="inline" openLabel={onPick?t.select:m.edit} onOpen={interactive?()=>onPick?onPick(row):onEdit(row):undefined}>
   {showCode&&<TableCell>{row.base?.code}</TableCell>}{(showName||showCode)&&<TableCell>{materialItemName(row.base||row.baseSnapshot,languageCode)||'—'}</TableCell>}
   <TableCell>{materialVariantOwner(row,languageCode)||'—'}</TableCell><TableCell>{materialVariantType(row,languageCode)||'—'}</TableCell><TableCell>{[row.attributes?.color?.code,materialItemName(row.attributes?.color,languageCode)].filter(Boolean).join(' / ')||'—'}</TableCell><TableCell>{(showRepresentativeUnit?materialItemName(row.reportingUnit,languageCode):materialUnitLabel(row.unit,row.attributes,languageCode))||'—'}</TableCell>
   {hasWinding&&<TableCell>{(row.attributes?.bundle?bundleSpecLabel(row.attributes,languageCode):windingSpecLabel(row.attributes,materialItemName(row.unit,languageCode)||'cone'))||'—'}</TableCell>}
   {showPurchasePrices&&<TableCell align="right" sx={{fontVariantNumeric:'tabular-nums',whiteSpace:'normal'}}>
    {row.purchasePrices?.length?row.purchasePrices.map(({price,currency,unit},index)=><div key={index}>{Number(price).toLocaleString(languageCode,{maximumFractionDigits:4})} {currency} / {materialItemName(unit,languageCode)}</div>):'—'}
   </TableCell>}
   <TableActionsCell languageCode={languageCode} showOpen={false} title={(row.canDelete===false||row.canDelete===undefined&&row.used)?m.inUse:undefined}>
    {onEdit&&<RecordOpenButton iconOnly actionIcon="edit" aria-label={m.edit} disabled={disabled} onOpen={()=>onEdit(row)}/>}{onPick?<IconButton size="small" aria-label={t.select} disabled={disabled} onClick={()=>onPick(row)}><CheckCircleOutlineIcon fontSize="small"/></IconButton>:onDelete&&<DeleteActionButton aria-label={m.remove} disabled={disabled||row.canDelete===false||row.canDelete===undefined&&row.used} onClick={()=>onDelete(row)}/>}
   </TableActionsCell>
  </RecordRow>{editingId===row.id&&<TableRow data-material-item-editor><TableCell colSpan={columns} sx={{p:1}}>{renderEditor?.(row)}</TableCell></TableRow>}</React.Fragment>)}{(loading||error||!rows.length)&&<TableStatusRow colSpan={columns} languageCode={languageCode} loading={loading} error={error} onRetry={onRetry}/>}</RecordInteractionScope>
 </Table></TableContainer>;
}
