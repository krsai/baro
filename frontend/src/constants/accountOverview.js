export const accountOverviewText={
 ko:{title:'자금 분석',yesterday:'어제 계좌별 입출금',balances:'현재 계좌 증감',outstanding:'현재 미수·미지급',chart:'최근 30일 계좌 잔액',account:'계좌',currency:'통화',party:'거래처',purpose:'내역',in:'입금',out:'출금',begin:'월초·개설 잔액',change:'증감',current:'현재 잔액',sum:'통화별 합계',receivable:'미수금',payable:'미지급금',debt:'발생액',matched:'연결액',balance:'잔액',reference:'관리번호',separate:'별도 수금 기록',basis:'미수는 입출금 연결 기준이며 청구서의 별도 수금 기록을 합산하지 않습니다. 미지급은 승인 완료 비용 신청 기준입니다. 미수 잔액이 음수이면 선수금입니다.',opening:'월초 잔액을 기준으로 하며 해당 월 개설 계좌는 개설 잔액을 사용합니다.',empty:'조회 내역이 없습니다.',reload:'새로고침',failed:'계좌 현황을 불러오지 못했습니다.',all:'전체 계좌',period:'기준일',details:'상세 내역',noncash:'수수료·대손',pending:'별도 수금 확인',history:'일별 마감 잔액',rows:'행 수'},
 en:{title:'Cash analysis',yesterday:'Yesterday by account',balances:'Current account movements',outstanding:'Outstanding receivables and payables',chart:'Account balances over 30 days',account:'Account',currency:'Currency',party:'Partner',purpose:'Description',in:'In',out:'Out',begin:'Month / opening balance',change:'Change',current:'Current balance',sum:'Totals by currency',receivable:'Receivables',payable:'Payables',debt:'Accrued',matched:'Matched',balance:'Balance',reference:'Reference',separate:'Separate receipts',basis:'Receivables use bank-linked amounts. Separate invoice receipts are shown without adding them. Payables include approved expense requests. Negative receivables are customer credits.',opening:'Uses month-opening balances, or opening balances for accounts opened during the month.',empty:'No records.',reload:'Refresh',failed:'Could not load account overview.',all:'All accounts',period:'As of',details:'Transaction details',noncash:'Fees / write-offs',pending:'Check separate receipts',history:'Daily closing balances',rows:'Rows'},
 vi:{title:'Tổng quan tài khoản',yesterday:'Thu chi hôm qua theo tài khoản',balances:'Biến động tài khoản hiện tại',outstanding:'Công nợ phải thu và phải trả',chart:'Số dư tài khoản trong 30 ngày',account:'Tài khoản',currency:'Tiền tệ',party:'Đối tác',purpose:'Nội dung',in:'Thu',out:'Chi',begin:'Số dư đầu tháng / mở TK',change:'Biến động',current:'Số dư hiện tại',sum:'Tổng theo tiền tệ',receivable:'Phải thu',payable:'Phải trả',debt:'Phát sinh',matched:'Đã đối chiếu',balance:'Còn lại',reference:'Mã quản lý',separate:'Thu ghi riêng',basis:'Phải thu dựa trên liên kết ngân hàng. Thu ghi riêng trên hóa đơn được hiển thị nhưng không cộng gộp. Phải trả gồm đề nghị chi đã duyệt. Phải thu âm là tiền khách ứng trước.',opening:'Dùng số dư đầu tháng hoặc số dư mở tài khoản nếu mở trong tháng.',empty:'Không có dữ liệu.',reload:'Tải lại',failed:'Không thể tải tổng quan tài khoản.',all:'Tất cả tài khoản',period:'Tính đến',details:'Chi tiết giao dịch',noncash:'Phí / nợ xấu',pending:'Kiểm tra thu ghi riêng',history:'Số dư cuối ngày',rows:'Số dòng'}
};

Object.assign(accountOverviewText.ko,{accountStatus:'계좌 현황',cashflow:'입출금 내역',byItem:'항목별 내역',item:'항목',monthUnit:'개월',uncoded:'코드 미지정',flowUnavailable:'입출금 내역을 불러오지 못했습니다.',retry:'다시 시도',periodOpening:'기초·개설 잔액',date:'거래일'});
Object.assign(accountOverviewText.en,{accountStatus:'Account status',cashflow:'Cash flows',byItem:'Transactions by item',item:'Item',monthUnit:'months',uncoded:'Uncoded',flowUnavailable:'Could not load cash flows.',retry:'Retry',periodOpening:'Beginning / opening balance',date:'Transaction date'});
Object.assign(accountOverviewText.vi,{accountStatus:'Tình hình tài khoản',cashflow:'Thu chi',byItem:'Giao dịch theo khoản mục',item:'Khoản mục',monthUnit:'tháng',uncoded:'Chưa có mã',flowUnavailable:'Không thể tải giao dịch thu chi.',retry:'Thử lại',periodOpening:'Số dư đầu kỳ / mở TK',date:'Ngày giao dịch'});

