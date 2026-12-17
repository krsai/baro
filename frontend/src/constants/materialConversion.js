export const materialConversionText={
 ko:{invalidWinding:'\uAE38\uC774 \uB2E8\uC704\uC640 1\uAC1C\uB2F9 \uAE38\uC774\uB97C \uD655\uC778\uD574 \uC8FC\uC138\uC694.',spec:'\uADDC\uACA9',representative:'재고 집계 단위',representativeRequired:'자재 현황에 사용할 재고 집계 단위를 선택해 주세요.',length:'1개당 길이',lengthUnit:'길이 단위',bundleQuantity:'1단위당 내용량',bundleUnit:'내용량 단위',bundleSpec:'포장 규격',unconverted:'환산 정보가 없는 기존 재고는 원래 단위로 표시합니다.',notConfigured:'재고 집계 단위를 설정하지 않은 자재는 기존 단위로 표시합니다.',incompatible:'재고 집계 단위로 환산할 수 있는 단위와 규격을 선택해 주세요.',invalidBundle:'포장당 내용량과 측정 단위를 확인해 주세요. 개수는 정수로 입력하세요.'},
 en:{invalidWinding:'Select a supported length unit and a positive length per unit.',spec:'Specification',representative:'Stock reporting unit',representativeRequired:'Select the stock reporting unit for material stock totals.',length:'Length per unit',lengthUnit:'Length unit',bundleQuantity:'Content per unit',bundleUnit:'Content unit',bundleSpec:'Package specification',unconverted:'Legacy stock without conversion information is shown in its original unit.',notConfigured:'Materials without a stock reporting unit retain their original unit.',incompatible:'Select a unit and specification convertible to the stock reporting unit.',invalidBundle:'Enter positive content per package and a measurement unit. Counts must be whole numbers.'},
 vi:{invalidWinding:'Ch\u1ECDn \u0111\u01A1n v\u1ECB chi\u1EC1u d\u00E0i ph\u00F9 h\u1EE3p v\u00E0 chi\u1EC1u d\u00E0i d\u01B0\u01A1ng cho m\u1ED7i \u0111\u01A1n v\u1ECB.',spec:'Quy c\u00E1ch',representative:'Đơn vị tổng hợp tồn kho',representativeRequired:'Chọn đơn vị tổng hợp tồn kho cho tổng tồn kho vật tư.',length:'Chiều dài mỗi đơn vị',lengthUnit:'Đơn vị chiều dài',bundleQuantity:'Lượng chứa mỗi đơn vị',bundleUnit:'Đơn vị lượng chứa',bundleSpec:'Quy cách đóng gói',unconverted:'Tồn kho cũ chưa có thông tin quy đổi được hiển thị theo đơn vị gốc.',notConfigured:'Vật tư chưa có đơn vị tổng hợp tồn kho được hiển thị theo đơn vị gốc.',incompatible:'Chọn đơn vị và quy cách có thể quy đổi sang đơn vị tổng hợp tồn kho.',invalidBundle:'Nhập lượng chứa dương và đơn vị đo cho mỗi kiện. Số cái phải là số nguyên.'}
};
const physicalCodes={length:['M','METER','METRE','CM','MM','KM','YD','YARD','IN','INCH','FT'],area:['M2','SQM','CM2','FT2'],weight:['KG','G','MG','T','TON','LB','OZ'],volume:['M3','CBM','L','LITER','ML'],count:['PCS','PC','EA','PIECE']};
export const materialUnitDimension=unit=>Object.keys(physicalCodes).find(key=>physicalCodes[key].includes(String(unit?.code||'').toUpperCase()))||null;
export const isBundleUnit=unit=>!materialUnitDimension(unit)&&(unit?.categories?.some(category=>['PACKAGING','WINDING','BUNDLE'].includes(category))||['CONE','BUNDLE'].includes(String(unit?.code||'').toUpperCase()));
export const usesLegacyWinding=(unit,winding,bundle)=>Boolean(isBundleUnit(unit)&&winding&&!bundle);
export const validCompositeNumber=value=>typeof value==='string'&&/^\d{1,12}(\.\d{1,4})?$/.test(value)&&Number(value)>0;
export const validBundle=bundle=>Boolean(bundle?.unitId&&validCompositeNumber(bundle.quantity)&&(!bundle.unit||materialUnitDimension(bundle.unit)!=='count'||bundle.direction==='INVERSE'||/^\d+$/.test(bundle.quantity)));
export const validWinding=winding=>Boolean(winding?.unitId?validCompositeNumber(winding.length):validCompositeNumber(winding?.lengthMeters));
export const materialMeasurePresetValues=(presets,unit)=>[...new Set(presets.flatMap(preset=>{
 if(!unit)return [];
 if(typeof preset==='string')return String(unit.code).toLowerCase()==='m'?[preset]:[];
 if(preset?.unitId===unit.id)return [preset.quantity??preset.length];
 return String(unit.code).toLowerCase()==='m'?[preset?.lengthMeters]:[];
}).filter(validCompositeNumber))];
export const bundleSpecLabel=(attributes,language='en')=>{
 const b=attributes?.bundle;
 return b?`${b.quantity}${b.direction==='INVERSE'?' / ':''}${b.unit?.[language==='ko'?'nameKo':language==='vi'?'nameVi':'nameEn']||b.unit?.code||''}`:'';
};
export const materialConversionError=(error,language,fallback)=>{const t=materialConversionText[language]||materialConversionText.en;return ['INVALID_WINDING_SPEC','WINDING_SPEC_REQUIRED'].includes(error?.message)?t.invalidWinding:['INVALID_BUNDLE_SPEC','BUNDLE_SPEC_REQUIRED'].includes(error?.message)?t.invalidBundle:error?.message==='MATERIAL_REPRESENTATIVE_UNIT_REQUIRED'?t.representativeRequired:error?.message==='MATERIAL_UNIT_INCOMPATIBLE'?t.incompatible:fallback;};

export const requiresMaterialMeasure=(unit,reportingUnit)=>Boolean(unit&&(isBundleUnit(unit)||reportingUnit&&materialUnitDimension(unit)!==materialUnitDimension(reportingUnit)));
