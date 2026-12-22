export const shippingEditorText={
 ko:{details:'상세',close:'닫기',discard:'입력 중인 내용을 버리고 닫을까요?',saved:'저장했습니다.',presets:'저장한 정보',savePreset:'정보 저장',loadPreset:'선택하기',deletePreset:'저장 정보 삭제',deleteConfirm:'저장한 정보를 삭제할까요? 기존 운송건에는 영향을 주지 않습니다.',presetName:'저장 이름',presetEmpty:'저장한 정보가 없습니다.',retry:'다시 시도',containerSize:'길이 (ft)',containerType:'타입',count:'대수',add:'추가',remove:'삭제',oog:'OOG 화물',oogDetails:'OOG 상세 (실제 치수·돌출 부분·취급 조건)',lengthM:'길이 (m)',widthM:'너비 (m)',heightM:'높이 (m)',packages:'포장별 치수',cargoInvalid:'화물명과 운송 방식별 필수 항목을 확인해 주세요. 컨테이너 대수 또는 수량·중량·LWH를 입력하고 위험물/OOG 상세를 확인해 주세요.',chooseCustomer:'고객을 먼저 선택해 주세요.',failed:'정보를 불러오거나 저장하지 못했습니다. 입력 내용은 유지됩니다.',legacyCargo:'기존 화물 정보입니다. 규격별로 다시 입력하면 새 형식으로 저장됩니다.'},
 en:{details:'Details',close:'Close',discard:'Discard the unsaved changes and close?',saved:'Saved.',presets:'Saved information',savePreset:'Save information',loadPreset:'Select',deletePreset:'Delete saved information',deleteConfirm:'Delete this saved information? Existing shipments will remain unchanged.',presetName:'Saved name',presetEmpty:'No saved information.',retry:'Retry',containerSize:'Length (ft)',containerType:'Type',count:'Containers',add:'Add',remove:'Remove',oog:'OOG cargo',oogDetails:'OOG details (actual dimensions, protrusions and handling)',lengthM:'Length (m)',widthM:'Width (m)',heightM:'Height (m)',packages:'Package dimensions',cargoInvalid:'Check the commodity and required cargo fields. Enter container counts or quantity, weight and LWH, and provide dangerous goods/OOG details where applicable.',chooseCustomer:'Select the customer first.',failed:'Unable to load or save. Your input has been kept.',legacyCargo:'Existing cargo information. Re-enter the specifications to save in the new format.'},
 vi:{details:'Chi tiết',close:'Đóng',discard:'Bỏ các thay đổi chưa lưu và đóng?',saved:'Đã lưu.',presets:'Thông tin đã lưu',savePreset:'Lưu thông tin',loadPreset:'Chọn',deletePreset:'Xóa thông tin đã lưu',deleteConfirm:'Xóa thông tin đã lưu? Các lô hàng hiện có không thay đổi.',presetName:'Tên lưu',presetEmpty:'Chưa có thông tin đã lưu.',retry:'Thử lại',containerSize:'Chiều dài (ft)',containerType:'Loại',count:'Số container',add:'Thêm',remove:'Xóa',oog:'Hàng OOG',oogDetails:'Chi tiết OOG (kích thước thực, phần nhô ra, yêu cầu xử lý)',lengthM:'Dài (m)',widthM:'Rộng (m)',heightM:'Cao (m)',packages:'Kích thước kiện',cargoInvalid:'Kiểm tra tên hàng và các mục bắt buộc. Nhập số container hoặc số lượng, trọng lượng, LWH và chi tiết hàng nguy hiểm/OOG nếu có.',chooseCustomer:'Chọn khách hàng trước.',failed:'Không thể tải hoặc lưu. Nội dung nhập được giữ nguyên.',legacyCargo:'Thông tin hàng hiện có. Nhập lại quy cách để lưu theo mẫu mới.'}
};

