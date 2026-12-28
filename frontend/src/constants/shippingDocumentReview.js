export const shippingDocumentReviewText={
 ko:{number:'BL \uBC88\uD638',vessel:'\uC120\uBC15\uBA85',voyage:'\uD56D\uCC28',insufficient:'\uBE44\uAD50\uD560 \uC6D0\uBB38 \uBD80\uC871',request:'AI 검토',PENDING:'검토 대기',PROCESSING:'검토 중',READY:'검토 완료',FAILED:'검토 실패',none:'미검토',stale:'변경 전 검토 · 다시 검토 필요',issues:'확인 필요',clear:'차이 없음',hint:'AI 연결 PC가 켜지면 대기 순서대로 처리합니다.',transport:'운송 원문',file:'파일 판독값',actual:'BL 입력값',failed:'검토를 요청하지 못했습니다.',retry:'다시 시도',shipper:'SHPR',consignee:'CNEE',notify:'NOTIFY',origin:'출발 항구',destination:'도착 항구',cargo:'화물',quantity:'수량',unit:'포장 단위',weightKg:'총중량',cbm:'부피'},
 en:{number:'BL number',vessel:'Vessel',voyage:'Voyage',insufficient:'Insufficient reference data',request:'AI review',PENDING:'Review queued',PROCESSING:'Reviewing',READY:'Reviewed',FAILED:'Review failed',none:'Not reviewed',stale:'Reviewed before changes · Review again',issues:'Check required',clear:'No differences',hint:'Queued tasks run in order when the AI PC is online.',transport:'Transport source',file:'Extracted file',actual:'BL input',failed:'Could not request review.',retry:'Retry',shipper:'SHPR',consignee:'CNEE',notify:'NOTIFY',origin:'Loading port',destination:'Discharge port',cargo:'Cargo',quantity:'Quantity',unit:'Package unit',weightKg:'Gross weight',cbm:'Volume'},
 vi:{number:'S\u1ed1 BL',vessel:'T\u00ean t\u00e0u',voyage:'Chuy\u1ebfn',insufficient:'Thi\u1ebfu d\u1eef li\u1ec7u \u0111\u1ed1i chi\u1ebfu',request:'AI kiểm tra',PENDING:'Chờ kiểm tra',PROCESSING:'Đang kiểm tra',READY:'Đã kiểm tra',FAILED:'Kiểm tra thất bại',none:'Chưa kiểm tra',stale:'Kết quả trước thay đổi · Cần kiểm tra lại',issues:'Cần xác nhận',clear:'Không có khác biệt',hint:'Tác vụ chờ được xử lý lần lượt khi máy AI bật.',transport:'Vận chuyển gốc',file:'Dữ liệu từ tệp',actual:'Nội dung BL',failed:'Không thể yêu cầu kiểm tra.',retry:'Thử lại',shipper:'SHPR',consignee:'CNEE',notify:'NOTIFY',origin:'Cảng đi',destination:'Cảng đến',cargo:'Hàng hóa',quantity:'Số lượng',unit:'Đơn vị đóng gói',weightKg:'Tổng trọng lượng',cbm:'Thể tích'}
};
Object.assign(shippingDocumentReviewText.ko,{field:'항목',reference:'비교 기준값',houses:'등록된 HBL 합계'});
Object.assign(shippingDocumentReviewText.en,{field:'Field',reference:'Reference value',houses:'Registered HBL totals'});
Object.assign(shippingDocumentReviewText.vi,{field:'Mục',reference:'Giá trị đối chiếu',houses:'Tổng HBL đã đăng ký'});

for(const [language,deliveryDate] of Object.entries({ko:'\uBC30\uC1A1\uC77C',en:'Delivery date',vi:'Ng\u00e0y giao'}))Object.assign(shippingDocumentReviewText[language],{etd:'ETD',eta:'ETA',deliveryDate});

