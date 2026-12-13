# 봉제 플로우 실패 정리

2026-12-13 기준. 이전 전수 검사에서 남은 로직 40건·브라우저 검사 파일 22개를 출발점으로 삼았다. 이 문서는 실패 원인과 이번 수정 범위를 정리한다. 실패 건수가 곧 운영 프로그램의 오류 건수라는 뜻은 아니다. DB 검사는 격리된 로컬 PGlite에서, 화면 검사는 모의 API로 실행하며 운영 데이터는 변경하지 않는다.

## 이전 실패의 원인

| 분류 | 로직 건수 | 내용 | 처리 방향 |
| --- | ---: | --- | --- |
| 현재 금지된 직접 파일 증빙 사용 | 27 | `LEDGER_INVALID_EVIDENCE`. 테스트가 새 입출금에 `FILE` 증빙을 붙여 생성한다. 회계 알림·자재·원장·VAT 등의 본래 검증까지 도달하지 못한다. | 신규 등록은 실제 발행 청구서/승인 비용신청을 연결하고, 과거 직접 증빙 조회 검사는 과거 원본을 준비하는 별도 구성으로 바꿔야 한다. 운영 차단을 완화하지 않는다. |
| 필수 지급/회수 예정일 누락 | 9 | `INVALID_CASH_SCHEDULE_DATE`. 구형 정상 입력 예제에 현재 필수인 예정일이 없다. | 정상 입력 예제에 날짜를 추가하고 원래 검증을 다시 실행한다. 날짜 검증기는 변경하지 않는다. |
| 공통 결재선 모의 DB 누락 | 2 | `approval-settings.test.mjs`가 회사별 키만 허용해 `APPROVAL_ALL_COMPANIES:v1` 조회에서 중단된다. | SYSTEM 공통 원본·회사별 활성 결재자 해석·revision 검증까지 포함해 테스트 구성을 보완해야 한다. LOCAL 저장을 다시 허용하지 않는다. |
| 선행 행에서 차단 | 2 | `ledger-evidence.test.mjs`의 두 번째 행 오류를 기대하지만 첫 행의 금지된 파일 증빙에서 먼저 실패한다. | 첫 행을 유효한 앱 문서 증빙으로 바꾼 뒤 두 번째 행의 승인/금액 오류와 전체 rollback을 다시 검사한다. |

## 이번 간단한 수정

- 예정일 누락이 있는 9개 테스트 파일의 정상 입력 예제를 보완했다. 대상은 `accounting-compact`, `accounting-customer-sale-alerts`, `approval-review`, `approval-vacancy`, `document-number`, `evidence-split`, `general-invoice-currencies`, `invoice-detail-edit`, `invoice-payment-accounts-store`다.
- 날짜 보완 후 `accounting-customer-sale-alerts`는 금지된 신규 `FILE` 증빙에서, `approval-review`는 연결된 비용 문서 삭제의 `RECORD_DELETE_IN_USE`에서 다시 막혔다. 두 검사는 해결 완료로 세지 않는다.
- 청구서 삭제에서 실제 서버 오류를 재현했다. 번역 원문/이력이 연결된 청구서에 대해 DB 외래키 오류까지 진행하던 경로를 기존 `INVOICE_DELETE_LINKED_DATA` 409로 차단한다. 원문과 번역 이력을 유지하며 일반 청구서 편집은 허용한다. 번역 이력이 없는 문서의 기존 결재 삭제와 감사 이력 보존도 함께 검사한다.
- `work-style-overview-browser.test.mjs`: 없어진 행 내부 버튼 대신 공통 행의 `aria-disabled`와 Enter 확인을 검사한다. 비활성 행에 강제로 이벤트를 보내도 적용되지 않는 것을 확인한다.
- `inventory-variant-management-browser.test.mjs`, `inventory-approval-browser.test.mjs`: 첫 페이지 이동은 60초까지 기다리되 일반 입력·클릭의 기존 10초/8초 제한은 유지한다. 검사 실패를 성공으로 바꾸거나 자동 재시도로 숨기지 않는다.

## 남은 로직 검사의 성격

