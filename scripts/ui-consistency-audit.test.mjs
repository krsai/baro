import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {auditUi} from './check-ui-consistency.mjs';

test('UI audit distinguishes preview actions and free-text suggestions from paging and record lookups',()=>{
 const directory=mkdtempSync(join(tmpdir(),'baro-ui-audit-'));
 try{
  writeFileSync(join(directory,'Fixture.jsx'),`import {Autocomplete} from '@mui/material';
   export default function Fixture(){return <>
    <Stack><Button disabled={busy} onClick={()=>preview(item)}>{a.openFile}</Button><Button disabled={busy}>{a.download}</Button></Stack>
    <Stack><Button disabled={first}>{t.previous}</Button><Button disabled={last}>{t.next}</Button></Stack>
    <Stack><Button disabled={first} aria-label={t.previousPage}><ArrowBack/></Button><Button disabled={last} onClick={goNextPage}><ArrowForward/></Button></Stack>
    <Autocomplete freeSolo/><Autocomplete freeSolo={true}/><Autocomplete freeSolo={false}/><Autocomplete/>
   </>;}`);
  writeFileSync(join(directory,'ShippingCargoRows.jsx'),`import {Autocomplete} from '@mui/material';function ShippingCargoOptionField(){return <Autocomplete options={['20','40']}/>;}export function OtherRecordPicker(){return <Autocomplete/>;} `);
  const result=auditUi(directory);
  assert.equal(result.inlinePagination.length,2,'text and icon previous/next buttons remain detected');
  assert.equal(result.muiAutocomplete.length,3,'record pickers remain detected, including freeSolo=false and unrelated pickers in the container module');
 }finally{rmSync(directory,{recursive:true,force:true});}
});