accountOverviewText.ko.credit='선수금';accountOverviewText.en.credit='Customer credits';accountOverviewText.vi.credit='Khách ứng trước';
Object.assign(accountOverviewText.ko,{chart:'계좌 잔액',days:'기간',dayUnit:'일',totalBalance:'전체 계좌 잔액',fxDate:'환산 기준',fxUnavailable:'환율을 불러오지 못했습니다.',fxStale:'이전 환율',converted:'최신 환율 환산'});
Object.assign(accountOverviewText.en,{chart:'Account balances',days:'Period',dayUnit:'days',totalBalance:'Total account balance',fxDate:'Rate date',fxUnavailable:'Could not load exchange rates.',fxStale:'Previous rates',converted:'Converted at latest rates'});
Object.assign(accountOverviewText.vi,{chart:'Số dư tài khoản',days:'Thời gian',dayUnit:'ngày',totalBalance:'Tổng số dư tài khoản',fxDate:'Ngày tỷ giá',fxUnavailable:'Không tải được tỷ giá.',fxStale:'Tỷ giá trước',converted:'Quy đổi theo tỷ giá mới nhất'});

Object.assign(accountOverviewText.ko,{capture:'이미지 저장',captureFailed:'이미지를 저장하지 못했습니다.',close:'닫기'});
Object.assign(accountOverviewText.en,{capture:'Save image',captureFailed:'Could not save image.',close:'Close'});
Object.assign(accountOverviewText.ko,{balances:'계좌 증감',month:'조회 월',previousMonth:'이전 달',nextMonth:'다음 달'});
Object.assign(accountOverviewText.en,{balances:'Account movements',month:'Month',previousMonth:'Previous month',nextMonth:'Next month'});
Object.assign(accountOverviewText.ko,{ending:'기말 잔액'});
Object.assign(accountOverviewText.en,{ending:'Closing balance'});
Object.assign(accountOverviewText.vi,{ending:'Số dư cuối kỳ'});
Object.assign(accountOverviewText.vi,{balances:'Biến động tài khoản',month:'Tháng',previousMonth:'Tháng trước',nextMonth:'Tháng sau'});
Object.assign(accountOverviewText.vi,{capture:'Lưu ảnh',captureFailed:'Không thể lưu ảnh.',close:'Đóng'});
Object.assign(accountOverviewText.ko,{finalBalance:'최종 잔액'});
Object.assign(accountOverviewText.en,{finalBalance:'Final balance'});
Object.assign(accountOverviewText.vi,{finalBalance:'Số dư cuối cùng'});
Object.assign(accountOverviewText.ko,{cashflowNet:'{period} 증감'});
Object.assign(accountOverviewText.en,{cashflowNet:'{period} net change'});
Object.assign(accountOverviewText.vi,{cashflowNet:'Biến động {period}'});
Object.assign(accountOverviewText.ko,{details:'어제 증감',balances:'어제 증감',yesterdayUnavailable:'어제 증감을 불러오지 못했습니다.'});
Object.assign(accountOverviewText.en,{details:'Yesterday’s changes',balances:'Yesterday’s changes',yesterdayUnavailable:'Could not load yesterday’s changes.'});
Object.assign(accountOverviewText.vi,{details:'Biến động hôm qua',balances:'Biến động hôm qua',yesterdayUnavailable:'Không thể tải biến động hôm qua.'});

Object.assign(accountOverviewText.ko,{showItems:'항목별 보기'});
Object.assign(accountOverviewText.en,{showItems:'Show items'});
Object.assign(accountOverviewText.vi,{title:'Phân tích dòng tiền',showItems:'Xem theo khoản mục'});

Object.assign(accountOverviewText.ko,{receivableDate:'발생일',receivableSource:'구분',invoiceSource:'청구서',openingSource:'기초 미수금'});
Object.assign(accountOverviewText.en,{receivableDate:'Accrued date',receivableSource:'Source',invoiceSource:'Invoice',openingSource:'Opening receivable'});
Object.assign(accountOverviewText.vi,{receivableDate:'Ngày phát sinh',receivableSource:'Nguồn',invoiceSource:'Hóa đơn',openingSource:'Phải thu đầu kỳ'});
