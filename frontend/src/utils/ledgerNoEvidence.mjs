export const noEvidenceText={ko:{allowed:'무증빙 허용',select:'무증빙 거래',reason:'무증빙 사유',cancel:'문서 연결로 변경'},en:{allowed:'Allow no evidence',select:'No evidence transaction',reason:'Reason for no evidence',cancel:'Link a document'},vi:{allowed:'Cho phép không có chứng từ',select:'Giao dịch không có chứng từ',reason:'Lý do không có chứng từ',cancel:'Liên kết chứng từ'}};
export function allowsCodeNoEvidence(code,party){
 if(party?.kind!=='PARTNER'||code?.isActive!==true||code?.base?.isActive!==true)return false;
 return (code.base.industryLinks||[]).some(({industry})=>industry?.isActive===true&&!industry.retirement&&industry.noEvidenceAllowed===true);
}
