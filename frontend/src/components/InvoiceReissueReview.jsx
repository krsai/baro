import React from 'react';
import {Box, Button, Table, TableBody, TableCell, TableContainer, TableHead, TableRow} from '@mui/material';
import {approvalPresentationText} from '../utils/approvalPresentation.mjs';

function Value({row}) {
  if (!row) return '—';
  const {before,after,changed,added,removed}=row;
  return <Box component="span" data-approval-field={row.key} sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>
    {!added && <Box component="span" data-approval-comparison="before"
      sx={changed?{color:'text.secondary',textDecoration:'line-through'}:undefined}>{before === '' ? '—' : before}</Box>}
    {changed && !removed && <Box component="strong" data-approval-comparison="after" sx={{color:'error.main'}}>
      {added?'':' → '}{after === '' ? '—' : after}
    </Box>}
  </Box>;
}

export default function InvoiceReissueReview({rows,languageCode}) {
  const t=approvalPresentationText[languageCode]||approvalPresentationText.en;
  const lines=new Map(), fields=[], labels=new Map();
  for (const row of rows) {
    if (!row.group) {
      if (row.changed || row.key==='invoice-total') fields.push(row);
      continue;
    }
    const field=row.key.slice(row.key.lastIndexOf(':')+1);
    if (!lines.has(row.group)) lines.set(row.group,new Map());
    lines.get(row.group).set(field,row);
    if (field!=='remark' && field!=='vatRate' || row.changed) labels.set(field,row.label);
  }
  const [expanded,setExpanded]=React.useState(false);
  const changedLines=Array.from(lines).filter(([,cells])=>Array.from(cells.values()).some(row=>row.changed));
  const visible=expanded?Array.from(lines):changedLines;
  const showAll=({ko:'전체 항목 보기',vi:'Xem tất cả',en:'Show all items'})[languageCode]||'Show all items';
  const hasContext=visible.some(([,cells])=>cells.values().next().value.context);
  const columns=['code','description','currency','quantity','unit','unitPrice','vatRate','amount','remark'].filter(key=>labels.has(key));
  const align=key=>['quantity','unitPrice','vatRate','amount'].includes(key)?'right':'left';
  const summary=row=><Box key={row.key} sx={{display:'flex',gap:1,flexWrap:'wrap',py:.5,justifyContent:row.key==='invoice-total'?'flex-end':'start'}}>
    <b>{row.label}</b><Value row={row}/>
  </Box>;
  return <Box data-testid="approval-changes" sx={{typography:'body2',fontVariantNumeric:'tabular-nums',minWidth:0}}>
    <Box sx={{color:'text.secondary',mb:1}}><s>{t.before}</s> → <Box component="strong" color="error.main">{t.after}</Box></Box>
    {fields.filter(row=>!['invoice-total','invoice-notes'].includes(row.key)).map(summary)}
    {changedLines.length<lines.size && <Button size="small" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      {expanded?t.changes:showAll} ({expanded?changedLines.length:lines.size})
    </Button>}
    {!!visible.length && <TableContainer sx={{maxHeight:'48vh'}}>
      <Table data-table-kind="review" stickyHeader size="small" aria-label={t.items} sx={{'& td, & th':{px:1,py:.75}}}>
        <TableHead><TableRow><TableCell>#</TableCell>{hasContext && <TableCell>{t.items}</TableCell>}
          {columns.map(key=><TableCell key={key} align={align(key)}>{labels.get(key)}</TableCell>)}
        </TableRow></TableHead>
        <TableBody>{visible.map(([id,cells])=>{
          const first=cells.values().next().value;
          return <TableRow key={id}>
            <TableCell>{first.lineNumber}{first.added?' +':first.removed?' −':''}</TableCell>
            {hasContext && <TableCell sx={{minWidth:120}}>{first.context||'—'}</TableCell>}
            {columns.map(key=>{
              const row=cells.get(key);
              return <TableCell key={key} align={align(key)} sx={{bgcolor:row?.changed?'action.hover':undefined,
                ...(align(key)==='right'?{'& span':{whiteSpace:'nowrap',overflowWrap:'normal'}}:{minWidth:64})}}>
                <Value row={row}/>
              </TableCell>;
            })}
          </TableRow>;
        })}</TableBody>
      </Table>
    </TableContainer>}
    {fields.filter(row=>['invoice-total','invoice-notes'].includes(row.key)).map(summary)}
  </Box>;
}
