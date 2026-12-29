import useSourceLoader from '../../hooks/useSourceLoader';
import {explainUserNotice} from '../../utils/userNotice';
import Dialog from '../../components/AppDialog';
import useChangeDrivenEffect from '../../hooks/useChangeDrivenEffect';
import {useRequestScopeContext} from '../../context/RequestScopeContext';
import DeleteActionButton from '../../components/DeleteActionButton';
import React, { useEffect, useMemo, useState, useRef } from 'react';
import {Button,Tooltip} from '@mui/material';
import Alert from "../../components/AppNotice";
import {DialogActions,DialogContent,DialogTitle} from '@mui/material';
import { emitWorkspaceDataChanged, subscribeWorkspaceDataChanged } from '../../utils/workspaceDataEvents';
import PartnerDirectory from '../../components/PartnerDirectory';
import {resolveCustomerDisplayName} from '../../utils/appLanguage';
import BusinessPartnerDialog from '../../components/BusinessPartnerDialog';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { buildQueryString, requestJSON } from '../../utils/apiClient';
import {useAppActions} from '../../context/AppContext';
import {classificationSummary,classificationName,PARTNER_CLASSIFICATION_TEXT} from '../../utils/partnerClassification.mjs';
import {canAccessPath} from '../../utils/accessControl';

const TEXT = {
  ko: { title: '거래처', add: '거래처 등록', edit: '상세', search: '업체명, 담당자, 연락처 검색', name: '업체명', type: '타입', contact: '담당자', phone: '연락처', status: '상태', active: '사용 중', inactive: '사용 중지', empty: '등록된 거래처가 없습니다.', loadError: '거래처 목록을 불러오지 못했습니다.' },
  en: { title: 'Partners', add: 'Add Partner', edit: 'Details', search: 'Search company, contact, or phone', name: 'Company', type: 'Type', contact: 'Contact person', phone: 'Phone', status: 'Status', active: 'Active', inactive: 'Inactive', empty: 'No partners registered.', loadError: 'Failed to load partners.' },
  vi: { title: 'Đối tác', add: 'Thêm đối tác', edit: 'Chi tiết', search: 'Tìm công ty, người liên hệ hoặc số điện thoại', name: 'Công ty', type: 'Loại', contact: 'Người liên hệ', phone: 'Số điện thoại', status: 'Trạng thái', active: 'Đang sử dụng', inactive: 'Ngừng sử dụng', empty: 'Chưa có đối tác.', loadError: 'Không thể tải danh sách đối tác.' },
};

// The shared partner panel is selected by role in TradePartners.
const TITLE_BY_TYPE = {
  LOGISTICS_PROVIDER: {ko:'물류 업체',en:'Logistics provider',vi:'Đơn vị logistics'},
  PROCESS_OUTSOURCING: { ko: '외주 업체', en: 'Outsourcing Partner', vi: 'Đối tác gia công' },
  MATERIAL_SUPPLIER: { ko: '공급 업체', en: 'Material Supplier', vi: 'Nhà cung cấp vật tư' },
};

const DELETE_TEXT = {
  ko: { remove: '삭제', blocked: '사용 이력이 있는 거래처는 삭제할 수 없습니다. 수정하거나 사용 중지할 수 있습니다.', confirm: '이 거래처를 삭제하시겠습니까?', cancel: '취소', error: '거래처를 삭제하지 못했습니다.', help: '수정한 업체명·담당자·연락처는 연결된 내역 조회에 반영됩니다. 저장 당시 감사 정보와 발행 문서는 보존됩니다.' },
  en: { remove: 'Delete', blocked: 'Partners with usage history cannot be deleted. You can edit or deactivate them.', confirm: 'Delete this partner?', cancel: 'Cancel', error: 'Could not delete the partner.', help: 'Updated partner details appear in linked records. Original audit information and issued documents are preserved.' },
  vi: { remove: 'Xóa', blocked: 'Không thể xóa đối tác đã được sử dụng. Có thể chỉnh sửa hoặc ngừng sử dụng.', confirm: 'Xóa đối tác này?', cancel: 'Hủy', error: 'Không thể xóa đối tác.', help: 'Thông tin đối tác cập nhật được hiển thị trong hồ sơ liên kết. Thông tin kiểm toán ban đầu và chứng từ đã phát hành được giữ nguyên.' },
};