Object.assign(shippingEditorText.ko,{commoditySearch:'HS 6자리 품목 검색',cargoSchedule:'화물 준비 일정 (선택)',applyDimensions:'치수 합계 적용',useDirectCommodity:'입력한 품명 사용',cbm:'총부피 (CBM)'});
Object.assign(shippingEditorText.en,{commoditySearch:'Search HS 6-Digit Commodities',cargoSchedule:'Cargo Readiness (Optional)',applyDimensions:'Apply Dimension Totals',useDirectCommodity:'Use Entered Commodity',cbm:'Total Volume (CBM)'});
Object.assign(shippingEditorText.vi,{commoditySearch:'Tìm Hàng Hóa HS 6 Chữ Số',cargoSchedule:'Lịch Sẵn Sàng Hàng (Tùy Chọn)',applyDimensions:'Áp Dụng Tổng Kích Thước',useDirectCommodity:'Dùng Tên Hàng Đã Nhập',cbm:'Tổng Thể Tích (CBM)'});
Object.assign(shippingEditorText.ko,{senderName:'보내는 사람 이름',receiverName:'받는 사람 이름'});
Object.assign(shippingEditorText.en,{senderName:'Sender name',receiverName:'Recipient name'});
Object.assign(shippingEditorText.vi,{senderName:'Tên người gửi',receiverName:'Tên người nhận'});

Object.assign(shippingEditorText.ko,{generalCustomer:'특송 일반 고객',actualRequester:'실제 의뢰인',actualRequesterName:'실제 의뢰인 이름',actualRequesterPhone:'실제 의뢰인 연락처',generalCustomerHint:'개인 거래처 등록 없이 접수합니다. 실제 의뢰인 이름·연락처는 이 운송건에 저장하며 발송인·수취인은 아래에서 각각 입력하세요.'});
Object.assign(shippingEditorText.en,{generalCustomer:'Express general customer',actualRequester:'Actual requester',actualRequesterName:'Requester name',actualRequesterPhone:'Requester phone',generalCustomerHint:'Receive without registering each individual as a partner. The requester name and phone are saved for this shipment. Enter the shipper and consignee separately below.'});
Object.assign(shippingEditorText.vi,{generalCustomer:'Khách lẻ chuyển phát',actualRequester:'Người yêu cầu thực tế',actualRequesterName:'Tên người yêu cầu',actualRequesterPhone:'Số điện thoại người yêu cầu',generalCustomerHint:'Tiếp nhận mà không đăng ký từng cá nhân làm đối tác. Tên và số điện thoại được lưu theo lô hàng. Nhập người gửi và người nhận riêng bên dưới.'});

Object.assign(shippingEditorText.ko,{partyName:'이름·상호'});
Object.assign(shippingEditorText.en,{partyName:'Person / company name'});
Object.assign(shippingEditorText.vi,{partyName:'Tên người / công ty'});


Object.assign(shippingEditorText.ko,{addressTitle:'주소 이름 (제목)',addressContact:'담당자',addressPhone:'연락처',addAddress:'새 주소',editAddress:'주소 상세',updateAddress:'수정 저장',addressSearch:'주소 이름·주소·담당자·연락처 검색',addressList:'주소 목록'});
Object.assign(shippingEditorText.en,{addressTitle:'Address name (title)',addressContact:'Contact person',addressPhone:'Phone number',addAddress:'New address',editAddress:'Address details',updateAddress:'Save changes',addressSearch:'Search name, address, contact or phone',addressList:'Address list'});
Object.assign(shippingEditorText.vi,{addressTitle:'Tên địa chỉ (tiêu đề)',addressContact:'Người liên hệ',addressPhone:'Số điện thoại',addAddress:'Địa chỉ mới',editAddress:'Chi tiết địa chỉ',updateAddress:'Lưu thay đổi',addressSearch:'Tìm tên, địa chỉ, người liên hệ hoặc số điện thoại',addressList:'Danh sách địa chỉ'});

