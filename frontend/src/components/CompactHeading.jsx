import React from 'react';

const abbreviations = new Map([
  ['quantity', 'Qty'],
  ['số lượng', 'SL'],
  ['đơn vị', 'ĐVT'],
]);

// Only use for quantity and unit-of-measure columns.
export function compactMeasureHeading(label) {
  const short = abbreviations.get(label?.toLowerCase());
  return short ? <abbr title={label} aria-label={label} style={{textDecoration:'none'}}>{short}</abbr> : label;
}