Object.assign(shippingDocumentReviewText.ko,{confirmed:'이상 없음',confirm:'이 BL 검토 완료 · 이상 없음',confirmFailed:'확인 결과를 저장하지 못했습니다. 최신 검토 내역을 확인해 주세요.'});
Object.assign(shippingDocumentReviewText.en,{confirmed:'Reviewed · No issues',confirm:'Mark this BL as reviewed with no issues',confirmFailed:'Could not confirm. Check the latest review.'});
Object.assign(shippingDocumentReviewText.vi,{confirmed:'Đã kiểm tra · Không có vấn đề',confirm:'Xác nhận BL này không có vấn đề',confirmFailed:'Không thể xác nhận. Vui lòng kiểm tra kết quả mới nhất.'});

Object.assign(shippingDocumentReviewText.ko,{fullReview:'저장된 운송 정보와 선적 서류를 검토합니다.',actual:'검토 대상 값',confirm:'검토 완료 · 이상 없음',reread:'파일 재판독',firstRead:'처음 읽은 값',related:'연계 서류',bill:'BL 번호',marks:'화물 식별 표시(Shipping Marks)'});
Object.assign(shippingDocumentReviewText.en,{fullReview:'Review the saved shipment and shipping documents.',actual:'Value under review',confirm:'Reviewed · No issues',reread:'New file reading',firstRead:'First file reading',related:'Related document',bill:'BL number',marks:'Marks'});
Object.assign(shippingDocumentReviewText.vi,{fullReview:'Kiểm tra lô hàng đã lưu và chứng từ vận chuyển.',actual:'Giá trị cần kiểm tra',confirm:'Đã kiểm tra · Không có vấn đề',reread:'Đọc lại tệp',firstRead:'Giá trị đọc lần đầu',related:'Chứng từ liên quan',bill:'Số BL',marks:'Ký mã hiệu'});

Object.assign(shippingDocumentReviewText.ko,{viewOriginal:'원본 파일 보기',keep:'저장된 운송값 유지',newRead:'다시 읽은 값',savedBill:'저장된 BL 값',documentValue:'서류에 기록된 값',useNew:'다시 읽은 값 적용',useFirst:'처음 읽은 값 적용',useRelated:'연계 서류 값 적용',required:'필요한 서류',registered:'등록된 서류',useBill:'BL 값 적용',useActual:'서류 값 적용',noChoice:'자동 적용 불가 · 운송 유지',confirm:'검토 결과 저장',confirmed:'검토 완료',apply:'운송 상세에 적용',hintApply:'선택한 값만 운송 상세에 반영합니다. BL과 서류 원본은 유지됩니다.',dirtyWork:'입력 중인 운송 상세를 먼저 저장해 주세요.',conflictChoice:'같은 항목에 서로 다른 값을 적용할 수 없습니다.'});
Object.assign(shippingDocumentReviewText.en,{viewOriginal:'View original file',keep:'Keep shipment value',newRead:'New file reading',savedBill:'Saved BL value',documentValue:'Document value',useNew:'Use new reading',useFirst:'Use first reading',useRelated:'Use related document',required:'Required document',registered:'Registered document',useBill:'Use BL value',useActual:'Use document value',noChoice:'Manual check · Keep shipment',confirm:'Save review',confirmed:'Review complete',apply:'Apply to shipment',hintApply:'Only selected fields in shipment details change. BLs and original files stay unchanged.',dirtyWork:'Save your shipment edits first.',conflictChoice:'Choose only one value for each field.'});
Object.assign(shippingDocumentReviewText.vi,{viewOriginal:'Xem tệp gốc',keep:'Giữ giá trị lô hàng',newRead:'Giá trị đọc lại',savedBill:'Giá trị BL đã lưu',documentValue:'Giá trị trên chứng từ',useNew:'Dùng lần đọc lại',useFirst:'Dùng lần đọc đầu',useRelated:'Dùng chứng từ liên quan',required:'Chứng từ cần có',registered:'Chứng từ đã đăng ký',useBill:'Dùng giá trị BL',useActual:'Dùng giá trị chứng từ',noChoice:'Kiểm tra thủ công · Giữ nguyên',confirm:'Lưu kết quả',confirmed:'Đã kiểm tra',apply:'Áp dụng cho lô hàng',hintApply:'Chỉ cập nhật các mục đã chọn của lô hàng. BL và chứng từ gốc được giữ nguyên.',dirtyWork:'Hãy lưu các thay đổi của lô hàng trước.',conflictChoice:'Chỉ chọn một giá trị cho mỗi mục.'});