Object.assign(shippingEditorText.ko,{locationSearch:'장소 검색',ports:'항만',savedAddresses:'저장 주소',savedAddress:'주소',portCode:'UN/LOCODE',portName:'항만명',country:'국가',portSource:'UNECE UN/LOCODE 2025-1 · 해상 항만 기준',refineSearch:'결과가 많습니다. 항만명·코드·국가로 검색 범위를 좁혀 주세요.',loading:'불러오는 중...',containerSpec:'컨테이너 규격',reorder:'행 순서 변경',hsCode:'HS CODE (선택)',dgClass:'CLASS',unNumber:'UN 번호',booking:'부킹 수량',sea:'해상',air:'항공',road:'트러킹',shipment:'선적 방식'});
Object.assign(shippingEditorText.en,{locationSearch:'Location search',ports:'Ports',savedAddresses:'Saved addresses',savedAddress:'Address',portCode:'UN/LOCODE',portName:'Port name',country:'Country',portSource:'UNECE UN/LOCODE 2025-1 · Maritime locations',refineSearch:'More results available. Refine by port name, code or country.',loading:'Loading...',containerSpec:'Container specification',reorder:'Reorder row',hsCode:'HS CODE (optional)',dgClass:'CLASS',unNumber:'UN number',booking:'Booking quantity',sea:'Sea',air:'Air',road:'Trucking',shipment:'Shipment type'});
Object.assign(shippingEditorText.vi,{locationSearch:'Tìm địa điểm',ports:'Cảng biển',savedAddresses:'Địa chỉ đã lưu',savedAddress:'Địa chỉ',portCode:'UN/LOCODE',portName:'Tên cảng',country:'Quốc gia',portSource:'UNECE UN/LOCODE 2025-1 · Địa điểm cảng biển',refineSearch:'Còn nhiều kết quả. Tìm theo tên cảng, mã hoặc quốc gia.',loading:'Đang tải...',containerSpec:'Quy cách container',reorder:'Đổi thứ tự dòng',hsCode:'HS CODE (tùy chọn)',dgClass:'CLASS',unNumber:'Số UN',booking:'Số lượng đặt chỗ',sea:'Đường biển',air:'Hàng không',road:'Vận tải đường bộ',shipment:'Loại lô hàng'});

Object.assign(shippingEditorText.ko,{applyLocation:"주소 적용",confirmedStopsOutside:"선택한 구간 밖에 확정 경유지가 있습니다. 운송 상세에서 해당 경유지를 이동하거나 제외한 뒤 의뢰 구간을 변경해 주세요.",routeRequired:"인수·인도 지점을 눌러 장소를 입력해 주세요. 중간 항구·공항은 나중에 정할 수 있습니다."});
Object.assign(shippingEditorText.en,{applyLocation:"Apply address",confirmedStopsOutside:"A confirmed stop falls outside this route. Move or remove it in Shipment Details before changing the requested route.",routeRequired:"Enter the pickup and delivery locations. Intermediate ports or airports can be decided later."});
Object.assign(shippingEditorText.vi,{applyLocation:"Áp dụng địa chỉ",confirmedStopsOutside:"Điểm dừng đã xác nhận nằm ngoài chặng đã chọn. Hãy chuyển hoặc bỏ điểm dừng trong Chi tiết vận chuyển trước khi đổi chặng yêu cầu.",routeRequired:"Nhập điểm nhận và điểm giao. Có thể xác định cảng trung gian sau."});

Object.assign(shippingEditorText.ko,{seaFcl:"해상 FCL",seaLcl:"해상 LCL"});
Object.assign(shippingEditorText.en,{seaFcl:"Sea FCL",seaLcl:"Sea LCL"});
Object.assign(shippingEditorText.vi,{seaFcl:"Đường biển FCL",seaLcl:"Đường biển LCL"});

