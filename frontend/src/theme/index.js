import { standardUi, compactUi } from './ui';
import FieldFeedback from '../components/FieldFeedback';
import ActionTextRoot from '../components/ActionTextRoot';
import BusinessTextInput,{BusinessInputLabel} from '../components/BusinessTextInput';
import {actionRowBase,responsiveTableStyles,tableActionStyles} from './tableLayout';
import {resultTableContainerSx} from '../components/ResultViewport';
import { getLabelPalette, LABEL_PALETTE } from './labelPalette';
import { createTheme } from '@mui/material/styles';
import { createAutocompleteFilterOptions } from '../utils/autocompleteSearch';

export function createAppTheme(variant='standard'){
const ui=variant==='compact'?compactUi:standardUi;
const baseTheme = createTheme({
  palette: {
    mode: 'light',
    primary: {
      main: '#0066cc',
    },
    secondary: {
      main: '#555',
    },
    background: {
      default: '#F5F6F8',
      paper: '#FFFFFF',
    },
    text: {
      primary: '#212121', // Darker for better contrast
      secondary: '#616161', // Softer grey
    },
    divider: '#E0E0E0',
  },
  shape: {
    borderRadius: 6, // Rounded corners for a modern look
  },
  typography: {
    fontFamily: '"Noto Sans KR", "Inter", "Roboto", "Helvetica", "Arial", sans-serif',
    fontSize: 14, // Slightly larger base font size for readability
    h1: { fontSize: '2.5rem', fontWeight: 700 },
    h2: { fontSize: '2rem', fontWeight: 600 },
    h3: { fontSize: '1.75rem', fontWeight: 600 },
    h4: { fontSize: '1.5rem', fontWeight: 600 },
    h5: { fontSize: '1.25rem', fontWeight: 700, lineHeight: 1.4 },
    h6: { fontSize: '1.1rem', fontWeight: 600 },
    body1: { fontSize: '1rem' },
    body2: { fontSize: '0.875rem' },
    button: {
      textTransform: 'none',
      fontWeight: 600,
    },
  },
  spacing: variant==='compact'?6:8, // Shared density grid
  transitions: {
    // Re-enable transitions for a smoother feel
    easing: {
      easeInOut: 'cubic-bezier(0.4, 0, 0.2, 1)',
    },
    duration: {
      enteringScreen: 225,
      leavingScreen: 195,
    },
  },
  components: {
    MuiFormHelperText: {defaultProps:{component:FieldFeedback}},
    MuiPaper: {
      styleOverrides: {
        root: {
          elevation: 0,
        },
      },
      defaultProps: {
        elevation: 0,
      },
    },
    MuiAppBar: {
      styleOverrides: {
        root: {
          elevation: 0,
          borderBottom: '1px solid #E0E0E0',
          backgroundColor: '#FFFFFF',
        },
      },
      defaultProps: {
        elevation: 0,
      },
    },
    MuiDrawer: {
      styleOverrides: {
        paper: {
          borderRight: '1px solid #E0E0E0',
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          padding: '6px 16px', // More generous padding
        },
      },
      defaultProps: {
        disableElevation: true,
      },
    },
    MuiTableCell: {
      styleOverrides: {
        root: {
          padding: '12px 16px', // Better padding
          borderBottom: '1px solid #E0E0E0',
        },
        head: {
          fontWeight: 600,
          backgroundColor: '#F5F6F8',
        },
      },
    },
    MuiIconButton: {
      styleOverrides: {
        root: {
          padding: '8px',
        },
      },
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: 6, // Use global radius
        },
      },
    },
    MuiCard: {
      defaultProps: {
        elevation: 0,
      },
      styleOverrides: {
        root: {
           // borderRadius will be inherited from shape
        },
      },
    },
    MuiInputBase: {
      styleOverrides: {
        root: {
          fontSize: ui.control.fontSize,
        },
      },
    },
    MuiPickersInputBase: {
      styleOverrides: {
        root: {
          fontSize: ui.control.fontSize,
          lineHeight: 1.4375,
          fontFamily: 'inherit',
          fontWeight: 400,
        },
        input: {
          fontSize: ui.control.fontSize,
          lineHeight: 1.4375,
          fontFamily: 'inherit',
          fontWeight: 400,
        },
        sectionContent: {
          fontSize: ui.control.fontSize,
          lineHeight: 1.4375,
          fontFamily: 'inherit',
          fontWeight: 400,
        },
      },
    },
    MuiPickersSectionList: {
      styleOverrides: {
        root: {
          fontSize: ui.control.fontSize,
          lineHeight: 1.4375,
          fontFamily: 'inherit',
          fontWeight: 400,
        },
        sectionContent: {
          fontSize: ui.control.fontSize,
          lineHeight: 1.4375,
          fontFamily: 'inherit',
          fontWeight: 400,
        },
      },
    },
    MuiAutocomplete: {
      defaultProps: {
        slotProps: { listbox: state => ({ 'aria-multiselectable': state.multiple || undefined }) },
        openOnFocus: false,
        autoSelect: false,
        autoHighlight: false,
        selectOnFocus: true,
        filterOptions: createAutocompleteFilterOptions(),
      },
    },
    MuiTextField: {
      defaultProps: {
        slots:{input:BusinessTextInput,inputLabel:BusinessInputLabel},
        variant: 'outlined',
        size: 'small',
      },
    },
    MuiFormControl: {
      defaultProps: {
        size: 'small',
      },
    },
    MuiSelect: {
      defaultProps: {
        variant: 'outlined',
        size: 'small',
      },
    },
    MuiDateField: {
      defaultProps: {
        format: 'YYYY-MM-DD',
      },
    },
    MuiPickersTextField: {
      defaultProps: {
        variant: 'outlined',
        size: 'small',
      },
    },
    MuiInput: {
      styleOverrides: {
        root: {
          '&:before': {
            borderBottom: '1px solid rgba(0, 0, 0, 0.42)',
          },
          '&:hover:not(.Mui-disabled):before': {
            borderBottom: '1px solid rgba(0, 0, 0, 0.87)',
          },
          '&.Mui-focused:after': {
            borderBottom: `2px solid #0066cc`,
          },
        },
      },
    },
    MuiTabs: {
      styleOverrides: {
        root: {
          minHeight: 'unset',
          paddingLeft: '4px', // Add 4px left padding to the entire tab container
          paddingTop: '4px', // Add 4px top padding to the entire tab container
        },
        indicator: {
          display: 'none',
        },
        flexContainer: {
          // Gap will be managed by Tab's marginRight
        },
      },
    },
    MuiTab: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          minWidth: 'unset',
          minHeight: 38,
          padding: '4px 12px 6px 12px',
          marginRight: '4px',
          borderRadius: '8px 8px 0 0',
          color: 'rgba(0, 0, 0, 0.85)',
          backgroundColor: '#f0f0f0',
          border: '1px solid #e8e8e8',
          borderBottom: 'none',
          '&:hover': {
            backgroundColor: '#e6e6e6',
          },
          '&.Mui-selected': {
            color: '#0066cc', // Use primary color for selected tab
            backgroundColor: '#fff',
            border: '1px solid #e8e8e8',
            borderBottomColor: '#fff',
          },
          transition: 'all 0.2s ease-in-out',
        },
      },
    },
    MuiToggleButtonGroup: {
      styleOverrides: {
        root: {
          backgroundColor: '#f4f4f5',
          padding: '4px',
          borderRadius: '8px',
        },
        grouped: {
          border: 0,
          '&.Mui-disabled': {
            border: 0,
          },
          '&:not(:first-of-type)': {
            borderRadius: '6px',
            borderLeft: 'none',
            marginLeft: '4px',
          },
          '&:first-of-type': {
            borderRadius: '6px',
          },
        },
      },
    },
    MuiToggleButton: {
      defaultProps: { disableFocusRipple: true },
      styleOverrides: {
        root: ({ theme }) => ({
          textTransform: 'none',
          color: theme.palette.text.secondary,
          fontWeight: 600,
          padding: '6px 24px',
          minWidth: 100,
          '&:focus': {
            outline: `2px solid ${theme.palette.primary.main}`,
            outlineOffset: '2px',
            position: 'relative',
            zIndex: 1,
          },
          border: 'none',
          borderRadius: '6px',
          '&.Mui-selected': {
            backgroundColor: '#FFFFFF',
            color: theme.palette.primary.main,
            boxShadow: '0px 1px 2px rgba(0, 0, 0, 0.12)',
            '&:hover': {
              backgroundColor: '#FFFFFF',
            },
          },
          '&:hover': {
            backgroundColor: 'rgba(0, 0, 0, 0.04)',
          },
        }),
      },
    },
  },
});