export default function BusinessPartners({ type, embedded=false,unified=false,category=null,onDirectoryLoaded }) {
  const auth=useAuth(),{active}=useRequestScopeContext();
  const { activeOrgId, activeOrgRole, accessProfile } = auth;
  const isService=(auth.activeOrgType||accessProfile?.orgType||auth.activeProfile?.orgType)==='SERVICE';
  const {navigateToPath}=useAppActions();
  const isSystemAdmin = accessProfile?.systemRole === 'SYSTEM_ADMIN';
  const canEdit = isSystemAdmin || ['ADMIN', 'OPERATOR', 'ACCOUNTANT'].includes(activeOrgRole);
  const { languageCode } = useLanguage();
  const labels = TEXT[languageCode] || TEXT.ko;
  const deleteLabels = DELETE_TEXT[languageCode] || DELETE_TEXT.ko;
  const [deletingPartner, setDeletingPartner] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const lockedTitle = type ? (TITLE_BY_TYPE[type]?.[languageCode] || TITLE_BY_TYPE[type]?.en) : null;
  const [directoryRoles,setDirectoryRoles]=useState([]);
  const pageTitle = unified?(classificationName(directoryRoles.find(row=>row.id===category),languageCode)||labels.title):lockedTitle || labels.title;
  const [partners, setPartners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState(null);
  const [error, setError] = useState('');
  const [queryFailed,setQueryFailed] = useState(false);
  const loadGeneration=useRef(0);
  const loaded=useRef(false),inFlight=useRef(null),refreshPending=useRef(false),lastAttempt=useRef(0);
  const refreshBlocked=!active||createOpen||Boolean(editingPartner)||deleting||Boolean(deletingPartner);
  const refreshBlockedRef=useRef(refreshBlocked);refreshBlockedRef.current=refreshBlocked;
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  const loadPartners = useSourceLoader(async () => {
    if(!mounted.current)return;
    if(inFlight.current)return inFlight.current;
    lastAttempt.current=Date.now();refreshPending.current=false;
    const generation=++loadGeneration.current;
    setLoading(!loaded.current); setError('');setQueryFailed(false);
    const request=(async()=>{try {
      const result = await requestJSON(`${unified?'/partner-directory':'/business-partners'}${buildQueryString({ orgId: activeOrgId, ...(!unified?{type}:{}) })}`, { skipGlobalLoading: true, skipCache: true });
      if(!mounted.current||generation!==loadGeneration.current)return;
      loaded.current=true;
      if(unified){
        const pathFor=row=>row.kind==='CUSTOMER'?'/customer':({PROCESS_OUTSOURCING:'/outsourcing-partner',MATERIAL_SUPPLIER:'/material-supplier',LOGISTICS_PROVIDER:'/logistics-partner'})[row.entity.type];
        const allowed=result.rows.filter(row=>canAccessPath(pathFor(row),auth));
        setDirectoryRoles(result.roles);onDirectoryLoaded?.({...result,rows:allowed});
        setPartners(allowed.map(row=>({...row.entity,code:row.linkedCompany?.code||row.entity.code,sourceKind:row.kind,relationshipRoles:row.relationshipRoles,officialClassification:row.officialClassification,relationshipId:row.relationshipId,localClassification:row.classification,classification:row.linkedCompany&&row.officialClassification?.industryIds?.length?(row.officialClassification||{roleIds:[],industryIds:[],industries:[]}):row.classification,hasUsageHistory:row.hasUsageHistory,missingSalesPriceStyleCount:row.missingSalesPriceStyleCount,contactName:row.entity.representative,contactPhone:row.entity.phone,serviceTypes:(row.linkedCompany&&row.officialClassification?.industryIds?.length?row.officialClassification:row.classification)?.industries||[]})));
      }else setPartners(Array.isArray(result) ? result : []);
    }
    catch (loadError) { if(mounted.current&&generation===loadGeneration.current){setQueryFailed(true);setError(explainUserNotice(loadError, loadError?.message || labels.loadError, languageCode));} }
    finally { if(mounted.current&&generation===loadGeneration.current)setLoading(false); }
    })();
    inFlight.current=request;
    try{await request;}finally{if(inFlight.current===request)inFlight.current=null;if(mounted.current&&refreshPending.current&&!refreshBlockedRef.current)loadPartners();}
  }, [activeOrgId, type,unified,onDirectoryLoaded,accessProfile,activeOrgRole]);
  useChangeDrivenEffect(()=>{loadPartners();},[loadPartners],{active:!refreshBlocked});
  useEffect(()=>{if(!refreshBlocked&&refreshPending.current)loadPartners();},[refreshBlocked,loadPartners]);
  useEffect(() => subscribeWorkspaceDataChanged(detail => {
    if (Number(detail?.orgId) === Number(activeOrgId) && (['business-partner','customer-detail'].includes(detail.source)||detail.topics?.some(topic=>['customers','business-partners','company-industries'].includes(topic)))) {if(refreshBlockedRef.current||inFlight.current){refreshPending.current=true;return;}loadPartners();}
  }), [activeOrgId, loadPartners]);
  const removePartner = async () => {
    setDeleting(true); setError('');
    try {
      await requestJSON(`${deletingPartner.sourceKind==='CUSTOMER'?'/customers/'+deletingPartner.relationshipId:'/business-partners/'+deletingPartner.id}${buildQueryString({ orgId: activeOrgId })}`, { method: 'DELETE' });
      setDeletingPartner(null);
      emitWorkspaceDataChanged({ topics: ['business-partners'], orgId: activeOrgId, source: 'business-partner' });
    } catch (failure) {
      setDeletingPartner(null);
      await loadPartners();
      // loadPartners clears errors, so restore the deletion reason after reload.
      setError(explainUserNotice(failure, failure?.status === 409 || failure?.message?.includes('PARTNER_HAS_TRANSACTION_HISTORY') ? deleteLabels.blocked : deleteLabels.error, languageCode));
    } finally { setDeleting(false); }
  };
  const directoryRows=useMemo(()=>partners.filter(partner=>(!unified||!category||partner.classification?.roleIds?.includes(category))).map(partner=>({id:partner.id,source:partner,code:partner.code,name:resolveCustomerDisplayName(partner,languageCode),country:partner.country,contactName:partner.contactName,phone:partner.contactPhone,email:partner.email,registeredAt:partner.createdAt,isActive:partner.isActive,subtitle:classificationSummary(partner.classification,languageCode),searchText:[partner.name,partner.nameKo,partner.nameVi,partner.address].filter(Boolean).join(' ')})),[partners,languageCode,unified,category,isService]);
  return (
    <PartnerDirectory embedded={embedded} title={pageTitle} languageCode={languageCode} rows={directoryRows} loading={loading} error={queryFailed} onRetry={loadPartners} onAdd={()=>setCreateOpen(true)} canAdd={canEdit} onOpen={setEditingPartner} canOpen={canEdit}
      renderActions={partner=><><Tooltip title={partner.hasUsageHistory!==false?deleteLabels.blocked:deleteLabels.remove}><span><DeleteActionButton aria-label={deleteLabels.remove} disabled={!canEdit||deleting||partner.hasUsageHistory!==false} onClick={()=>setDeletingPartner(partner)}/></span></Tooltip></>}
    >
      {error&&<Alert severity="error" onClose={()=>setError('')}>{error}</Alert>}
      <BusinessPartnerDialog
        open={createOpen || Boolean(editingPartner)}
        onClose={() => { setCreateOpen(false); setEditingPartner(null); }}
        activeOrgId={activeOrgId}
        languageCode={languageCode}
        partner={editingPartner}
        initialType={type || 'PROCESS_OUTSOURCING'}
        lockType={Boolean(type)}
      />
      <Dialog open={Boolean(deletingPartner)} onClose={() => !deleting && setDeletingPartner(null)} fullWidth maxWidth="xs"><DialogTitle>{deleteLabels.confirm}</DialogTitle><DialogContent>{deletingPartner?.name}</DialogContent><DialogActions><Button color="error" variant="contained" disabled={deleting} onClick={removePartner}>{deleteLabels.remove}</Button></DialogActions></Dialog>

    </PartnerDirectory>
  );
}