Object.assign(shippingEditorText.ko,{addressPlaceholder:"주소를 입력하세요"});
Object.assign(shippingEditorText.en,{addressPlaceholder:"Enter the address"});
Object.assign(shippingEditorText.vi,{addressPlaceholder:"Nhập địa chỉ"});

Object.assign(shippingEditorText.ko,{oogDimensions:"OOG 화물 크기",oogQuantity:"화물 수량",oogNote:"취급 메모 (선택)"});
Object.assign(shippingEditorText.en,{oogDimensions:"OOG cargo dimensions",oogQuantity:"Cargo quantity",oogNote:"Handling notes (optional)"});
Object.assign(shippingEditorText.vi,{oogDimensions:"Kích thước hàng OOG",oogQuantity:"Số lượng hàng",oogNote:"Ghi chú xử lý (tùy chọn)"});
Object.assign(shippingEditorText.ko,{cargoInvalid:"화물명과 필수 항목을 확인해 주세요. OOG 화물은 수량과 길이·너비·높이(m)를 모두 입력해야 합니다."});
Object.assign(shippingEditorText.en,{cargoInvalid:"Check the commodity and required cargo fields. OOG cargo requires quantity and length, width and height in metres."});
Object.assign(shippingEditorText.vi,{cargoInvalid:"Kiểm tra tên hàng và các mục bắt buộc. Hàng OOG cần số lượng, chiều dài, rộng và cao theo mét."});

Object.assign(shippingEditorText.ko,{presets:'고객별 운송 주소록',savePreset:'주소록에 저장',presetName:'주소록 이름',presetEmpty:'등록된 주소록 항목이 없습니다.',deletePreset:'주소록 항목 삭제',directParty:'직접 입력',partyBookHint:'등록 거래처는 검색으로 선택하세요. 제3자는 거래처 등록 없이 직접 입력할 수 있으며, 반복 이용할 때만 선택 고객의 운송 주소록에 저장하세요.',partyUnavailable:'연결된 거래처를 확인할 수 없어 불러올 수 없습니다.',confirmPartyLocation:'빈 출발·도착 창고에는 SHPR·CNEE 정보를 기본으로 불러옵니다. 실제 픽업·배송 장소와 담당자·연락처가 맞는지 확인한 후 주소를 적용해 주세요. 기존 입력 주소는 유지됩니다.',routeAddressTooLong:'운송 구간 주소는 160자 이내로 입력해 주세요. 불러온 원문은 자동으로 줄이지 않았습니다.',savedAddresses:'고객별 장소 주소록'});
Object.assign(shippingEditorText.en,{presets:'Customer transport address book',savePreset:'Save to address book',presetName:'Address book name',presetEmpty:'No address book entries.',deletePreset:'Delete address book entry',directParty:'Enter directly',partyBookHint:'Search registered partners. Enter third parties without registering a partner, and optionally save repeat contacts to the selected customer’s transport address book.',partyUnavailable:'The linked partner is unavailable and cannot be loaded.',confirmPartyLocation:'Empty origin and destination warehouses default to SHPR and CNEE details. Confirm the actual pickup/delivery address, contact and phone before applying. Existing addresses are kept.',routeAddressTooLong:'Route addresses must be at most 160 characters. The original address has not been shortened.',savedAddresses:'Customer location address book'});
Object.assign(shippingEditorText.vi,{presets:'Danh bạ vận chuyển theo khách hàng',savePreset:'Lưu vào danh bạ',presetName:'Tên trong danh bạ',presetEmpty:'Chưa có mục trong danh bạ.',deletePreset:'Xóa mục danh bạ',directParty:'Nhập trực tiếp',partyBookHint:'Tìm đối tác đã đăng ký. Có thể nhập bên thứ ba mà không đăng ký đối tác; chỉ lưu vào danh bạ vận chuyển của khách hàng đã chọn khi cần sử dụng lại.',partyUnavailable:'Không tìm thấy đối tác liên kết nên không thể tải.',confirmPartyLocation:'Kho đi và kho đến chưa có địa chỉ sẽ dùng thông tin SHPR và CNEE. Hãy kiểm tra địa chỉ lấy/giao hàng, người liên hệ và số điện thoại trước khi áp dụng. Địa chỉ đã nhập được giữ nguyên.',routeAddressTooLong:'Địa chỉ tuyến tối đa 160 ký tự. Địa chỉ gốc không bị tự động rút ngắn.',savedAddresses:'Danh bạ địa điểm theo khách hàng'});

