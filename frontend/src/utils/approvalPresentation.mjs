import {evidenceFileName} from './evidenceAttachments.mjs';
import {isLegacyNoEvidence} from './evidenceReference.mjs';
import {accountingCodeDescription} from './accountingCode.mjs';

// Keep the raw snapshots intact. A verified historical absence marker is not a file.
export function approvalEvidenceText(items=[]){
 return items.map(item=>[...new Set([item.reference,evidenceFileName(item)].filter(Boolean))].join(' · ')).join('\n');
}

export function approvalLineEvidenceText(line,documentItems=[]){
 const entry={reference:line?.details?.reference||'',path:line?.details?.evidenceFile||''};
 if(isLegacyNoEvidence(entry))return '';
 if(documentItems.some(item=>(item.reference||'')===entry.reference&&(item.path||'')===entry.path))return '';
 return approvalEvidenceText([entry]);
}

// Match the existing expense editor's accounting-code naming contract. A
// code-only payload omits description; omission does not mean clearing it.
export function approvalExpenseDescription(previous,next){
 if(!next)return undefined;
 if(previous&&previous.transactionCodeId===next.transactionCodeId)return previous.description;
 const code=next.transactionCode;
 return code?.base?.nameEn||code?.nameEn||code?.code||next.description;
}

export function isAccountingName(value,code){
 return !!value&&[code?.code,code?.nameKo,code?.nameEn,code?.nameVi,code?.base?.nameKo,code?.base?.nameEn,code?.base?.nameVi].includes(value);
}

// Headings identify the saved item; grouping still uses its distinct row key.
export function approvalExpenseHeading(previous,next,languageCode='en'){
 const item=previous||next,code=item?.transactionCode;
 return [code?.code,accountingCodeDescription(code,languageCode)].filter(Boolean).join(' · ')||item?.description||'—';
}

export const approvalPresentationText={
 ko:{changes:'변경 사항',unchanged:'변경 없는 상세',before:'변경 전',after:'변경 후',description:'항목 설명',item:'비용 항목',details:'원문 상세',document:'문서 요약',items:'항목',total:'합계',approvalAmount:'검토 금액',note:'비고',seller:'공급자',buyer:'청구 대상'},
 en:{changes:'Changes',unchanged:'Unchanged details',before:'Before',after:'After',description:'Item description',item:'Expense item',details:'Full source details',document:'Document summary',items:'Items',total:'Total',approvalAmount:'Review amount',note:'Remark',seller:'Supplier',buyer:'Bill to'},
 vi:{changes:'Thay đổi',unchanged:'Chi tiết không đổi',before:'Trước',after:'Sau',description:'Diễn giải khoản chi',item:'Khoản chi',details:'Chi tiết bản gốc',document:'Tóm tắt chứng từ',items:'Các mục',total:'Tổng',approvalAmount:'Số tiền xem xét',note:'Ghi chú',seller:'Nhà cung cấp',buyer:'Bên được lập hóa đơn'},
};
