// Standard main-carriage cost allocation under the Incoterms® 2020 sales rules.
// ICC checklist, pp. 7–11: https://library.iccwbo.org/content/clp/Others/incoterms_2020_checklist_2024-update.pdf
const mainCarriageCost = {
  EXW: 'BUYER', FCA: 'BUYER', FAS: 'BUYER', FOB: 'BUYER',
  CFR: 'SELLER', CIF: 'SELLER', CPT: 'SELLER', CIP: 'SELLER',
  DAP: 'SELLER', DPU: 'SELLER', DDP: 'SELLER',
};

const maritimeOnly = new Set(['FAS', 'FOB', 'CFR', 'CIF']);
export const incotermsOptions = Object.keys(mainCarriageCost);

export const usesIncoterms = (mode, service) => mode !== 'ROAD' && !(mode === 'AIR' && service === 'EXPRESS');

export function incotermsForMode(mode, service) {
  if (!usesIncoterms(mode, service)) return [];
  return incotermsOptions.filter(term => mode === 'SEA' || !maritimeOnly.has(term));
}

export function mainCarriagePayer(term, mode, service) {
  if (!['SEA', 'AIR', 'ROAD'].includes(mode)) return null;
  if (!incotermsForMode(mode, service).includes(term)) return null;
  return mainCarriageCost[term];
}