Object.assign(shippingEditorText.ko,{searchSeaPort:'항만 검색',searchAirport:'공항 검색',airportCode:'IATA 코드',airportName:'공항명'});
Object.assign(shippingEditorText.en,{searchSeaPort:'Search seaports',searchAirport:'Search airports',airportCode:'IATA code',airportName:'Airport name'});
Object.assign(shippingEditorText.vi,{searchSeaPort:'Tìm cảng biển',searchAirport:'Tìm sân bay',airportCode:'Mã IATA',airportName:'Tên sân bay'});

Object.assign(shippingEditorText.ko,{terminalName:'세부 터미널 (선택)',requiredFields:'필수 입력을 확인해 주세요: '});
Object.assign(shippingEditorText.en,{terminalName:"Terminal (optional)",requiredFields:"Check required fields: "});
Object.assign(shippingEditorText.vi,{terminalName:'Bến cảng (tùy chọn)',requiredFields:'Kiểm tra thông tin bắt buộc: '});
Object.assign(shippingEditorText.ko,{applyLocation:'확인',addressHeading:'주소',addToAddressBook:'주소록 추가',saveAddress:'주소록에 저장',deleteAddress:'주소록 삭제'});
Object.assign(shippingEditorText.en,{applyLocation:'Confirm',addressHeading:'Address',addToAddressBook:'Add to address book',saveAddress:'Save to address book',deleteAddress:'Delete address'});
Object.assign(shippingEditorText.vi,{applyLocation:'Xác nhận',addressHeading:'Địa chỉ',addToAddressBook:'Thêm vào sổ địa chỉ',saveAddress:'Lưu vào sổ địa chỉ',deleteAddress:'Xóa địa chỉ'});

Object.assign(shippingEditorText.ko,{requesterSelect:'일반 고객 선택 / 등록',requesterBook:'특송 일반 고객 관리',addRequester:'고객 등록',requesterSearch:'이름·연락처 검색'});
Object.assign(shippingEditorText.en,{requesterSelect:'Select / register general customer',requesterBook:'Express general customers',addRequester:'Register customer',requesterSearch:'Search name or phone'});
Object.assign(shippingEditorText.vi,{requesterSelect:'Chọn / đăng ký khách lẻ',requesterBook:'Quản lý khách lẻ chuyển phát',addRequester:'Đăng ký khách',requesterSearch:'Tìm tên hoặc số điện thoại'});
Object.assign(shippingEditorText.ko,{newRequester:'새 고객'});
Object.assign(shippingEditorText.en,{newRequester:'New customer'});
Object.assign(shippingEditorText.vi,{newRequester:'Khách mới'});
Object.assign(shippingEditorText.ko,{generalCustomerPerson:'일반 고객'});
Object.assign(shippingEditorText.en,{generalCustomerPerson:'General customer'});
Object.assign(shippingEditorText.vi,{generalCustomerPerson:'Khách lẻ'});
Object.assign(shippingEditorText.ko,{requesterName:'이름',requesterPhone:'연락처'});
Object.assign(shippingEditorText.en,{requesterName:'Name',requesterPhone:'Phone'});
Object.assign(shippingEditorText.vi,{requesterName:'Tên',requesterPhone:'Số điện thoại'});
Object.assign(shippingEditorText.ko,{requesterDetails:'고객 정보'});
Object.assign(shippingEditorText.en,{requesterDetails:'Customer information'});
Object.assign(shippingEditorText.vi,{requesterDetails:'Thông tin khách hàng'});
Object.assign(shippingEditorText.ko,{newAddress:'새 주소'});
Object.assign(shippingEditorText.en,{newAddress:'New address'});
Object.assign(shippingEditorText.vi,{newAddress:'Địa chỉ mới'});
Object.assign(shippingEditorText.ko,{newPreset:'새 저장 정보'});
Object.assign(shippingEditorText.en,{newPreset:'New saved information'});
Object.assign(shippingEditorText.vi,{newPreset:'Thông tin lưu mới'});

