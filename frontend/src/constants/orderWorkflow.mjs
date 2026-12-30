export const ORDER_WORKFLOW_KEYS = ['RECEIVED', 'ASSIGNED', 'PRODUCTION', 'COMPLETED'];
export const ORDER_WORKFLOW_TONES = {
  RECEIVED: 'gray', ASSIGNED: 'orange', PRODUCTION: 'blue', COMPLETED: 'green',
};
const LABELS = {
  ko: ['접수', '배정', '생산', '완료'],
  en: ['Received', 'Assigned', 'Production', 'Completed'],
  vi: ['Tiếp nhận', 'Đã phân công', 'Sản xuất', 'Hoàn thành'],
};
export const getOrderWorkflowLabel = (value, languageCode = 'en') =>
  (LABELS[languageCode] || LABELS.en)[ORDER_WORKFLOW_KEYS.indexOf(value)] || '—';
export const orderWorkflowOptions = languageCode => ORDER_WORKFLOW_KEYS.map(value => ({ value, label: getOrderWorkflowLabel(value, languageCode) }));
