import {ui,standardUi} from './ui';
import {getLabelPalette} from './labelPalette';

// Lists fit their viewport before scrolling. Dense matrices and printed
// documents opt out explicitly; editable grids retain their field widths.
const readable='&:not([data-table-layout="wide"]):not([data-table-layout="document"]):not(:has(input:not([type="checkbox"]):not([type="radio"]),textarea,[role="combobox"],[contenteditable="true"]))';
const actionContent=':not([data-table-content]):is([data-table-actions],:has([data-table-action]),:has(> button),:has(> .MuiStack-root > button))';
const actions=`:last-child${actionContent}`;
// :has() cannot be nested, including through :is(). Keep this table-level
// condition flat so browsers apply the action header's sticky/layer rules.
const hasActions='&:has(> tbody > tr:not([data-table-status]) > td:last-child:not([data-table-content])[data-table-actions], > tbody > tr:not([data-table-status]) > td:last-child:not([data-table-content]) [data-table-action], > tbody > tr:not([data-table-status]) > td:last-child:not([data-table-content]) > button, > tbody > tr:not([data-table-status]) > td:last-child:not([data-table-content]) > .MuiStack-root > button)';
// Give rows with pinned actions an opaque base, below page-specific row colors.
// The pinned cell can then inherit the actual row color in every interaction state.
export const actionRowBase = {
 ':where(.MuiTable-root > tbody > tr:not([data-table-status]):has(> td:last-child[data-table-actions], > td:last-child [data-table-action], > td:last-child > button, > td:last-child > .MuiStack-root > button))': {
  backgroundColor: 'var(--table-row-background, var(--color-surface, #fff))',
 },
};
export const reviewRowStyles={
 '--table-row-background':getLabelPalette('red').background,
 backgroundColor:'var(--table-row-background)',
 '& > td':{backgroundColor:'var(--table-row-background)'},
};
export const responsiveTableStyles={
 [readable]:{
  width:'100%',
  '&:not([data-table-layout="fixed"])':{minWidth:'var(--table-readable-min-width, 0px) !important',tableLayout:'auto !important'},
  '&:not([data-table-layout="fixed"]):not([data-table-layout="columns"]) > colgroup > col':{width:'auto !important'},
  '&:not([data-table-layout="fixed"]):not([data-table-layout="columns"]) > :is(thead,tbody) > tr > :is(th,td)':{width:'auto !important',minWidth:0},
  '& > thead > tr > th':{whiteSpace:'normal',overflowWrap:'anywhere'},
  '& > tbody > tr:not([data-table-status]) > td':{overflowWrap:'anywhere'},
  '& > tbody > tr:not([data-table-status]) > td[align="right"]':{whiteSpace:'nowrap'},
  '& > thead > tr > th,& > tbody > tr:not([data-table-status]) > td':{paddingInline:ui.table.fitHorizontalPadding},
 },
 [`& > tbody > tr:not([data-table-status]) > td${actions}`]:{position:'sticky',right:0,zIndex:2,backgroundColor:'var(--table-row-background, inherit)',whiteSpace:'nowrap',textAlign:'right'},
 // The opaque sticky cell paints over the row outline. Include its 1px bottom divider.
 [`& > tbody > tr[data-record-interaction="open"]:focus-visible > td${actions}`]:{
  borderBottomColor:ui.color.primary,
  boxShadow:`inset 0 2px ${ui.color.primary}, inset -2px 0 ${ui.color.primary}, inset 0 -1px ${ui.color.primary}`,
 },
 [`${hasActions} > thead > tr:first-of-type > th:last-child`]:{position:'sticky',right:0,zIndex:3,textAlign:'right'},
 '&.MuiTable-stickyHeader > thead > tr > th':{zIndex:3},
 [`${hasActions}.MuiTable-stickyHeader > thead > tr:first-of-type > th:last-child`]:{zIndex:4},
};

export function tableActionStyles(tokens) {
 // Keep actions including tooltip wrappers within the plain row height.
 const size = tokens.control.iconSmallHeight;
 const cell = ':is(.MuiTable-root,.data-table):not([data-table-layout="document"]) > :is(thead,tbody) > tr:not([data-table-status]) > :is(td,th)';
 const action = ':is(.MuiButton-root,.MuiIconButton-root,.MuiCheckbox-root,.MuiRadio-root)';
 const targets = [
  cell+' > '+action,
  cell+' > :is(span,.MuiStack-root,[data-row-actions]) > '+action,
  cell+' > :is(.MuiStack-root,[data-row-actions]) > span > '+action,
  cell+' > [data-row-actions] > .MuiStack-root > '+action,
  cell+' > [data-row-actions] > .MuiStack-root > span > '+action,
 ];
 return {
  '@media (pointer:coarse)': {
   [cell]: {height:tokens.table.touchRowHeight,paddingBlock:tokens.table.touchPadding},
   [cell+'.MuiTableCell-sizeSmall']: {height:tokens.table.touchSmallRowHeight,paddingBlock:tokens.table.touchSmallPadding},
   // InvoiceSheet uses a nested standard theme, while these global rules use the app theme.
   ['.invoice-sheet '+cell]: {paddingBlock:standardUi.table.touchPadding},
   ['.invoice-sheet '+cell+'.MuiTableCell-sizeSmall']: {paddingBlock:standardUi.table.touchSmallPadding},
   [targets.join(', ')]: {minHeight:44,verticalAlign:'middle','&:not(.MuiButton-root)':{minWidth:44}},
  },
  '@media (pointer:fine)': {
   [targets.join(', ')]: {
    boxSizing:'border-box', verticalAlign:'middle', marginBlock:0, paddingBlock:0,
    minHeight:size, height:'auto',
    '&.MuiButton-root':{minWidth:0,paddingInline:8},
    '&:not(.MuiButton-root)':{width:size,height:size,padding:2},
   },
  },
 };
}