Object.assign(shippingEditorText.ko,{chargeableWeightKg:'과금중량 C.W. (Kg)'});
Object.assign(shippingEditorText.en,{chargeableWeightKg:'Chargeable weight C.W. (kg)'});
Object.assign(shippingEditorText.vi,{chargeableWeightKg:'Trọng Lượng Tính Cước C.W. (Kg)'});

Object.assign(shippingEditorText.ko,{saveAddress:"주소록 수정",registeredAddress:"거래처 등록 주소",saveRegisteredAddress:"주소록에 저장"});
Object.assign(shippingEditorText.en,{saveAddress:"Update address",registeredAddress:"Registered company address",saveRegisteredAddress:"Save to address book"});
Object.assign(shippingEditorText.vi,{saveAddress:"Cập nhật địa chỉ",registeredAddress:"Địa chỉ đăng ký của công ty",saveRegisteredAddress:"Lưu vào sổ địa chỉ"});
Object.assign(shippingEditorText.ko,{volumeCountWarning:'포장 수량은 {quantity}개인데 부피 수식은 {terms}개 항목입니다. 모든 포장의 합계 부피를 입력한 것이 맞는지 확인해 주세요.',volumeInvalid:'부피 수식을 확인해 주세요. 예: =0.5*0.5*0.3 또는 숫자를 입력하세요.',updatePreset:'주소록 수정',updateRequester:'고객 정보 수정',registeredPartyDetails:'등록 거래처 정보'});
Object.assign(shippingEditorText.en,{volumeCountWarning:'There are {quantity} packages but {terms} terms in the volume formula. Please check that the volume includes all packages.',volumeInvalid:'Check the volume formula, e.g. =0.5*0.5*0.3, or enter a number.',updatePreset:'Update address book entry',updateRequester:'Update customer',registeredPartyDetails:'Registered partner details'});
Object.assign(shippingEditorText.vi,{volumeCountWarning:'Có {quantity} kiện nhưng công thức thể tích có {terms} hạng tử. Vui lòng kiểm tra thể tích đã bao gồm tất cả các kiện.',volumeInvalid:'Kiểm tra công thức thể tích, ví dụ =0.5*0.5*0.3, hoặc nhập một số.',updatePreset:'Cập nhật mục danh bạ',updateRequester:'Cập nhật khách hàng',registeredPartyDetails:'Thông tin đối tác đã đăng ký'});

Object.assign(shippingEditorText.ko,{savedTerminals:'저장한 터미널 펼치기',noSavedTerminals:'저장한 터미널이 없습니다. 오른쪽에서 이름을 입력하고 운송을 저장하면 다음에 다시 선택할 수 있습니다.'});
Object.assign(shippingEditorText.en,{savedTerminals:'Show saved terminals',noSavedTerminals:'No saved terminals. Enter a name on the right and save the shipment to reuse it next time.'});
Object.assign(shippingEditorText.vi,{savedTerminals:'Mở danh sách bến đã lưu',noSavedTerminals:'Chưa có bến đã lưu. Nhập tên ở bên phải và lưu chuyến hàng để dùng lại lần sau.'});