예정일 누락 9건 중 두 건은 위의 다른 원인으로 재분류한다. 원래 직접 증빙 27건, 재분류된 직접 증빙 1건, 공통 결재선 2건, 선행 행 차단 2건, 비용 문서 삭제 1건이 후속 대상이다. 비용 문서 삭제는 실제 연결·결재·사용 이력 정책을 대조해야 하므로 단순히 제한을 제거하지 않는다.

## 남은 화면 검사

이번에 수정한 스타일 선택·자재 품목·재고 결재 검사 외에 다음 검사 파일들은 후속 확인이 필요하다. 대기 실패만으로 실제 화면 결함이라고 단정하지 않는다.

| 화면/검사 | 관측된 실패 |
| --- | --- |
| `business-partner-browser` | 거래처 행 미표시. 테스트가 현재 필요한 AppProvider 없이 화면을 띄운다. |
| `holiday-leave-browser` | 현재 화면에 없는 구형 ‘직원 휴가’ 탭을 찾는다. |
| `work-time-requests-browser` | 신청 후 급여 잠금 안내/상세 상태 대기 실패. 모의 API와 현재 결재 응답을 대조해야 한다. |
| `order-read-browser` | 상세 전환 후 주문번호 입력칸 대기 실패. |
| `work-entry-save-browser` | 미저장 확인창의 계속 작성 버튼 대기 실패. 간단한 대소문자 보정으로 해결되지 않아 수정하지 않았다. |
| `missing-process-records-browser` | 대시보드에서 주문번호를 가진 버튼 대기 실패. |
| `payroll-management-browser` | 저장 호출이 기대 1회 대신 0회. |
| `payroll-payables-browser` | 급여 증빙 선택 후 입출금 행 생성 대기 실패. |
| `inventory-movements-browser` | 입출고 등록 제목 대기 실패. |
| `expense-material-payment-browser` | 자재 비용/지급 화면의 기대 상태 불일치. |
| `invoice-workflow-browser` | 청구 완료 구역의 기대 표시 개수 불일치. |
| `invoice-list-detail-browser` | 청구서 상세 요소 대기 실패. |
| `general-invoice-browser` | 일반 청구 작성/저장 후 상태 대기 실패. |
| `expense-editor-browser` | 비용 편집 화면의 기대 상태 불일치. |
| `expense-payment-schedule-browser` | 분할 지급 편집 요소 대기 실패. |
| `ledger-registration-browser` | 입출금 문서 선택/등록 컨트롤 대기 실패. |
| `ledger-workspace-browser` | 원장 작업 화면의 기대 상태 불일치. |
| `dashboard-document-load-browser` | 원문 모달의 미저장 변경 버리기 확인 대기 실패. |
| `dashboard-widgets-browser` | 위젯 안의 작업 버튼 대기 실패. |

## 이번 검증 결과

- 수정 대상 로직 검사 7건 모두 통과했다. 이어 청구서 편집·취소 결재·기초 회계·미사용 삭제·봉제 자금 흐름 관련 19건 모두 통과했다. 청구서 편집/삭제 회귀는 두 실행에서 각각 통과했다.
- 수정한 브라우저 검사 3개는 각각 두 번 실행해 통과했다. 한국어·영어·베트남어와 데스크톱·모바일 검사를 포함한다.
- backend 빌드, 인코딩, i18n, diff 공백 검사를 통과했다.
- 기존 실패 목록 대비 해결 확인은 로직 7건·브라우저 파일 3개다. 후속 대상은 로직 33건·브라우저 파일 19개이며, 전체 전수 검사를 다시 실행한 수치는 아니다. 운영 배포 결과는 이번 검증 범위에 포함하지 않는다.

## 재현 명령

```sh
npm run test:sewing-financial-flow
node --test --test-concurrency=1 scripts/invoice-detail-edit.test.mjs scripts/invoice-cancellation-approval.test.mjs scripts/accounting-opening.test.mjs scripts/unused-record-deletion.test.mjs
node scripts/work-style-overview-browser.test.mjs
node scripts/inventory-variant-management-browser.test.mjs
node scripts/inventory-approval-browser.test.mjs
```

전체 전수 검사를 다시 수행한 결과와 개별 수정 대상의 재검증 결과는 구분한다. 전용 PostgreSQL 환경이 필요한 4개 검사와 실제 운영 로그인/배포는 이 결과에 포함하지 않는다.