export const reviewSourceHelp={
 ko:{title:'두 값은 어디에서 왔나요?',paragraphs:[
  '파일 재판독 행에서는 AI가 같은 파일을 두 번 읽은 결과를 비교합니다. 왼쪽은 이번 검토에서 다시 읽은 값이고, 오른쪽은 파일을 처음 읽었을 때 저장한 값(최초 판독값)입니다.',
  '왼쪽의 비교 기준값은 행에 따라 운송 상세, 연계 서류, 등록된 HBL 합계 또는 파일에서 가져옵니다. 오른쪽의 검토 대상값은 해당 BL이나 서류에 기록된 값입니다. 파일 재판독 행에서는 처음 읽은 값이 검토 대상입니다.',
  '색은 두 값이 다른 부분을 표시합니다. 어느 쪽이 맞는지 원본 파일에서 확인해 주세요. 저장된 운송값을 유지하면 해당 항목은 바뀌지 않습니다. 다른 값을 적용해도 운송 상세만 바뀌고 BL과 파일 원본은 그대로입니다. 현재 값과 같거나 적용할 수 없는 선택지는 숨깁니다.'
 ]},
 en:{title:'Where do these values come from?',paragraphs:[
  'For a file recheck, AI reads the same file again. The left side shows the new reading. The right side shows the first reading saved for that file.',
  'The reference on the left comes from shipment details, a related document, HBL totals or a file. The value under review on the right comes from the BL or document, or from the first reading for a recheck.',
  'Highlights show differences. Check the original file before choosing. Keep leaves the field unchanged. Applying a value updates shipment details only. Matching or unavailable options are hidden. The BL and original file stay unchanged.'
 ]},
 vi:{title:'Các giá trị này lấy từ đâu?',paragraphs:[
  'Khi kiểm tra lại, AI đọc lại cùng một tệp. Bên trái là kết quả đọc lại lần này. Bên phải là kết quả đã lưu khi đọc tệp lần đầu.',
  'Giá trị tham chiếu bên trái lấy từ lô hàng, chứng từ liên quan, tổng HBL hoặc tệp. Giá trị cần kiểm tra bên phải lấy từ BL, chứng từ hoặc lần đọc đầu khi đọc lại tệp.',
  'Màu đánh dấu phần khác nhau. Hãy xem tệp gốc trước khi chọn. Giữ nguyên sẽ không đổi mục đó. Áp dụng chỉ cập nhật chi tiết lô hàng. Các lựa chọn trùng giá trị hiện tại hoặc không thể áp dụng sẽ bị ẩn. BL và tệp gốc được giữ nguyên.'
 ]}
};

