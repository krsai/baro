const labels={
 ko:{title:'항차별 BL 합계',partial:'집계 가능한 BL 소계',missing:'미연결 House BL이나 배분되지 않은 공유 Master BL은 제외했습니다. 값이 없는 항목은 —로 표시합니다.',mismatch:'선박명 또는 항차가 다릅니다. BL 원본을 확인하고 다른 항차의 화물은 별도 운송으로 등록해 주세요.',basis:'Master별로 연결된 House BL을 합산하고, House가 없으면 Master BL을 사용합니다.'},
 en:{title:'Voyage BL totals',partial:'Subtotal of allocated BLs',missing:'Unlinked House BLs and unallocated shared Master BLs are excluded. Missing values appear as —.',mismatch:'The vessel or voyage differs. Check the original BL and register cargo on another sailing as a separate shipment.',basis:'Each Master uses the sum of its linked House BLs, or its own values when it has none.'},
 vi:{title:'Tổng BL theo chuyến',partial:'Tạm tính BL đã phân bổ',missing:'Không tính House BL chưa liên kết hoặc Master BL dùng chung chưa phân bổ. Dấu — chỉ dữ liệu còn thiếu.',mismatch:'Tên tàu hoặc số chuyến khác nhau. Hãy kiểm tra BL gốc và đăng ký lô hàng riêng cho chuyến khác.',basis:'Cộng các House BL liên kết với từng Master BL. Nếu không có House BL, dùng số liệu của Master BL.'}
};
export const voyageText=language=>labels[language]||labels.en;
