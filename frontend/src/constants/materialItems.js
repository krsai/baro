import {bundleSpecLabel} from './materialConversion.js';
export const materialRepresentativeUnitText={ko:'대표 단위',en:'Reporting unit',vi:'Đơn vị tổng hợp'};
import {rowActionsText} from './rowActions.js';
import {windingSpecLabel,windingUnitLabel} from '../utils/materialWinding.mjs';
export const materialItemText={
 ko:{invalid:'필수 자재 항목과 양수 치수(L·W·H)를 확인해 주세요.',title:'자재 품목',add:'자재 등록',select:'자재 품목 선택',name:'품명',code:'기본 코드',customer:'고객',owner:'소유자',spec:'규격',color:'색상',unit:'단위',search:'품명·코드·규격 검색',empty:'등록된 자재가 없습니다.',save:'저장',cancel:'취소',retry:'재시도',failed:'자재를 불러오거나 저장하지 못했습니다.',saved:'자재를 등록했습니다.',required:'등록된 자재 품목을 선택해 주세요.',duplicate:'같은 이름과 규격의 자재가 이미 등록되어 있습니다.',changed:'자재 설정이 변경되었습니다. 목록을 다시 열어 확인해 주세요.'},
 en:{invalid:'Check required material fields and positive L/W/H dimensions.',title:'Material item',add:'Register material',select:'Select material item',name:'Item name',code:'Base code',customer:'Customer',owner:'Owner',spec:'Specification',color:'Color',unit:'Unit',search:'Search name, code or specification',empty:'No registered materials.',save:'Save',cancel:'Cancel',retry:'Retry',failed:'Could not load or save materials.',saved:'Material registered.',required:'Select a registered material item.',duplicate:'A material with this name and specification already exists.',changed:'Material settings changed. Reopen the list and review.'},
 vi:{invalid:'Kiểm tra các trường bắt buộc và kích thước L/W/H dương.',title:'Mặt hàng vật tư',add:'Đăng ký danh mục vật tư',select:'Chọn mặt hàng vật tư',name:'Tên mặt hàng',code:'Mã gốc',customer:'Khách hàng',owner:'Chủ sở hữu',spec:'Quy cách',color:'Màu sắc',unit:'Đơn vị',search:'Tìm tên, mã hoặc quy cách',empty:'Chưa có vật tư được đăng ký.',save:'Lưu',cancel:'Hủy',retry:'Thử lại',failed:'Không thể tải hoặc lưu vật tư.',saved:'Đã đăng ký vật tư.',required:'Chọn mặt hàng vật tư đã đăng ký.',duplicate:'Vật tư có cùng tên và quy cách đã được đăng ký.',changed:'Cài đặt vật tư đã thay đổi. Mở lại danh sách để kiểm tra.'},
};
Object.assign(materialItemText.ko, {productSearch:"제품 검색",unit:'단위',variant:'자재 타입',addVariant:'타입 추가',duplicate:'같은 제품과 규격의 자재가 이미 등록되어 있습니다.'});
Object.assign(materialItemText.en, {productSearch:"Product search",unit:'Unit',variant:'Material type',addVariant:'Add type',duplicate:'A material with this product and specification already exists.'});
Object.assign(materialItemText.vi, {productSearch:"Tìm sản phẩm",unit:'Đơn vị',variant:'Loại vật tư',addVariant:'Thêm loại',duplicate:'Danh mục vật tư cùng sản phẩm và quy cách đã được đăng ký.'});
export const materialItemName=(item,lang)=>{const data=item?.data||item||{};return data[lang==='ko'?'nameKo':lang==='vi'?'nameVi':'nameEn']||data.nameEn||data.nameKo||data.nameVi||'';};
Object.assign(materialItemText.ko,{add:'자재 품목 등록',code:'자재 코드'});
Object.assign(materialItemText.en,{add:'Register material item',code:'Material code'});
Object.assign(materialItemText.vi,{add:'Đăng ký mặt hàng vật tư',code:'Mã vật tư'});
Object.assign(materialItemText.ko,{type:'타입',items:'자재 품목',viewItems:'상세 보기',actions:rowActionsText.ko,close:'닫기',noItems:'등록된 자재 품목이 없습니다.'});
Object.assign(materialItemText.en,{type:'Type',items:'Material items',viewItems:'View details',actions:rowActionsText.en,close:'Close',noItems:'No registered material items.'});
Object.assign(materialItemText.vi,{type:'Loại',items:'Mặt hàng vật tư',viewItems:'Xem chi tiết',actions:rowActionsText.vi,close:'Đóng',noItems:'Chưa có mặt hàng vật tư được đăng ký.'});
export const materialItemSpec=item=>{const data=item?.data||item||{},d=data.details||{};return [data.itemAttributeSnapshot?.type?.nameEn,data.color?.code,[d.length,d.width,d.height].filter(Boolean).length?[d.length,d.width,d.height].filter(Boolean).join(' × ')+' mm':'',windingSpecLabel(data,data.unit?.code||'cone')].filter(Boolean).join(' / ');};

export const materialUnitLabel=(unit,attributes,language)=>attributes?.bundle?.direction==='INVERSE'?`${materialItemName(unit,language)}(1 ${attributes.bundle.unit?.code||''} ≈ ${attributes.bundle.quantity} ${unit?.code||''})`:attributes?.bundle?`${materialItemName(unit,language)}(${bundleSpecLabel(attributes,language)})`:windingUnitLabel(unit,attributes,materialItemName(unit,language));