// Global component defaults: every business list inherits the same design.
const inputSurface = {
  backgroundColor: ui.color.surface,
  borderRadius: ui.radius.control,
  '&:hover': { backgroundColor: ui.color.surface },
  '&.Mui-focused': { backgroundColor: ui.color.surface },
};
// Text, select, lookup and picker fields share the same outline in every state.
const outlinedSurface = outline => ({
  ...inputSurface,
  ['& ' + outline]: { border: '1px solid ' + ui.color.inputBorder },
  ['&:hover ' + outline]: { borderColor: ui.color.inputBorder },
  ['&.Mui-focused ' + outline]: { border: '2px solid ' + ui.color.primary },
  ['&.Mui-disabled ' + outline]: { border: '1px solid ' + ui.color.inputBorder },
  ['&.Mui-error ' + outline]: { borderColor: baseTheme.palette.error.main },
  '&.Mui-disabled': { backgroundColor: ui.color.header },
});
// Tone only: retain the pickers' dimensions, circular days and navigation layout.
const calendarChoice = {
  color: ui.color.text,
  '&:hover': { backgroundColor: getLabelPalette('blue').background },
  '&.Mui-focusVisible': { backgroundColor: getLabelPalette('blue').background },
  '&.Mui-selected': {
    backgroundColor: getLabelPalette('blue').background,
    color: getLabelPalette('blue').text,
    '&:hover, &:focus': { backgroundColor: getLabelPalette('blue').border },
  },
  '&.Mui-disabled': { color: baseTheme.palette.text.disabled },
};
const theme = createTheme(baseTheme, {
  palette: {
    primary: { main: ui.color.primary },
    secondary: { main: '#475569' },
    background: { default: ui.color.canvas, paper: ui.color.surface },
    text: { primary: ui.color.text, secondary: ui.color.muted },
    divider: ui.color.border,
  },
  shape: { borderRadius: ui.radius.control },
  typography: {
    body1: { fontSize: ui.typography.bodyFontSize, lineHeight: 1.5 },
    body2: { fontSize: ui.typography.bodyFontSize, lineHeight: 1.5 },
    caption: { fontSize: ui.typography.captionFontSize },
    h5: { fontSize: ui.typography.titleFontSize, fontWeight: ui.typography.titleFontWeight, letterSpacing: ui.typography.titleLetterSpacing },
    subtitle1: { fontSize: '0.875rem' },
    subtitle2: { fontSize: ui.typography.bodyFontSize },
    h6: { fontSize: '0.9375rem', fontWeight: 650, letterSpacing: '-0.02em' },
  },
  components: {
    MuiCssBaseline: { styleOverrides: {
      ...tableActionStyles(ui),
      ...actionRowBase,
      'input.MuiInputBase-input:not(:focus)': {minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'},
      'input.MuiInputBase-input:focus': {textOverflow:'clip'},
      '[data-action-text]': {display:'block',minWidth:0,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'},
      '.MuiButton-startIcon, .MuiButton-endIcon, .MuiTab-iconWrapper': {flexShrink:0},
      '.MuiTypography-root, .MuiTableCell-root': {minWidth:0,textOverflow:'ellipsis'},
      '.MuiTypography-noWrap, .MuiSelect-select, .MuiChip-label': {overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'},

      '[data-record-interaction="open"]': {cursor: 'pointer'},
      '[data-record-interaction="open"][aria-disabled="true"]': {cursor: 'default'},
      '[data-record-interaction="open"]:focus-visible': {outline: `2px solid ${ui.color.primary}`, outlineOffset: -2},
      '[data-record-interaction="open"][data-record-selected="true"], [data-record-interaction="open"][data-record-selected="true"]:hover': {
        backgroundColor: `${getLabelPalette('blue').background} !important`,
        '--table-row-background': getLabelPalette('blue').background,
      },
      '[data-record-selected="true"] > [data-table-actions]': {backgroundColor: `${getLabelPalette('blue').background} !important`},
      // Use final domain states, never pending cancellation requests.
      '[data-cancelled="true"] > td:not([data-table-actions]), [data-cancelled="true"] > td:not([data-table-actions]) :is(p,span,a,button,div,h1,h2,h3,h4,h5,h6,strong,b,small,em), [data-cancelled-content="true"]': {
        textDecorationLine: 'line-through',
      },
      ':root': {
        ...Object.fromEntries(Object.entries(LABEL_PALETTE).flatMap(([tone, colors]) =>
          Object.entries(colors).map(([role, value]) => [`--label-${tone}-${role}`, value]))),
        '--color-text-muted': ui.color.muted,
        '--color-surface': ui.color.surface,
        '--ui-panel-radius': `${ui.radius.panel}px`,
        '--ui-control-radius': `${ui.radius.control}px`,
        '--ui-control-height': `${ui.control.height}px`,
        '--ui-navigation-height': variant==='compact'?'34px':'42px',
        '--ui-tab-height':variant==='compact'?'34px':'40px',
        '--ui-body-font-size': ui.typography.bodyFontSize,
        '--ui-caption-font-size': ui.typography.captionFontSize,
        '--ui-title-font-size': ui.typography.titleFontSize,
        '--ui-section-gap': ui.layout.sectionGap,
        '--ui-page-padding-xs': ui.layout.pagePadding.xs,
        '--ui-page-padding-sm': ui.layout.pagePadding.sm,
        '--ui-page-gap': ui.layout.pageGap,
        '--ui-header-gap': ui.layout.headerGap,
        '--ui-search-padding':ui.search.padding,
        '--ui-search-header-height':ui.search.headerHeight+'px',
        '--ui-panel-padding': ui.layout.panelPadding,
        '--ui-total-font-size': ui.typography.totalFontSize,
        '--ui-control-font-size': ui.control.fontSize,
        '--ui-control-line-height': ui.control.lineHeight,
        '--ui-table-font-size': ui.table.fontSize,
        '--ui-table-row-height': ui.table.rowHeight+'px',
        '--ui-table-small-row-height': ui.table.smallRowHeight+'px',
        '--ui-table-padding': ui.table.cellPadding,
        '--ui-table-compact-padding': ui.table.compactPadding,
        '--color-primary': ui.color.primary,
        '--color-text-dark': ui.color.text,
        '--color-background-light': ui.color.canvas,
        '--color-background-dark': ui.color.header,
        '--color-border': ui.color.border,
        '--color-table-hover': ui.color.hover,
      },
      body: { WebkitFontSmoothing: 'antialiased' },
      '*': { scrollbarWidth: 'thin', scrollbarColor: '#cdd5df transparent' },
      '*:focus-visible': { outline: '2px solid #2878f0', outlineOffset: 3 },
      '@media (prefers-reduced-motion: reduce)': {
        '*, *::before, *::after': { animationDuration: '0.01ms !important', transitionDuration: '0.01ms !important' },
      },
    } },
    MuiChip: { styleOverrides: {
      root: ({ ownerState, theme }) => {
        const palette = getLabelPalette(ownerState.color);
        return {
          backgroundColor: palette.background,
          color: palette.text,
          borderColor: palette.border,
          borderRadius: 999,
          fontWeight: 600,
          fontSize: ui.typography.captionFontSize,
          '&:hover': { backgroundColor: palette.background },
          '&.MuiChip-clickable:hover, &.Mui-focusVisible': {
            backgroundColor: palette.background,
            boxShadow: `inset 0 0 0 1px ${palette.border}`,
          },
          '& .MuiChip-icon': { color: 'inherit' },
          '& .MuiChip-deleteIcon': { color: palette.text, opacity: 0.65, '&:hover': { color: palette.text, opacity: 1 } },
          '&.Mui-disabled': { backgroundColor: getLabelPalette('default').background, color: theme.palette.text.disabled, opacity: 0.6 },
        };
      },
      sizeSmall: { height: 22 },
      labelSmall: { paddingLeft: 9, paddingRight: 9 },
    } },
    MuiPaper: { styleOverrides: { outlined: { borderColor: ui.color.border } } },
    MuiAppBar: { styleOverrides: { root: { boxShadow: 'none', borderColor: ui.color.border } } },
    MuiDrawer: { styleOverrides: { paper: { borderColor: ui.color.border } } },
    MuiCard: { styleOverrides: { root: { border: '1px solid ' + ui.color.border, borderRadius: ui.radius.panel, boxShadow: ui.shadow } } },
    MuiButton: { defaultProps:{component:ActionTextRoot}, styleOverrides: {
      root: { borderRadius: ui.radius.control, height: ui.control.height, minHeight: ui.control.height, padding: '0 15px', fontSize: ui.control.fontSize, lineHeight: ui.control.lineHeight },
      outlined: { borderColor: ui.color.inputBorder },
    } },
    MuiIconButton: { styleOverrides: {
      sizeSmall: { width: ui.control.iconSmallHeight, height: ui.control.iconSmallHeight, padding: 4 },
      sizeMedium: { width: ui.control.height, height: ui.control.height, padding: 6 },
      sizeLarge: { width: ui.control.iconLargeHeight, height: ui.control.iconLargeHeight, padding: 8 },
    } },
    MuiTable: {styleOverrides:{root:responsiveTableStyles}},
    MuiTableContainer: { styleOverrides: { root: { backgroundColor: ui.color.surface, borderRadius: ui.radius.control,...resultTableContainerSx } } },
    MuiTableCell: { styleOverrides: {
      root: { height: ui.table.rowHeight, boxSizing: "border-box", padding: ui.table.cellPadding, borderBottom: '1px solid ' + ui.color.border, fontSize: ui.table.fontSize, lineHeight: ui.control.lineHeight, verticalAlign:'middle', fontVariantNumeric: 'tabular-nums' },
      sizeSmall: { height: ui.table.smallRowHeight, padding: ui.table.compactPadding },
      head: { backgroundColor: ui.color.header, color: ui.color.muted, fontWeight: 600, fontSize: ui.typography.captionFontSize, whiteSpace: 'nowrap' },
      stickyHeader: { backgroundColor: ui.color.header },
    } },
    MuiTableRow: { styleOverrides: { root: {
      '&.MuiTableRow-hover:hover': { backgroundColor: ui.color.hover },
      '&.Mui-selected,&.Mui-selected:hover': { backgroundColor: getLabelPalette('blue').background },
    } } },
    MuiTablePagination: { styleOverrides: { root: { color: ui.color.muted }, toolbar: { minHeight: 52 } } },
    MuiOutlinedInput: { styleOverrides: { root: {
      ...outlinedSurface('.MuiOutlinedInput-notchedOutline'),
      minHeight: ui.control.height,
      '&:not(.MuiInputBase-multiline):not(.MuiAutocomplete-inputRoot)': { height: ui.control.height },
    }, input: { fontSize: ui.control.fontSize, lineHeight: ui.control.lineHeight, height: ui.control.lineHeight, padding: ui.control.inputPadding, '&.MuiInputBase-inputMultiline': { height: 'auto', padding: 0 } },
    } },
    MuiInputLabel: { styleOverrides: { root: {
      fontSize: ui.control.fontSize, lineHeight: ui.control.lineHeight,
      '&.MuiInputLabel-outlined:not(.MuiInputLabel-shrink)': { transform: `translate(14px, ${(ui.control.height - 20) / 2}px) scale(1)`, '@media (pointer:coarse)': { transform: `translate(14px, ${(Math.max(36, ui.control.height) - 20) / 2}px) scale(1)` } },
    } } },
    MuiToggleButtonGroup: { styleOverrides: { root: {
      boxSizing: 'border-box', height: ui.control.height, padding: 2, alignItems: 'center',
      '& .MuiToggleButtonGroup-grouped': { boxSizing: 'border-box', height: '100%', minHeight: 0, paddingTop: 0, paddingBottom: 0 },
      '&.MuiToggleButtonGroup-vertical': { height: 'auto', '& .MuiToggleButtonGroup-grouped': { height: ui.control.height } },
      '@media (pointer:coarse)': { height: Math.max(36, ui.control.height), '&.MuiToggleButtonGroup-vertical': { height: 'auto' } },
    } } },
    MuiToggleButton: { defaultProps: { component:ActionTextRoot, disableFocusRipple: true }, styleOverrides: { root: { fontSize: ui.control.fontSize, lineHeight: ui.control.lineHeight, minHeight: ui.control.height, paddingTop: 0, paddingBottom: 0, '&:focus': { outline: `2px solid ${ui.color.primary}`, outlineOffset: '2px', position: 'relative', zIndex: 1 }, '&.Mui-selected': { backgroundColor: ui.color.primary, color: '#fff', '&:hover': { backgroundColor: ui.color.primary } } } } },
    MuiFormControlLabel: { styleOverrides: { root: { minHeight: ui.control.height, alignItems: 'center', marginTop: 0, marginBottom: 0 }, label: { fontSize: ui.control.fontSize, lineHeight: ui.control.lineHeight } } },
    MuiInputBase: { styleOverrides: { root: { fontSize: ui.control.fontSize, lineHeight: ui.control.lineHeight } } },
    MuiMenu: { styleOverrides: { paper: { border: `1px solid ${ui.color.border}`, boxShadow: '0 8px 24px rgba(16, 24, 40, 0.08)' } } },
    MuiMenuItem: { defaultProps: { onMouseMove: event => { if (!event.buttons && event.currentTarget.getAttribute('aria-disabled') !== 'true' && document.activeElement !== event.currentTarget) event.currentTarget.focus({ preventScroll: true }); } }, styleOverrides: { root: {
      minHeight: 32, lineHeight: ui.control.lineHeight, color: ui.color.text,
      '&:hover, &.Mui-focusVisible': { backgroundColor: getLabelPalette('blue').background, color: getLabelPalette('blue').text },
      fontSize: ui.control.fontSize,
      '&.Mui-selected': { backgroundColor: getLabelPalette('blue').background, color: getLabelPalette('blue').text },
      '&.Mui-selected:hover': { backgroundColor: getLabelPalette('blue').border },
    } } },
    MuiAutocomplete: { styleOverrides: {
      inputRoot: {
        '&.MuiOutlinedInput-root': { height: 'auto', minHeight: ui.control.height, padding: '2px 8px' },
        '& .MuiAutocomplete-input': { padding: '6px 4px', lineHeight: ui.control.lineHeight },
      },
    } },
    MuiPickersOutlinedInput: { styleOverrides: { root: {
      ...outlinedSurface('.MuiPickersOutlinedInput-notchedOutline'),
      height: ui.control.height,
      color: ui.color.text,
      '& .MuiIconButton-root': { color: ui.color.muted, '&:hover': { backgroundColor: getLabelPalette('blue').background } },
    } } },
    MuiPickersInputBase: { styleOverrides: { root: { fontSize: ui.control.fontSize, lineHeight: ui.control.lineHeight } } },
    MuiPickersSectionList: { styleOverrides: { root: { padding: '8px 0', fontSize: ui.control.fontSize, lineHeight: ui.control.lineHeight } } },
    MuiPickerPopper: { styleOverrides: { paper: {
      backgroundColor: ui.color.surface,
      backgroundImage: 'none',
      border: `1px solid ${ui.color.border}`,
      boxShadow: '0 8px 24px rgba(16, 24, 40, 0.08)',
    } } },
    MuiPickersLayout: { styleOverrides: { root: { backgroundColor: ui.color.surface, color: ui.color.text } } },
    MuiPickersCalendarHeader: { styleOverrides: {
      label: { color: ui.color.text },
      switchViewButton: { color: ui.color.muted },
    } },
    MuiPickersArrowSwitcher: { styleOverrides: { button: { color: ui.color.muted } } },
    MuiDayCalendar: { styleOverrides: { weekDayLabel: { color: ui.color.muted } } },
    MuiPickersDay: { styleOverrides: { root: {
      ...calendarChoice,
      '&.MuiPickersDay-today:not(.Mui-selected)': { borderColor: getLabelPalette('blue').border, color: getLabelPalette('blue').text },
    } } },
    MuiMonthCalendar: { styleOverrides: { button: calendarChoice } },
    MuiYearCalendar: { styleOverrides: { button: calendarChoice } },
    MuiDialog: { defaultProps:{scroll:'paper'}, styleOverrides: {
      // The container already owns the viewport inset.
      paperFullWidth:{width:'100%'},
      paperWidthMd:{maxWidth:ui.dialog.formWidth},
      paperWidthLg:{maxWidth:ui.dialog.wideWidth},
      paperWidthXl:{maxWidth:ui.dialog.documentWidth},
      container:{boxSizing:'border-box',padding:'clamp(12px, 2vw, 24px)'},
      paper:{borderRadius:ui.radius.panel,margin:'0 !important',minWidth:0,minHeight:0,flexShrink:1,maxHeight:'100% !important',display:'flex',flexDirection:'column',overflow:'hidden'},
    } },
    MuiDialogTitle: { styleOverrides: { root: { flexShrink:0, minWidth:0,overflowWrap:'anywhere', position:'sticky', top:0, zIndex:1, backgroundColor:ui.color.surface, padding: ui.dialog.titlePadding, borderBottom: 0,'& > .MuiStack-root':{flexWrap:'wrap',rowGap:ui.layout.actionGap},'@media (max-width:599px)':{padding:'16px 16px 12px'} } } },
    MuiDialogContent: { styleOverrides: { root: { padding: ui.dialog.contentPadding,minWidth:0,minHeight:0,flex:'1 1 auto',overflow:'auto',borderTop:0,borderBottom:0,'.MuiDialogTitle-root + &':{paddingTop:16},'@media (max-width:599px)':{padding:'16px 16px 16px'} }, dividers: { border:0 } } },
    MuiDialogActions: { styleOverrides: { root: { flexShrink:0,minWidth:0, position:'sticky', bottom:0, zIndex:1, backgroundColor:ui.color.surface, justifyContent:'flex-end', flexWrap:'wrap', padding: ui.dialog.actionsPadding,borderTop:0, gap: ui.dialog.actionsGap, '& > :not(style) ~ :not(style)': { marginLeft: 0 },'& > .MuiStack-root':{flexWrap:'wrap',justifyContent:'flex-end',gap:ui.dialog.actionsGap},'@media (max-width:599px)':{padding:'12px 16px 16px'} } } },
    MuiTab: { defaultProps:{component:ActionTextRoot}, styleOverrides: { root: { minWidth:0, color: ui.color.muted, backgroundColor: ui.color.canvas, '&.Mui-selected': { color: ui.color.primary } } } },
  },
});

if(variant!=='compact')return theme;
return createTheme(theme,{shape:{borderRadius:2},palette:{primary:{main:ui.color.primary},background:{default:ui.color.canvas,paper:ui.color.surface},divider:ui.color.border},components:{
 MuiPaper:{styleOverrides:{root:{borderRadius:2,boxShadow:'none'},outlined:{borderColor:ui.color.border}}},
 MuiCard:{styleOverrides:{root:{borderRadius:2,boxShadow:'none'}}},
 MuiAppBar:{styleOverrides:{root:{boxShadow:'none',borderBottom:'1px solid '+ui.color.border,'& .MuiToolbar-root':{minHeight:48}}}},
 MuiDrawer:{styleOverrides:{paper:{backgroundColor:'#243747',color:'#e3ebf2',borderRight:'1px solid #182b3b','& .MuiListItemIcon-root, & .MuiSvgIcon-root':{color:'inherit'},'& .MuiTypography-caption':{color:'#b7c8d7'},'&& .MuiListItemButton-root':{borderRadius:0,margin:'1px 0',paddingTop:3,paddingBottom:3,color:'inherit','&:hover':{backgroundColor:'#314d63'},'& .MuiListItemIcon-root':{color:'inherit'},'&.Mui-disabled':{color:'#9eafbd',opacity:.65},'&.Mui-selected':{backgroundColor:'#1769aa',color:'#fff',boxShadow:'inset 3px 0 #71c4ff','&:hover':{backgroundColor:'#1c78bd'}}}}}},
 MuiTableCell:{styleOverrides:{head:{backgroundColor:ui.color.header,color:ui.color.heading,borderBottom:'1px solid #aebdcb',fontWeight:700},body:{borderBottom:'1px solid #dce3ea'}}},
 MuiDialogTitle:{styleOverrides:{root:{backgroundColor:'#f0f4f8',borderBottom:'1px solid '+ui.color.border}}},
 MuiDialogActions:{styleOverrides:{root:{borderTop:'1px solid '+ui.color.border,backgroundColor:'#f6f8fa'}}},

 MuiCssBaseline:{styleOverrides:{'@media (pointer:coarse)':{':root':{'--ui-control-height':'36px','--ui-navigation-height':'42px','--ui-tab-height':'40px'}}}},
 MuiOutlinedInput:{styleOverrides:{root:{'@media (pointer:coarse)':{minHeight:36,'&:not(.MuiInputBase-multiline):not(.MuiAutocomplete-inputRoot)':{height:36}}}}},
 MuiPickersOutlinedInput:{styleOverrides:{root:{'@media (pointer:coarse)':{height:36}}}},
 MuiPickersSectionList:{styleOverrides:{root:{padding:'6px 0'}}},
 MuiTab:{styleOverrides:{root:{borderRadius:'3px 3px 0 0',minHeight:32,padding:'3px 10px 5px'}}},
 MuiToggleButtonGroup:{styleOverrides:{root:{padding:2,borderRadius:3},grouped:{'&:first-of-type,&:not(:first-of-type)':{borderRadius:2}}}},
 MuiToggleButton:{styleOverrides:{root:{minWidth:80,padding:'4px 12px',borderRadius:2}}},
 MuiAccordionSummary:{styleOverrides:{root:{minHeight:36,'&.Mui-expanded':{minHeight:36}},content:{margin:'8px 0','&.Mui-expanded':{margin:'8px 0'}}}},
 MuiButton:{styleOverrides:{root:{padding:'0 12px','@media (pointer:coarse)':{minHeight:40,height:'auto'}}}},
 MuiIconButton:{styleOverrides:{root:{'@media (pointer:coarse)':{minHeight:36,minWidth:36}}}},
}});
}
export const appThemes={standard:createAppTheme('standard'),compact:createAppTheme('compact')};
export default appThemes.standard;
