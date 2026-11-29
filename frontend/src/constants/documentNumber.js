export const documentNumberText={
 ko:{invoice:'청구서 관리번호',expense:'관리번호',auto:'비워두면 발행·등록 시 자동으로 부여합니다.',invalid:'관리번호는 200자 이내이며 줄바꿈을 사용할 수 없습니다.',duplicate:'이미 사용된 관리번호입니다. 다른 번호를 입력해 주세요.',locked:'저장된 관리번호는 변경할 수 없습니다.'},
 en:{invoice:'Invoice management number',expense:'Reference',auto:'Leave blank to assign automatically when issued or registered.',invalid:'Use up to 200 characters without line breaks.',duplicate:'This management number is already in use. Enter a different number.',locked:'A saved management number cannot be changed.'},
 vi:{invoice:'Số quản lý hóa đơn',expense:'Mã quản lý',auto:'Để trống để tự cấp số khi phát hành hoặc đăng ký.',invalid:'Nhập tối đa 200 ký tự, không xuống dòng.',duplicate:'Số quản lý đã được sử dụng. Vui lòng nhập số khác.',locked:'Không thể thay đổi số quản lý đã lưu.'}
};
const numberIssuanceText={
 ko:{prefix:'회사의 공식 코드를 먼저 설정해 주세요. 관리번호를 발급할 수 없습니다.',exhausted:'이 회사의 해당 문서 종류는 이번 달 관리번호 999개를 모두 사용했습니다. 새 번호를 발급할 수 없습니다.'},
 en:{prefix:'Set the official company code before issuing a management number.',exhausted:'All 999 management numbers for this company and document type have been used this month. A new number cannot be issued.'},
 vi:{prefix:'Vui lòng thiết lập mã công ty chính thức trước khi cấp số quản lý.',exhausted:'Đã sử dụng hết 999 số quản lý trong tháng cho công ty và loại chứng từ này. Không thể cấp số mới.'}
};
export const documentNumberError=(code,languageCode)=>{const t=documentNumberText[languageCode]||documentNumberText.en,n=numberIssuanceText[languageCode]||numberIssuanceText.en;return ({INVALID_DOCUMENT_NUMBER:t.invalid,DOCUMENT_NUMBER_ALREADY_EXISTS:t.duplicate,DOCUMENT_NUMBER_LOCKED:t.locked,DOCUMENT_NUMBER_PREFIX_REQUIRED:n.prefix,DOCUMENT_NUMBER_EXHAUSTED:n.exhausted})[code];};