export const reviewFailures={
 ko:{
  BL_OCR_UNAVAILABLE:'AI PC에서 문자를 인식할 수 없습니다. 관리자에게 영어 OCR 데이터 설치를 요청해 주세요.',
  BL_REVIEW_READBACK_FAILED:'AI가 원본 파일을 다시 읽지 못했습니다. 원본 파일이 열리고 글자가 선명한지 확인해 주세요.',
  BL_REVIEW_INCOMPLETE:'AI 응답이 중간에 끝나 비교 결과를 완성하지 못했습니다.',
  BL_REVIEW_INVALID_RESPONSE:'AI가 보낸 비교 결과의 형식이나 항목 번호가 올바르지 않습니다.',
  BL_REVIEW_REJECTED:'서버가 검토 결과를 검증하지 못해 저장하지 않았습니다.',
  SUPERSEDED:'검토 중 원본이 변경되었거나 새 검토 요청이 접수되었습니다.',
  BL_REVIEW_FAILED:'이 검토에는 구체적인 실패 원인이 기록되지 않았습니다.',
  retry:'다시 검토하려면 이 창을 닫고 선적 서류에서 ‘AI 검토’를 누르세요. 저장된 운송 정보와 전체 서류를 다시 확인합니다.'
 },
 en:{
  BL_OCR_UNAVAILABLE:'Text recognition is unavailable on the AI PC. Ask the administrator to install English OCR data.',
  BL_REVIEW_READBACK_FAILED:'AI could not reread the file. Check that the original opens and the text is legible.',
  BL_REVIEW_INCOMPLETE:'The AI response ended before the comparison was complete.',
  BL_REVIEW_INVALID_RESPONSE:'The AI returned an invalid comparison format or field index.',
  BL_REVIEW_REJECTED:'The server could not validate the review results and did not save them.',
  SUPERSEDED:'The source changed or a newer review was requested.',
  BL_REVIEW_FAILED:'No specific failure reason was recorded for this review.',
  retry:'Close this window and select AI review under shipping documents to recheck the saved shipment and all documents.'
 },
 vi:{
  BL_OCR_UNAVAILABLE:'Máy AI không thể nhận dạng văn bản. Hãy nhờ quản trị viên cài dữ liệu OCR tiếng Anh.',
  BL_REVIEW_READBACK_FAILED:'AI không thể đọc lại tệp. Hãy kiểm tra xem tệp gốc có mở được và chữ có rõ không.',
  BL_REVIEW_INCOMPLETE:'Phản hồi của AI kết thúc trước khi hoàn tất đối chiếu.',
  BL_REVIEW_INVALID_RESPONSE:'Kết quả đối chiếu của AI sai định dạng hoặc sai số thứ tự mục.',
  BL_REVIEW_REJECTED:'Máy chủ không thể xác thực nên chưa lưu kết quả kiểm tra.',
  SUPERSEDED:'Dữ liệu gốc đã thay đổi hoặc đã có yêu cầu kiểm tra mới.',
  BL_REVIEW_FAILED:'Không có thông tin cụ thể về nguyên nhân lỗi của lần kiểm tra này.',
  retry:'Đóng cửa sổ này và chọn AI kiểm tra trong phần chứng từ vận chuyển để kiểm tra lại lô hàng đã lưu và tất cả chứng từ.'
 }
};

export const reviewQueueText={
 ko:{
  offline:'AI PC와 연결이 확인되지 않습니다. 연결이 복구되면 자동으로 이어서 검토합니다. AI PC의 LINEOS 연결 프로그램과 Ollama 실행 상태를 확인해 주세요.',
  queued:'AI가 한 번에 한 건씩 처리합니다. 앞 작업이 끝나면 순서대로 자동 검토하므로 다시 요청할 필요가 없습니다.',
  working:'AI가 이 서류를 검토하고 있습니다. 창을 닫아도 계속 진행됩니다.'
 },
 en:{
  offline:'The AI PC has not checked in recently. Review resumes automatically on reconnection. Check the LINEOS connector and Ollama on the AI PC.',
  queued:'AI handles one task at a time. This review starts automatically when its turn comes. No new request is needed.',
  working:'AI is reviewing this document. You can close this window without stopping the review.'
 },
 vi:{
  offline:'Chưa nhận được tín hiệu gần đây từ máy AI. Việc kiểm tra sẽ tự tiếp tục khi kết nối lại. Hãy kiểm tra trình kết nối LINEOS và Ollama trên máy AI.',
  queued:'AI xử lý từng tác vụ một. Khi đến lượt, chứng từ này sẽ được kiểm tra tự động. Không cần gửi lại yêu cầu.',
  working:'AI đang kiểm tra chứng từ này. Bạn có thể đóng cửa sổ mà không làm gián đoạn việc kiểm tra.'
 }
};

export const reviewRepeatText={
 ko:{question:'AI 검토가 끝난 서류도 다시 확인할까요?',hint:'확인 필요 항목이 있는 서류도 완료 건에 포함됩니다. 대기 중이거나 검토 중인 서류는 중복 요청하지 않습니다.',skip:'미완료만 검토',repeat:'완료 건도 다시 검토',cancel:'취소'},
 en:{question:'Review completed documents again?',hint:'Completed reviews include documents with findings. Queued and running reviews will not be duplicated.',skip:'Review unfinished only',repeat:'Include completed reviews',cancel:'Cancel'},
 vi:{question:'Kiểm tra lại cả chứng từ AI đã kiểm tra?',hint:'Bao gồm cả chứng từ có mục cần xác nhận. Không gửi trùng các yêu cầu đang chờ hoặc đang xử lý.',skip:'Chỉ kiểm tra chứng từ chưa xong',repeat:'Kiểm tra lại cả chứng từ đã xong',cancel:'Hủy'}
};
